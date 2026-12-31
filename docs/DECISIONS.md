# Decisions

What is open is first, one card each. My pick is the first option in every card. Everything below the cards is settled or going ahead.

No prices or costs here: this repository is public. Dates and Apple rules are in [LAUNCH.md](LAUNCH.md), technical detail in [ARCHITECTURE.md](ARCHITECTURE.md).

## Open: 4 cards for the owner

### 1. Who checks the safety texts before launch?

Red flag words, the crisis text, and which lifts "Something hurts" takes out. Release 1 does not ship without this.

- **A physio and a clinician** (my pick). The physio reads the lift list and pain texts, the clinician the red flag, crisis and eating texts.
- **A sports physio only.** The crisis texts then rest on public guidance.
- **People you know.** If a doctor, nurse or physio is among them.

**Why.** The texts are fixed in the app, so one careful reading covers every user. It is a few pages. Ask by January 5.

### 2. How do we test photo calories before launch?

- **40 weighed meals now** (my pick). Then 200 for the first update.
- **200 before launch.** What the food design asks for. About two weeks of weighing.
- **Launch without photos.** They come back in an update.

**Why.** 200 before the freeze on January 11 is about 17 a day. 40 shows whether the ranges are honest. Below the limits in FOOD-022, photos stay off either way.

### 3. May barcodes use Open Food Facts?

- **Yes, after a lawyer agrees** (my pick). Kept in a database of its own, named on the food, with fixes shared back.
- **Yes, now.** Same rules, no legal check first.
- **No.** A code the US list does not know falls to "Photograph the label".

**Why.** Its licence asks that changes be shared. Kept apart, that should cover only their data, but that is my reading.

### 4. Are Travelling and Short on time paid?

- **Paid** (my pick). They change the plan, like the coach.
- **Free.** They are rules on the phone.
- **Free the first time.** Like the check-in.

**Why.** It is the closest line between the two halves. Something hurts, Sick and I'm back stay free in every case.

## Decided

"Main session" means the session that runs the build settled it for the owner. He can reopen those.

| Id | What was decided | When |
|---|---|---|
| X1 | Food, workout and recovery logging and the daily recovery card are free | Dec 29 |
| X2 | The AI coach and photo food logging are paid | Dec 29 |
| X3 | Safety is never paid: calorie floors, loss limits, "Something hurts", sick, pause and get-help messages | Dec 29 |
| X4 | Release 1: Today, recovery, lifting, food search, barcode and photo, the coach, settings, subscription, consent, account deletion | Dec 29 |
| X5 | Later updates: Crew with leaderboards and challenges, 3D avatar, live run maps, shared gym database, GLP-1 | Dec 29 |
| X6 | On a low recovery day the planned workout stays, and a lighter one is offered | Dec 29 |
| X7 | The coach always asks before it changes your plan. People can loosen that for each kind of change | Dec 29 |
| X8 | The coach's voice starts direct and pushes you. It never shames. People can change it | Dec 29 |
| X9 | Crew means you choose who sees which stats, and you can train together live: two phones, one session. After Release 1. No picture cards, no plan sharing | Dec 29 |
| X10 | The app ID is `com.telic.ios` | Dec 17 |
| X11 | HRV from a Fitbit through Google leaves Release 1. Google caps it at 100 people until a security review | Dec 29 |
| X12 | The app asks before it sends any log to our server. Today's build does not ask, so this is a fix | Dec 29 |
| X13 | Health data: everything may leave the phone, after a clear yes. The rules are below | Dec 29 |
| X14 | Sync: the last edit wins, for each record. Every record has an edit time and a version number, the server refuses old versions, and each set is its own record | Dec 29 |
| X15 | January 3 to 8 only: agents may merge when all checks pass, and may use up to 4 Expo builds sent to TestFlight. Submitting, releasing, prices, legal text and account changes stay with the owner | Dec 29 |
| X16 | If Release 1 is behind on January 6, cut in this order: coach memory, coach notifications, the Monday check-in, photo logging. They come back in an update | Dec 29 |
| X17 | The seller is the Apple account that exists now. A company comes after launch, and the switch never happens during a review | Dec 29 |
| X18 | The fourth tab is Coach. Crew gets its own place when it ships | Dec 29 |
| X19 | The Monday check-in is paid, with the first one free. Safety changes in it are always free | Dec 29 |
| X20 | Adults only at launch, 18 and up. Teenagers later, without calorie or weight targets | Dec 29 |
| X21 | Release 1 has places and equipment you add by hand. Map search, the shared gym list and reports come later, and sharing reports starts off | Dec 29, main session |
| X22 | One pair of quiet hours, in Notifications. Demo data is for development builds only | Dec 29, working rule |
| X23 | A small free try of the coach and of photo logging, once, without a card. The amounts and all prices are kept outside this repository | Dec 29 |
| X24 | Small decision models pick between fixed choices: what a message is about, whether a change matches the request, which food matches. The first one is Clef 2 on Cloudflare, behind one function, so another can be swapped in. Never for scores, calories or weights, and never as the only safety check | Dec 29 |
| X25 | Two products, monthly and yearly. Founders get no cheaper price: they pay the yearly price and it is locked for good | Dec 29 |
| X26 | RevenueCat handles purchases. Was D12 | Dec 29 |
| X27 | The domain is `telicapp.com`, bought by the owner by January 2. The server is `api.telicapp.com`. Was D11 | Dec 29 |
| X28 | On the App Store: "Telic: AI Health Coach". On the phone: "Telic" | Dec 29 |
| X29 | The + in the tab bar is Dock: a solid disc on the bar's top line, in every tab bar | Dec 29 |
| X30 | A separate test server with its own database, `telic-api-staging` | Dec 29 |
| X31 | The checked documents go to a new branch, `build-docs`. Nothing merges and no build starts from that | Dec 29 |
| X32 | Seven old or repeated screens leave the canvas | Dec 29 |
| X33 | Any sport works in Release 1, as minutes and effort. The climb, swim, round and score pads come in the first update. Was D6 | Dec 29, main session |
| X34 | Settings ships its first level in Release 1, and deeper settings where they are cheap. Was D16 | Dec 29, main session |
| X35 | No weekly message cap. After the free try and a lot of use in a month: the lighter model. A daily guard stops abuse | Dec 29, main session |
| X36 | Day-to-day activity multiplies resting energy by 1.3, 1.45 or 1.6 | Dec 29, main session |
| X37 | Only a low recovery score may ever have colour. The approved canvas draws none, so the build has none | Dec 29, main session |
| X38 | Undo is tapping the check again. A short note shows only after something is removed | Dec 29, main session |
| X39 | The paid screen is `/subscribe`. `/plan` is the training plan | Dec 29, main session |
| X40 | The canvas: the owner approved every finished part after seeing before and after pictures. The 3D figure is being drawn again, and You and the figure screens wait for it | Dec 29 |
| X41 | The server keeps records per person. A new phone gets a nameless account. Signing in names it or joins it to the old one | Dec 29 |
| X42 | Each record is one JSON entry in one table. A few columns to search by, checked by Zod | Dec 29 |
| X43 | The coach runs as a live server request. The phone looks the facts up, so answers match the screen | Dec 29 |
| X44 | iOS 18 and later. iPhone XS and XR and newer | Dec 29 |
| X45 | Landing and iPhone builds wait for the checks and the walk, and for no yes. At most 12 builds in 31 days. Replaces the dates and the 4 builds of X15 | Dec 31 |

**On X6.** The research fits. Easing off on low days did about as well as a fixed plan, no better and no worse ([8 small trials](https://pmc.ncbi.nlm.nih.gov/articles/PMC8507742/), [55 adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC8705715/)). Worth offering, not worth forcing.

**The rules for X13.**

- One consent screen names what is sent and to whom, before anything is sent.
- Settings has a switch for each category.
- Location and routes, cycle or medicine data, and photos are each asked for on their own, when first needed.
- Data is encrypted, and people can delete it. The privacy policy and App Store answers say the same thing.
- Never for ads, never sold, never used for training, never in iCloud.
- The app works for someone who says no.
- Stored is not the same as sent to the AI. A coach question carries only what it needs.

**The risk in X17 and X28.** Apple can say a health app must come from a company ([guideline 5.1.1(ix)](https://developer.apple.com/app-store/review/guidelines/)). Release 1 is training and food, not health care, so I expect it to pass. "Health" in the name makes the question a little more likely. The outside beta review on January 3 gives an early hint. If it fails there, the company moves to the top.

**The work in X20.** The store rating is set to 18+, the terms say adults only, and a birth date under 18 stops setup before anything is read or saved. The app still asks Apple for the age group where the law applies.

**The work in X25.** With one yearly product, the lock is kept when a price ever goes up: App Store Connect can [keep existing subscribers on their price](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-pricing-for-auto-renewable-subscriptions/). Someone who lets the plan lapse and comes back may see the new price. The sheet's wording must not promise more than that.

**What X4 needs around it.** First run, goal setup, the training plan, the + sheet, weight, water, Progress and workout import. The named parts do not work without them, so they are in Release 1.

## Going ahead with my pick

Not worth a question, and changeable. Each is compared with its other options, with a picture, in [specs/technical-choices.md](specs/technical-choices.md) or in ARCHITECTURE section 6.

| Id | Topic | Pick | If wrong |
|---|---|---|---|
| T1 | How a record is stored | A few columns we search by, plus the record as JSON, checked by Zod | Low |
| T3 | Where the coach runs | An ordinary Worker request. The phone looks facts up and answers | Medium |
| T4 | Coach memory and chat | On the phone, backed up like any record | Low |
| T5 | Heart readings and other raw samples | Packed files in R2, one a day per person. From the first update | Low |
| T6, D10 | Food search | Plain foods inside the app, packaged and restaurant foods on the server | Low |
| T7 | Who has paid | RevenueCat tells our server, and every paid request is checked there | Low |
| T8 | App state | The tested reducer in a Zustand store, read through selectors | Low |
| D9 | Accounts | Never required. Offered after a purchase, and for backup and Crew | Medium |
| D13 | AI company | Anthropic, on models that do not force 30 days of stored prompts | Low in code |
| D14 | Where the truth lives | On the phone. The server keeps a copy | High |
| T9 | Server deploys | Wrangler, as today. The new `cf` tool after launch | Low |
| T10 | iPhones | iOS 18 and later: iPhone XS and XR from 2018, and newer | Low |
| | Ids and units | Ids made on the phone. Metric and UTC stored, pounds and miles only shown | Medium |
| | Repository | Public until launch, so the simulator walks stay free. No prices or design pictures in it | Low |
| | Branches | Agents merge into `build/r1` only. `main` waits for a yes | Low |
| | Tests | The agent that writes code cannot write or change its acceptance test | Low |
| | Coach safety | 100 of 100 questions, three runs in a row, or the coach does not ship | Low |
| | Overnight | Anything that needs the owner is skipped and written down, never worked around | Low |

## Assumptions, cheap to change

| Topic | What is assumed |
|---|---|
| Voice and amount | Two settings. Voice starts direct. How much changes each week starts at Steady |
| Hold on coach cards | A card that changes the plan needs a 0.8 second hold. Logging and reminders are a tap |
| Skipped session | On a rotating plan it stays next in line. On set weekdays it is let go |
| Free try counter | One quiet line above the message box, at every count |
| Monthly AI share | Counted by calendar month |
| Clock | Follows the iPhone. The canvas shows 24-hour |
| Loss pace | A new cut starts at 0.4 to 0.6% a week, never over 1% |
| Two-week holds | On for cuts longer than 8 weeks, with a switch |
| Protein | 1.8 g per kg of current weight for every goal |
| Second creatine dose | Not offered on the same day |
| Wide grip | Keeps its own history |
| Water picture | A flat drawing in Release 1. The 3D bottle follows |
| Teenagers | Opening to 13 and up is a later release of its own, with a lawyer's check |
| Notifications | Two a day to start, three at most, coach messages included |
| Effort scale | RPE, with RIR in Settings |
| Crash reports | Off until a yes, asked once at the end of first run. Usage counts start off |
| Exercise pictures | Ours, which came with the approved canvas. A lift whose picture nobody has checked shows its equipment. 93 of about 600 are drawn |
| Coach microphone | Not in Release 1. The iPhone keyboard already dictates |
| GLP-1 | "Strength first", 18 and up. Held until a company, a clinician and a lawyer are in place |
