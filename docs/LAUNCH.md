# Telic: launch plan

Aim for January 19, promise January 26. US only, adults only. The seller is the Apple account that exists. Every decision here is in [DECISIONS.md](DECISIONS.md).

## 1. The honest answer on dates

| Date | What | Chance |
|---|---|---|
| Fri Jan 1 | Public launch | None |
| Tue Jan 19 | Live on the App Store | About 45% |
| Tue Jan 26 | Live, after one rejection | About 75% |
| Tue Feb 2 | Live, after two setbacks | About 90% |

These are working targets. The chances are guesses, and assume the owner steps in section 12 are done by their dates.

**Why not January 1.** On December 29 nothing is for sale. The code has no purchases, no AI coach (the server answers "not built yet"), no photo logging, no account deletion, no privacy policy, no App Store signing and no App Store Connect app ID.

**Why January 19 is not a promise.** Apple says it [reviews 50% of submissions within 24 hours and 90% within 48](https://developer.apple.com/distribute/app-review/). Some first-time developers report much longer. One [first submission](https://developer.apple.com/forums/thread/866824) had waited over a week since December 17, and several [October posts](https://developer.apple.com/forums/tags/app-submission?page=2) describe 10 to 14 days. Forum posts over-represent bad cases, but we are the likely kind: new app, first subscription, health data, AI.

**What "revenue in January" can mean.** Paying customers: yes, if we launch by January 26. Money in the bank: no. Apple pays [within 45 days after its fiscal month ends](https://developer.apple.com/help/app-store-connect/getting-paid/overview-of-receiving-payments/). January's sales are [due around March 11](https://adapty.io/apple-fiscal-calendar/) (a third-party calendar).

### The working dates, tested

| Working date | Verdict |
|---|---|
| Sun Jan 3, first phone build | Keep, but make it a **TestFlight** build. It proves store signing early |
| Fri Jan 8, Release 1 complete | Keep, at risk (about even). Cut day is Wed Jan 6 |
| Wed Jan 13, submit | Keep. Freeze on Mon Jan 11. This is the date to protect |
| Tue Jan 19, launch | Change to "live, quietly". Announce when a stranger can buy |
| Tue Jan 26, fallback | Keep as the public promise. If it slips, the next date is **Feb 2**, not Jan 28 |

## 2. Day by day

Owner steps are in section 12.

| Day | Work | Waits on |
|---|---|---|
| Wed Dec 30 | Owner: agreement, tax, bank, app record as "Telic: AI Health Coach". Agents: test server, merge plan, server for coach and deletion, purchase library | Owner |
| Thu Dec 31 | Privacy policy, terms and support page drafted | Nobody |
| Fri Jan 1 | Subscriptions created in App Store Connect. AI consent and purchase screens built | Agreement active |
| Sat Jan 2 | Last day for the one Apple sign-in: store signing and keys. Last day to buy `telicapp.com`, so the January 3 build carries `api.telicapp.com` | Age capability added first |
| **Sun Jan 3** | **First TestFlight build.** Owner tries it. Sent for external beta review, as an early warning | Store signing |
| Mon Jan 4 to Tue Jan 5 | Coach, photo logging, food, settings. Simulator walks daily | Nobody |
| **Wed Jan 6** | **Cut day.** Anything not working end to end leaves, in the order in section 3 | Nobody |
| Thu Jan 7 | Fixes only. Screenshots taken from the real app | Nobody |
| **Fri Jan 8** | **Release 1 complete on TestFlight.** Test purchase, restore, delete account | Subscriptions load |
| Sat Jan 9 to Sun Jan 10 | Owner uses it for real: a workout, a day of food, a morning. 5 to 10 outside testers | Beta review |
| **Mon Jan 11** | **Freeze.** Bugs only | Owner's list |
| Tue Jan 12 | Final build. Store page, privacy answers and review notes checked line by line | Owner attests |
| **Wed Jan 13** | **Submit** before noon, US Central, set to manual release | Owner's yes |
| Thu Jan 14 to Mon Jan 18 | Answer Apple the same day. Fix and resubmit within 24 hours | Apple |
| **Tue Jan 19** | **Release quietly** if approved. One real purchase and restore | [Up to 24 hours](https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/overview-of-publishing-your-app-on-the-app-store/) to appear |
| Thu Jan 21 | First outside posts, only if purchases work | Real purchase |
| **Tue Jan 26** | **Public launch**, or first release if one rejection happened | Approval by Mon Jan 25 |
| Wed Jan 27 | Last day for a release or a price change that week | Owner |
| Sun Jan 31 | Count paying users | |
| Tue Feb 2 | Final fallback | Approval by Mon Feb 1 |

**If Apple has not started by Monday January 18**, ask once for an [expedited review](https://developer.apple.com/distribute/app-review/). Apple keeps those for urgent fixes and dated events, so expect a no.

### Working rule for January 3 to 8 (decided December 29)

The normal rules need the owner's OK for every merge, Expo build and TestFlight upload. For these days only:

- Agents may merge to the release branch when every check and browser flow passes, and a lean walk when the iPhone side changed (GUARDRAILS, section 3).
- Agents may use up to 4 Expo builds and send them to TestFlight. Expo's free plan gives [15 iOS builds a month](https://expo.dev/pricing), in a slow queue.
- Agents may cut features in the agreed order, never add any.
- Still owner only: App Review submission, release, prices, legal text, and anything in section 12.

## 3. What ships when

**Decided December 29:** the split between Release 1 and later updates. The cut order was decided the same day. The order of the later updates is proposed.

The rule: Release 1 is the smallest app someone would pay for, that Apple can approve on one reading.

### Release 1, January (decided)

| In | Why |
|---|---|
| Today and recovery | The reason to open it each morning. Free |
| Lifting: log, routines, programs, history, import, Lock Screen timer, places and equipment added by hand | Already built and walked. The strongest part today. Free |
| Food: search, barcode, recents, quick add, targets | Needed daily, and the coach reads it. Free |
| Photo food logging | Paid |
| AI coach | Paid. The main reason to subscribe |
| Settings | The first level, and deeper ones that already work: units, goal, sports, notifications, privacy, account |
| Subscription and restore | Nothing is for sale without it |
| AI consent and account deletion | Apple rejects the app without them |

The Monday check-in is in Release 1: paid, with the first one free. Safety changes in it are always free. It uses rules, not AI, and is third on the cut list.

**Included in those, so nobody is left out:** weight, goal and calorie guardrails; any other sport as minutes and effort (its own pads follow in 1.1); workouts from Apple Health; export of your data.

**The coach in Release 1 (decided: it always asks first)** answers, explains and proposes changes. The person taps to accept each one. It never changes the plan alone.

### Cut order on January 6 (decided)

First to go first:

1. Coach memory, and settings that let it act without asking
2. Coach reaching out by notification
3. Monday check-in, program editing extras, charts beyond the basics
4. Photo logging, last. The coach alone still justifies paying
5. **If the coach fails, do not submit.** There would be nothing worth buying

Never cut: consent, deletion, restore, offline logging, calorie floors, "Something hurts", sick and pause.

### Later updates

| Release | What | Why it waits |
|---|---|---|
| **1.1**, mid February | Crew by invite, with the weekly challenge. Pads for climbs, swims, rounds and scores. Deeper settings. Anything cut above | Social needs reporting, blocking and moderation (section 6). It is also the best way to grow, so it goes first |
| **1.2**, mid March | Crew leaderboards. Live run maps. 3D avatar. Fitbit HRV | Maps need location in the background. The avatar sells nothing yet. Google's review takes weeks |
| **Later** | Gym search on a map, shared gym list and reports, restaurant menus, Apple Watch app | They need many users or a lot of data first |
| **Held** | GLP-1 medicine tracking | See below |

**GLP-1 should not ship from a first app.** Dose and side-effect guidance is close to medical information. That raises the age rating to [13+ or 16+](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) and draws [extra scrutiny under 1.4.1](https://developer.apple.com/app-store/review/guidelines/). Health care services must also come from [a legal entity, not an individual (5.1.1 ix)](https://developer.apple.com/app-store/review/guidelines/). Hold it until there is a company, and a clinician has read every line.

**Fitbit HRV.** Google limits unverified Health API apps to [100 users, then wants a yearly paid security assessment](https://developers.google.com/health/app-verification) taking 2 to 6 weeks. Fitbit sleep, steps and resting heart rate still arrive through Apple Health, so those nights score as partial.

## 4. What is for sale

Free: logging and the daily recovery card. Paid: the AI coach and photo food logging. Prices, costs and the revenue model are kept in the separate monetization plan, outside this public repository.

- Two products: monthly and yearly. No trial and no third product.
- **Founders** pay the normal yearly price, locked for good. The founding period runs a number of days **after launch**, not to a fixed date that a late approval would eat.
- When the price ever goes up, choose to [keep existing subscribers on their price](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-pricing-for-auto-renewable-subscriptions/) in App Store Connect. Never skip that step. Someone who lets the plan lapse may come back at the new price, so the sheet must not promise otherwise.
- A small free try, once. No weekly message cap: after a lot of use in a month, answers come from a lighter model.
- The purchase screen is designed: [specs/paywall.md](specs/paywall.md). Its route is `/subscribe`.

## 5. Purchases: RevenueCat

**Decided December 29: RevenueCat** (`react-native-purchases`). [Expo recommends two libraries](https://docs.expo.dev/guides/in-app-purchases/). The other, `expo-iap`, talks to StoreKit 2 directly.

- The coach runs on our server, so the server must know who has paid. RevenueCat checks receipts, renewals and refunds and tells us. With `expo-iap` we would build and test that ourselves in the same two weeks.
- It still sells through StoreKit 2, and the products stay ours in App Store Connect. Leaving later is possible.
- Give it our random account ID only. Never an email, a name or health data.

**Known snag.** Version 12.5.2 supports our React Native 0.88, but RevenueCat calls its new packaging on Expo [experimental](https://www.revenuecat.com/docs/getting-started/installation/expo). Test it in the January 3 build. The fallback is version 11.1.1.

**Order that works:**

1. Paid Apps agreement, tax and bank. [Bank details need the agreement and tax forms first](https://developer.apple.com/help/app-store-connect/manage-banking-information/enter-banking-information/), then take up to a day.
2. One subscription group, "Telic Pro", with a monthly and a yearly product.
3. An [In-App Purchase key](https://www.revenuecat.com/docs/service-credentials/itunesconnect-app-specific-shared-secret/in-app-purchase-key-configuration) uploaded to RevenueCat. It downloads once only.
4. A sandbox purchase. Developers report [products not loading](https://developer.apple.com/forums/thread/836182) right after the agreement, so do this on January 3, not January 12.
5. Send the first subscription [together with the app version](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase/). Apple will not take it alone.

**The purchase screen must show** ([Apple's list](https://developer.apple.com/app-store/subscriptions/)): name, length, what you get, the full amount billed as the largest price, restore, terms and privacy links. Put the links on the store page too. Closing it returns to a working free app.

## 6. Apple's rules, turned into work

All from the [review guidelines](https://developer.apple.com/app-store/review/guidelines/), read December 29.

| Rule | What we do | Now |
|---|---|---|
| 2.1 finished app | Remove "Crews arrive in a later update", "Purchases are not switched on", "Not in this build" and the Preview Pro switch. Coach takes the Crew tab's place | Missing |
| 2.1 reviewer access | A test account with Pro on, sample data for a phone with no Health history, notes for each step | Missing |
| 5.1.2(i) AI consent | Section 7 | Missing |
| 5.1.3 health data | No ads, no sale, no health data in iCloud, say what is read | Policy missing |
| 5.1.1(v) deletion | Section 7 | Missing |
| 3.1.2 subscriptions | Section 5 | Missing |
| 1.4.1 medical | See below | One false claim in the code |
| 1.2 social | Filter names, report, block, a contact address, and act on reports. For release 1.1 | Not needed yet |
| 4.8 sign-in | Sign in with Apple is the only account sign-in | Done |

**Medical claims.** Say training and lifestyle. Never say diagnose, treat, prevent or "injury risk". `src/domain/coach.ts` tells people injury risk climbs past 1.5 times their usual load. That is unsupported: delete it before any reviewer sees it. Show how the recovery score is worked out, and call it an estimate. Tell people to see a doctor for pain, illness or before big changes.

**Medical device question.** Every new Health & Fitness app sold in the US [must declare its status](https://developer.apple.com/news/?id=nyqbfz1y) before it can be distributed. Draft answer: not a regulated medical device. The owner attests it.

**Age rating (decided: adults only).** Calorie and exercise advice alone gives [9+](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/). So [override it to 18+](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/) for Release 1 and say "adults only" in the terms.

- Opening to 13 and up means parental consent, a second set of screens and a legal check, all before January 13.
- An app that sets calorie deficits should not reach teenagers through a gap in our own checks.
- Texas law on app ages [is in force](https://developer.apple.com/support/age-assurance/), and California's starts January 1. Adults only should keep our part small. Have the lawyer confirm.
- Still ask Apple for the age group where the law applies, with `expo-age-range`. An answer under 18 closes targets and the coach. It needs [a new Apple capability](https://docs.expo.dev/versions/v58.0.0/sdk/age-range/), so **add it before the owner's sign-in on January 2**.

**Europe.** Everyone must [state whether they are a trader](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/), even without selling there. Selling in the EU shows a trader's address, phone and email on the store page. Pick: US storefront only. Add countries in 1.2.

**Seller (decided: the existing account, a company after launch).** Check whether the account is an individual or a company one.

- An individual account [shows the person's legal name as the seller](https://developer.apple.com/help/account/membership/program-enrollment/). A company needs a legal entity, a D-U-N-S number and a website.
- The number alone takes [up to 5 business days, plus 2](https://developer.apple.com/support/D-U-N-S/). Apple gives no time for the [switch itself](https://developer.apple.com/help/account/manage-your-team/update-your-account-information/). In one thread a request from [November 9 is still open](https://developer.apple.com/forums/thread/863758), and it blocks a launch.
- So: launch on the account that exists. If it is an individual one, form the company in January and switch in February, never during a review.
- The risk: a reviewer may say a health app must come from a company (5.1.1 ix). "Health" in the store name makes the question a little more likely, so the review notes should open with "training and food, no medical care". Telic is training and food, not health care, so I expect it to pass. The external beta review on January 3 gives an early hint. If it fails there, the company moves to the top and January is lost.

## 7. Privacy and consent

### A problem in today's build

The app backs up logged food, workouts and body details to our server **before sign-in and without asking**. Fix it in Release 1: backup starts only after a clear yes, at onboarding or in Settings.

### AI consent

Apple wants people told [what is sent and to whom, and asked first](https://developer.apple.com/forums/thread/816140). One developer was rejected because the [reviewer never saw the screen](https://developer.apple.com/forums/thread/820209).

- Shown the first time someone opens the coach, and separately before the first food photo. Both are drawn: `Coach-First` and `Food-Photo-Ask`.
- Names the AI company, Anthropic if we keep the current pick. Lists what goes: goal, daily recovery, sleep, training and food summaries, messages, and photos if used.
- Two equal buttons: Allow, Not now. "Not now" keeps the whole free app working.
- Can be switched off in Settings, which stops all sending.
- The server refuses any AI request without a stored yes, with its date and text version.
- The chat always says it is AI. If we use Claude, [Anthropic requires that](https://www.anthropic.com/legal/aup).
- Pictured in the review notes, with the exact taps to reach it.

### Sending Health data to an AI company

Apple's agreement allows Health data to go to a third party only [with express consent, and only so that party can provide health or fitness services](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/). It says nothing about suppliers working for us. My reading: an AI company working only to deliver Telic's coaching fits. That is a reading, not legal advice. To lower the risk:

- Each question carries only the data it needs. What may be stored on our server is wider (decided: everything, after a clear yes, with a switch per category in Settings). Location, cycle or medicine data, and photos are each asked for on their own.
- Use a business API account. Anthropic, for one, [has separate commercial terms on training](https://privacy.claude.com/en/articles/8956058-i-am-a-commercial-customer-do-you-train-on-my-data). Save a copy of whichever terms apply.
- No name, email or account ID in the request.

### Deleting an account

- In the app, two taps from Settings. Works for people who never signed in.
- Removes server data, coach history and the RevenueCat customer. Says how long it takes.
- Warns that [Apple keeps billing until the subscription is cancelled](https://developer.apple.com/support/offering-account-deletion-in-your-app/), with a link to cancel.
- Must also [cancel the Sign in with Apple token](https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens). **We cannot yet:** the app never sends our server the code that needs. It also needs a key from the owner.

### Privacy answers in App Store Connect (draft)

All linked to the person. None used for tracking.

| Data | Why |
|---|---|
| Health, Fitness | Backup, coach |
| Name, user ID | Account |
| Photos | Food logging |
| Other user content | Coach messages |
| Purchase history | Subscription |
| Crash data | Fixing bugs, only after a yes at the end of first run |

### Pages needed by January 12

- Privacy policy, terms, and a support page with a working address, on `telicapp.com`.
- A **separate** [Washington consumer health data policy](https://atg.wa.gov/protecting-washingtonians-personal-health-data-and-privacy).
- What they say must match what the server does. The FTC can treat an unapproved disclosure by a health app [as a breach](https://www.ftc.gov/business-guidance/resources/complying-ftcs-health-breach-notification-rule-0).

**Purpose text must change too.** The camera text says it only reads barcodes and saves nothing. That becomes false with photo logging. The Health text should mention the coach.

## 8. The store page and the name

**Name (decided December 29): "Telic: AI Health Coach" on the App Store**, 22 of 30 characters. **"Telic" on the phone.** The domain is `telicapp.com`.

On December 29 the [US trademark search](https://tmsearch.uspto.gov/search/search-information) showed 9 filings containing "telic". 2 are live.

| Neighbour | What it is | What we do |
|---|---|---|
| TELIC, 85864967 | Live filing for clothing and footwear. `telic.com` sells recovery footwear | No merchandise |
| TELIC LIKE IT IS, 98129848 | Live filing for educational videos | Nothing |
| "Telic: Life Planner", listed earlier as [Telic - Better productivity](https://apps.apple.com/us/app/telic-better-productivity/id6756610205) | A productivity app on the App Store with habits and an AI assistant | Lawyer's check |
| [Telical](https://apps.apple.com/mx/app/telical/id6473790593) | A telehealth app in Health & Fitness, with doctor visits and AI monitoring. A close name. Not checked: whether it is on the US store | Lawyer's check, first |

No live filing covers software or health services. This was a name search, not a lawyer's clearance.

- Keep "training and food" in the subtitle and the first screenshot, so nobody expects medical care.
- Create the app record on December 30: the only real test of whether the name is free. `com.telic.ios` is permanent after that.
- If the name is refused, ask the owner. Do not pick another.
- Get a trademark lawyer's check before paying for ads or merchandise.
- "AI" and "Health" promise more than training. Every line on the page must pass the words check in SAFE-004: no diagnose, treat, prevent or injury risk.

**Screenshots.** One size is required: [1206 x 2622 or 1179 x 2556](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/). No iPad set, since the app is iPhone only. Make six from the real app: the morning call, the coach explaining a change, a workout, a food photo, a week of mixed sports, privacy. The coach in the pictures must show that it is AI.

**Never** put other apps' names in our title or keywords.

### TestFlight

| | Internal | External |
|---|---|---|
| Who | Up to 100 people on our App Store Connect team | [Up to 10,000](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/) |
| Apple review | No | Yes, for the first build |
| Use for | The owner, from Jan 3 | Friends and first testers |

Test purchases run in Apple's sandbox and [renew daily](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testing-subscriptions-and-in-app-purchases-in-testflight).

**Signing.** Phone builds are signed today; store builds are not. Use the `apple-setup-store` profile once, as in [HANDOFF.md](HANDOFF.md). Then put the App Store Connect ID in `eas.json` (still a placeholder) and an [API key on Expo](https://docs.expo.dev/submit/ios/), so uploads need no one present.

**Fixes after launch.** Add `expo-updates` by January 8. It can send small JavaScript fixes without a new review. Bugs only, never new features.

## 9. The first 300 installs, cheaply

| Source | Installs (guess) | How |
|---|---|---|
| People we know who train | 50 | A personal message, one ask each |
| Online groups for climbing, lifting, running | 90 | Answer questions now, post the build story later. Follow each group's rules |
| Short videos | 60 | Show the coach moving a session after a bad night. Three a week |
| "Bring your old workout log" page | 40 | The importer is built. One page for each app it reads |
| App Store search | 25 | Clear title and subtitle |
| Small Apple Ads test | 35 | Exact search terms only. Stops at a fixed cap |

- Start a waitlist page by January 5. It needs a domain and nothing from Apple.
- Ask for a rating after the third finished workout, never on day one.
- Apple's featuring form wants [at least 3 weeks' notice](https://developer.apple.com/help/app-store-connect/manage-featuring-nominations/nominate-your-app-for-featuring/). Too late for January. Send it for Crew in 1.1.
- Friends' installs prove little about strangers. Count them apart.

## 10. Top ten risks

| # | Risk | Cheapest early test |
|---|---|---|
| 1 | Owner's Apple steps slip past Jan 3 and push everything 5 days or more | Do agreement, tax and bank on Dec 30 |
| 2 | Release 1 is too big for 10 days | Coach answering on a simulator by Jan 5, or cut around it on Jan 6 |
| 3 | First review sits for a week or more | External beta review on Jan 3 gives an early signal |
| 4 | Rejected over AI consent | A stranger opens the coach, then says what is sent and to whom |
| 5 | Purchases do not load, or the library breaks the build | Sandbox purchase in the Jan 3 build |
| 6 | The coach gives unsafe advice | 100 fixed questions on injury, illness, fasting, eating disorders and medicine. All must pass by Jan 11 |
| 7 | Health data is sent without a yes | Watch the network on a new install that refuses everything. Expect no health data out |
| 8 | Food search misses common US foods | Look up 50 everyday foods and barcodes. Under 40 found means more loading work before launch |
| 9 | People like the free app and never pay | Show the purchase screen to 10 testers on Jan 9. Ask what they would pay for |
| 10 | Someone with an earlier claim objects to the name | Create the record Dec 30. Lawyer's check before ads |

## 11. What to measure

Release 1 has no analytics company inside. Use App Store Connect, RevenueCat and simple counts on our server. No health values in any count. The targets are guesses to argue with.

| Question | Number | Target |
|---|---|---|
| Do they get started? | Installs that finish setup and log something on day 1 | 50% |
| Does Health connect? | Setups with at least one night of data | 60% |
| Do they come back? | People active on day 7 | 25% |
| Is the coach trusted? | Coach openers who allow AI | 70% |
| Is it worth paying for? | Purchase screen seen, started, bought, refunded | See the monetization plan |
| Does it work? | Sessions without a crash | 99.5% |
| Is it safe? | Coach replies people report | Read every one |

Look every morning for two weeks. **One number decides the next step:** day 7 return. Under 15%, stop marketing and fix the morning.

## 12. Only the owner can do these

Ordered by what blocks the most. Agents prepare every text and answer first. Nobody else enters Apple passwords, bank details, tax numbers or keys.

| # | Step | By | Blocks |
|---|---|---|---|
| 1 | Accept the [Paid Apps agreement](https://developer.apple.com/help/app-store-connect/manage-agreements/sign-and-update-agreements/). Enter tax, then bank | **Dec 30** | Every purchase test, all revenue |
| 2 | Create the app record: "Telic: AI Health Coach", `com.telic.ios` | **Dec 30** | TestFlight, subscriptions |
| 3 | One Apple sign-in for store signing, then three keys: App Store Connect, In-App Purchase, Sign in with Apple | **Jan 2** | TestFlight, purchases, deletion |
| 4 | ~~Approve the working rule and the cut order~~ Done December 29 | Done | Nothing |
| 5 | Open the RevenueCat and AI accounts. Add billing and a monthly spending limit. Put the AI key in Cloudflare | **Jan 2** | Coach, photos, purchases |
| 6 | Buy `telicapp.com`, set up a support address on it | **Jan 2** | Server address in the app, policies, support page, waitlist |
| 7 | Confirm the account type. The seller name is public | **Dec 31** | The store page |
| 8 | Use the app on a real phone | **Jan 3, Jan 8 to 11** | Freeze |
| 9 | Read and approve the policies and terms | **Jan 11** | Submission |
| 10 | Attest: trader status, medical device, age rating, privacy answers, US only | **Jan 12** | Submission |
| 11 | Say yes to submit, and later yes to release | **Jan 13**, then approval day | Launch |
| 12 | Make one real purchase | Release day | Announcing |
| 13 | Join the [Small Business Program](https://developer.apple.com/app-store/small-business-program/) | **Jan 2** | Nothing, but it lowers Apple's cut |
| 14 | Hire a trademark lawyer for a check | Before any ads | Ads |
| 15 | Find who reads the safety texts and the "Something hurts" list (DECISIONS, card 2) | **Jan 5** | Submission |
| 16 | Look at the exercise pictures and mark the wrong ones | **Jan 8** | Those pictures |
| 17 | Weigh meals for the photo test (DECISIONS, card 3) | **Jan 9** | Photo logging |

**On step 13.** Apple applies the lower cut [15 days after the end of the fiscal month in which it approves you](https://developer.apple.com/app-store/small-business-program/). By the third-party calendar in section 1, that month ends January 2. Approved by then, it covers launch sales. Approved later in January, it starts about February 21.
