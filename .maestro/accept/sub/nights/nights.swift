// Puts made-up nights into the simulator's Apple Health, so that Telic reads them the way it reads a Watch's.
// Only for the walk: install.sh compiles it on the Mac, state.js says which nights. It is no part of Telic.
//
//   -NIGHTS "0/39/60/362/stages,1/52/55/480/stages"   days ago / HRV in ms / resting heart rate / minutes asleep / kind of sleep
//
// First it takes away the nights it saved before. It ends with "Nights saved" on the screen, or "Nights not saved" and why.
import HealthKit
import SwiftUI

@main
struct NightsApp: App {
    @State private var said = "Saving nights"

    var body: some Scene {
        WindowGroup {
            Text(said).padding().task {
                do {
                    try await saveNights()
                    said = "Nights saved"
                } catch {
                    said = "Nights not saved: \(error)"
                }
            }
        }
    }
}

struct Wrong: Error { let what: String }

let hrvType = HKQuantityType(.heartRateVariabilitySDNN)
let heartType = HKQuantityType(.restingHeartRate)
let sleepType = HKCategoryType(.sleepAnalysis)

func saveNights() async throws {
    let words = ProcessInfo.processInfo.arguments
    guard let at = words.firstIndex(of: "-NIGHTS"), at + 1 < words.count else { throw Wrong(what: "no nights were given") }

    var samples: [HKSample] = []
    for night in words[at + 1].split(separator: ",") { samples += try readings(String(night)) }

    let store = HKHealthStore()
    let types: [HKSampleType] = [hrvType, heartType, sleepType]
    try await store.requestAuthorization(toShare: Set(types), read: [])
    for type in types {
        guard store.authorizationStatus(for: type) == .sharingAuthorized else { throw Wrong(what: "\(type) was not allowed") }
        let mine = HKQuery.predicateForObjects(from: HKSource.default())
        do {
            _ = try await store.deleteObjects(of: type, predicate: mine)
        } catch let error as HKError where error.code == .errorNoData {
            // The first time there is nothing to take away.
        }
    }
    try await store.save(samples)
}

/// Bed is at about 11 PM and the night ends at 5:12 AM, or 5 minutes ago when the walk runs earlier than that.
func readings(_ night: String) throws -> [HKSample] {
    let parts = night.split(separator: "/").map(String.init)
    guard parts.count == 5, let ago = Int(parts[0]), let hrv = Double(parts[1]), let heart = Double(parts[2]),
          let asleep = Double(parts[3])
    else { throw Wrong(what: "this is not a night: \(night)") }

    let calendar = Calendar.current
    guard let morning = calendar.date(byAdding: .day, value: -ago, to: calendar.startOfDay(for: Date())),
          let twelvePastFive = calendar.date(bySettingHour: 5, minute: 12, second: 0, of: morning)
    else { throw Wrong(what: "there is no morning \(ago) days ago") }
    let end = min(twelvePastFive, Date().addingTimeInterval(-300))

    let beats = HKUnit.count().unitDivided(by: .minute())
    let woke = end.addingTimeInterval(-60)
    var samples: [HKSample] = [
        HKQuantitySample(type: heartType, quantity: HKQuantity(unit: beats, doubleValue: heart), start: woke, end: woke)
    ]
    for hours in [3.0, 2.0, 1.0] {
        let read = end.addingTimeInterval(-3600 * hours)
        let quantity = HKQuantity(unit: .secondUnit(with: .milli), doubleValue: hrv)
        samples.append(HKQuantitySample(type: hrvType, quantity: quantity, start: read, end: read))
    }

    // The last stretch first. 48 minutes deep, 103 REM, the rest core, and 3 times 3 minutes awake.
    let stretches: [(HKCategoryValueSleepAnalysis, Double)]
    switch parts[4] {
    case "none": stretches = []
    case "plain": stretches = [(.asleepUnspecified, asleep)]
    default:
        let core = asleep - 48 - 103
        stretches = [
            (.asleepREM, 103), (.awake, 3), (.asleepCore, core - 100), (.awake, 3), (.asleepDeep, 48), (.awake, 3),
            (.asleepCore, 100),
        ]
    }
    var until = end
    for (stage, minutes) in stretches {
        let from = until.addingTimeInterval(-60 * minutes)
        samples.append(HKCategorySample(type: sleepType, value: stage.rawValue, start: from, end: until))
        until = from
    }
    return samples
}
