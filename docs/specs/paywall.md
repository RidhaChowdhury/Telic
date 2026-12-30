# Plan and purchase (Telic Pro)

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Two products, monthly and yearly (X25). Founders pay the yearly price, locked for good.
- No weekly message cap (X35).
- The route is `/subscribe`. `/plan` is the training plan (X39).
- `tasteMessages`, `tastePhotos`, `messagesADay`, `photosADay` and `lighterAfterMicroUsd` are fields of `PLAN_LIMITS` on the server ([ENV_SETUP.md](../ENV_SETUP.md)). Their values, and all prices, are not in this repository.

No price appears in this file. Prices live in App Store Connect and reach the app through the store. Placeholders: `PRICE_MONTHLY`, `PRICE_YEARLY`.

## 1. Purpose
Sell one paid plan, Telic Pro, without tricks. Free: logging, the daily recovery card, charts, safety help. Pro: the AI coach, food from a photo, the Monday check-in after the first free one. Free taste, once per person: a few coach messages and food photos, no card.

The screen always opens on the thing the person was just trying to do, shows the coach working on their own numbers, and keeps the price, the renewal and the way out in sight from the first frame.

Direction built: **The reply**. The sheet answers the blocked action (their unsent message, their photo, their waiting check-in), shows one real exchange from their own data, then a two-row plan list and one button that carries the plan name and the exact amount.
Rejected:
- **Trial timeline** (Blinkist style, today / reminder / charge): there is no trial at launch, so the timeline would have one real event and would sell terms instead of the coach.
- **Free vs Pro table** (Strava, Bevel style): reads as a feature grid, makes the free app look like the lesser column, and shows nothing of the coach at work.

Patterns borrowed: contextual paywall at the blocked feature; plain terms and no surprise charge (Blinkist's honest paywall, https://www.revenuecat.com/blog/growth/how-top-apps-approach-paywalls/); a list of options with one button whose title follows the choice, billed total largest, per-month smaller (Apple HIG, "Making signup effortless"); a calm confirmation that returns to the task (Strava, Duolingo aftercare, without the celebration).

## 2. Screens
| File | What it is |
|---|---|
| `Plan.dc.html` | The whole flow. Three views in one file: plan sheet, Your plan page, Coach with the taste counter. Props below |
| `Plan-Dark.dc.html` | Plan sheet, dark |
| `Plan-Large.dc.html` | Plan sheet, largest text |
| `Plan-Taste.dc.html` | Coach with the free taste counter. Play from here to reach the coach, photo and check-in openings |
| `Settings-Plan.dc.html` (+ `-Dark`) | Your plan on the free plan. This is the page Settings opens; it shows Pro once it is bought. It is drawn by `Plan.dc.html`, so there is one Your plan page |
| `Plan-Active.dc.html` | Your plan, Pro on. Manage and cancel |
| `Plan-Expired.dc.html` | Your plan after Pro ended |

Props of `Plan.dc.html`: `start` (state, table below), `from` (`auto`, `coach`, `photo`, `checkin`, `settings`; `auto` reads the screen it was opened from), `offer` (`founding`: the price lock is still on offer; `standard`: it is not), `theme` (`light`, `dark`), `size` (`normal`, `large`).

Route in the app: `/subscribe?from=<coach|photo|checkin|settings>&about=<id>`, presented as a page sheet. `/settings/plan` is the Your plan page.

In the design, Apple's own sheets (payment, restore sign-in, subscription management, code redemption) are shown as one dashed stand-in box with the answers Apple can give. The app never draws these: it calls the system sheet.

### 2.1 Plan sheet, by opening
| `from` | Opens when | Top of the sheet | Proof card |
|---|---|---|---|
| `coach` | A free user with no taste left sends a message | Their message as a bubble, "Saved. It sends when Pro is on." | Their most recent coach exchange that changed something, with their numbers |
| `photo` | A free user with no photo taste left taps the photo button | Their photo thumbnail, "Your photo is kept." Search and Barcode as two equal buttons | Their most recent photo log, with what they changed |
| `checkin` | A free user opens the second or later Monday check-in | "Week N is ready" and what stays true without Pro | Their free check-in, with the before and after values they kept |
| `settings` | Settings, Your plan, "See Telic Pro"; or "See the plan" in Coach | One line on what the coach does, and any taste still left | What the coach would ask today, computed on the phone from today's recovery, sleep and plan |

Proof card rule: it shows only values that exist in this person's data. If the matching history does not exist, fall back to the `settings` card. If there is no data at all (new install, no Health access), show the three "In Telic Pro" lines and no card. Never sample data.

Always on the sheet: Close (top left, 44 pt, present in the first frame), "Telic Pro" (name), Restore (top right), what is in Pro with its limits, the lighter-model line, what is always free, Terms, Privacy, Redeem code, the plan list, the button, the terms line, "Keep using Telic free".

### 2.2 States (`start`)
| `start` | View | What shows |
|---|---|---|
| `ask` | Sheet | Default. Yearly row preselected. Button: "Start <plan>, <price>". Terms line: "<price> today, then <price> every <period> until you cancel. Cancel any time in your Apple account." |
| `loading` | Sheet | Two placeholder rows where prices go. No button. Close and "Keep using Telic free" work |
| `offline` | Sheet | "Prices did not load. Check your connection." Try again. No plan rows, no buy button |
| `buying` | Sheet | Button reads "Waiting for Apple" and is disabled, plan rows and Restore disabled, Apple's sheet is up |
| `failed` | Sheet | "Apple could not take the payment. Nothing was charged." Button live again |
| (cancelled by them) | Sheet | Back to `ask`, nothing said |
| (no connection at purchase) | Sheet | "No connection. Nothing was charged." |
| `waiting` | Sheet | "Waiting for approval. We will switch it on when Apple says yes." Button disabled. Your plan shows the same row |
| `owned` | Sheet | "You already have Pro." Nothing was charged. Pro on |
| `bought` | Sheet | "Pro is on." Plan, paid today, renewal date and amount, where to cancel. Button returns to the task: "Back to coach", "Back to your photo", "Open week N", or "Done" |
| `restore_found` | Sheet | "Found it. Pro is on." Same layout as bought, without "Paid today" |
| `restore_none` | Sheet | "No plan found for this Apple account. If you bought it on another one, switch accounts and try again." Contact us |
| `founding_gone` | Sheet | The window closed while the sheet was open: the lock line goes, the price does not change, and one line says "The price lock ended on <date>. Yearly is still <price>. Nothing was charged." |
| `taste` | Coach | Counter above the composer: "N free messages and N free photos to try the coach" |
| `taste_last` | Coach | "1 free message left · 1 free photo left" |
| `free` | Your plan | Plan: Free. See Telic Pro, Restore purchase, Redeem code, Export or delete your data, If you stop |
| `active` | Your plan | Plan name, renewal date and amount, a "Founding member" row when the price is locked, messages and photos used today, Manage or cancel, Restore, Redeem, Export or delete, If you stop, Terms, Privacy |
| `lighter` | Your plan | As active, with "Answers come from a lighter model until <date>. You used the coach a lot this month. Nothing is switched off." |
| `cancelled` | Your plan | "Pro ends <date>. Your log stays." Row "Ends <date>, Not renewing". Founding members also see "If Pro ends, the price lock ends with it." Everything works until the date |
| `billing` | Your plan | "Apple could not renew your plan. Pro stays on until <grace end>. Update your payment method to keep the coach." Fix in Apple account. Pro keeps working |
| `expired` | Your plan | "Pro has ended. Everything you logged is still here." Plan: Free. Coach history stays readable. See Telic Pro |

Founding offer: the list is always Yearly and Monthly, at the same prices. While `offer = founding` one line sits under it: "Start yearly by <date> and your price is locked for good: <PRICE_YEARLY> a year for as long as you stay." After the date the line is gone and nothing else changes. No clock, no "last chance", no "save", no badge, no crossed-out price: nobody is getting a discount, so nothing may look like one. Monthly is not locked, and the line says "yearly".

Other states: dark (all views); largest text (rows stack, price drops under the plan name, the whole sheet scrolls, Close stays pinned); VoiceOver order: Close, Telic Pro, Restore, their pending thing, headline, proof card, what is in Pro, always free, links, plans (a radio group), button, terms line, Keep using Telic free. Denied does not apply (no permission is asked). When `canMakePayments` is false (Screen Time): no plan rows or button, one line "Purchases are turned off on this iPhone." Not drawn.

### 2.3 Never
A countdown or timer; "last chance" or "only today"; a crossed-out or invented comparison price; a ticked add-on; an exit that blames ("No thanks, I don't care about..."); a hidden, late, grey or small close; words about weight, body or missed sessions; a safety feature on the paid list; a price or plan link in or next to a safety message, a weigh-in, a missed target or a live workout; the sheet on app open or from a notification; a cancel survey or a retention offer in the way of cancelling.

## 3. Interactions and transitions
| From | Event | To |
|---|---|---|
| Coach, taste left | Send | Message answered, counter down by one |
| Coach, no message taste | Send | Sheet `from=coach`, the text kept as the pending message; composer keeps the text if they close |
| Coach, taste left | Photo button | Photo read, photo counter down by one |
| Coach or Food, no photo taste | Photo button | Sheet `from=photo`, photo kept |
| Anywhere, free, check-in number 2 or later | Open check-in | Sheet `from=checkin` |
| Sheet | Close, swipe down, or Keep using Telic free | Back to the exact screen, nothing asked, nothing lost |
| Sheet | Tap a plan row | Selection, button title and terms line change. Clears a failed or not-found line |
| `ask` | Button | `buying`; system payment sheet |
| `buying` | Paid and verified | `bought` |
| `buying` | They close Apple's sheet | `ask`, silent |
| `buying` | Payment fails | `failed` |
| `buying` | Ask to Buy or bank check pending | `waiting` |
| `buying` | Store says already subscribed | `owned` |
| `ask` (founding) | Button tapped after `foundingEndsAt` (the phone asks `GET /v1/plan` before opening Apple's sheet) | `founding_gone` |
| `buying` | Network lost | `ask` with the no-connection line |
| `bought`, `owned`, `restore_found` | Main button | Back to the task: pending message sends, pending photo is read, week opens, or Your plan |
| Sheet or Your plan | Restore | System restore; then `restore_found`, `restore_none`, or a no-connection line |
| Sheet or Your plan | Redeem code | System offer-code sheet |
| `offline` | Try again | `loading`, then `ask` or `offline` |
| Your plan, Pro | Manage or cancel | System subscription sheet. Cancelling there needs no step in Telic |
| System sheet | Cancel subscription | `cancelled` |
| `cancelled` | Turn renewal back on (system sheet) | `active` |
| System sheet | Switch plan | `active` with a row "Changes to <plan>, at your next renewal. Nothing is charged before then." |
| `active` | Renewal fails | `billing` (grace period); one notification at most |
| `billing` | Payment method fixed | `active` |
| `billing` | Grace period ends | `expired` |
| `active` | Month's AI budget reached | `lighter` until the next month starts |
| `expired` | See Telic Pro | Sheet `from=settings`, standard offer |
| Any | Refund or revoke | `expired`, same words, no blame |

Buttons cannot be double-tapped: the buy button is disabled from the tap until the store answers.

## 4. Data
### Products (one subscription group, `telic_pro`, all at the same level; Family Sharing off)
| Product id | Period | Price | Sold |
|---|---|---|---|
| `pro_monthly` | 1 month | `PRICE_MONTHLY` | Always |
| `pro_yearly` | 1 year | `PRICE_YEARLY` | Always |

Entitlement id in RevenueCat: `pro`. One offering, `default` (yearly + monthly). The server says whether the price lock is still on offer; the phone never decides from its own clock.

How the lock is kept: when `PRICE_YEARLY` is ever raised, keep active subscribers at their existing price. Apple allows this for any number of active subscribers while the price rises for new ones (https://developer.apple.com/app-store/subscriptions/, "Managing prices", read Dec 29, 2026). It covers everyone subscribed at that moment, so the server's `founder` flag is the record of who was promised, not the switch. The page speaks only of active subscribers: someone who let Pro end is not covered, which is why Your plan says the lock ends with it.

### What the sheet reads
| Field | Type | From |
|---|---|---|
| `foundingEndsAt` | ISO date or null | `GET /v1/plan`. The lock is on offer while it is set and in the future |
| `packages[].product_id`, `.localized_price`, `.price`, `.currency`, `.period` | strings, decimal | The store, through RevenueCat. Per-month figure = price / 12, rounded to 2 places, formatted in the store's currency |
| `messagesLeft`, `photosLeft` | integers | `GET /v1/plan` |
| `pending` | `{kind: message, text}` or `{kind: photo, local_uri}` or `{kind: checkin, week}` | Kept on the phone only, until Pro is on or they discard it |
| Proof card values | Existing coach turns, food logs, check-ins, today's recovery | Local database. No model call, no network |

### What Your plan reads (`GET /v1/me`)
`plan` (`free`, `pro`), `product_id`, `state` (`active`, `cancelled`, `billing_retry`, `expired`, `pending`), `renews_at`, `ends_at`, `grace_ends_at`, `next_product_id`, `founder` (boolean), `coach.cap {limit, used, resets_at}`, `photos.cap {limit, used, resets_at}`, `ai.tier` (`full`, `lighter`), `ai.lighter_until`, `checked_at`.
The numbers come from the server (`PLAN_LIMITS`).

### What it writes
Nothing but the purchase itself (through the store) and the analytics events below. The taste counters are written by the server when it serves a taste answer.

## 5. Entitlement rules, checked on the server
1. The phone never grants Pro. Every paid endpoint (coach turn, photo read, check-in 2 and later) checks the server's own record for that account.
2. The record is kept current by RevenueCat webhooks (`INITIAL_PURCHASE`, `RENEWAL`, `CANCELLATION`, `UNCANCELLATION`, `BILLING_ISSUE`, `EXPIRATION`, `PRODUCT_CHANGE`, `TRANSFER`, `REFUND`), each verified by its authorization header and applied by event time, so a late event cannot undo a newer one. After a purchase the phone calls `POST /v1/plan/refresh`, and the server asks RevenueCat directly once, so the person is not waiting on a webhook.
3. Pro is on when the entitlement is active, or in billing grace (`grace_ends_at` in the future). Cancelled-but-paid is still Pro until `ends_at`.
4. If RevenueCat cannot be reached, the last known answer stands for 3 days (decision T7).
5. Taste: `tasteMessages` and `tastePhotos` per account, ever, counted on the server, only after AI consent. A reinstall with Sign in with Apple does not reset it. RevenueCat's own anonymous id changes on every reinstall, so it is never used for this. A refused or failed answer does not use one. Safety replies never use one.
6. There is no weekly limit for Pro. Two daily guards against abuse, per account, reset at local midnight: `messagesADay` and `photosADay`. At a cap there is no upsell and no price.
7. AI budget: when a payer's model use in a calendar month passes `lighterAfterMicroUsd`, `ai.tier` becomes `lighter` until the 1st. Only allowed once the lighter model passes the safety set; until then the flag stays off. The app says so on the purchase sheet (one line) and on Your plan (when it is happening).
8. Founding: the lock is on offer only before `foundingEndsAt`. `founder` is set true when the first `pro_yearly` purchase has Apple's purchase date before `foundingEndsAt`, and false again when that subscription expires (not while it is in billing grace). A switch from monthly to yearly before the date counts.
9. Safety features (something hurts, sick, pause, calorie floors, red flags, crisis help) never check the entitlement.
10. Export and delete never check the entitlement. Deleting the account does not cancel the subscription: the delete screen says so and links to Apple's subscription page.
11. Adults only at launch: the plan sheet is never shown to an account that did not pass the age check.
12. Offline: the phone shows the last `GET /v1/me` with `checked_at`. Paid features need the network anyway.

## 6. Third parties and endpoints
| What | Use | Terms checked Dec 29, 2026 |
|---|---|---|
| Apple In-App Purchase, StoreKit 2 | The only way to pay | Guideline 3.1.1, 3.1.2 (https://developer.apple.com/app-store/review/guidelines/). Sign-up screen must show name, length, what is included, full renewal price shown prominently, restore; the billed amount must be the most prominent price; Terms and Privacy links in the app and the store listing (https://developer.apple.com/app-store/subscriptions/). HIG: https://developer.apple.com/design/human-interface-guidelines/in-app-purchase (changed Sep 17, 2026). Billing grace can be 3, 16 or 28 days; Apple retries a failed renewal for 60 days.  |
| RevenueCat (`react-native-purchases`) | Products, purchase, restore, entitlement, webhooks | Webhooks included. SDK licence MIT |
| System sheets | `Purchases.purchasePackage`, `restorePurchases`, `showManageSubscriptions`, `presentCodeRedemptionSheet` | Use the system sheet; never copy it (HIG) |

Server:
- `GET /v1/plan` -> `{ foundingEndsAt, messagesLeft, photosLeft }`
- `GET /v1/me` -> fields in section 4
- `POST /v1/plan/refresh` -> same as `/v1/me`, after asking RevenueCat
- `POST /v1/webhooks/revenuecat` -> 200 once stored; idempotent by event id

App Store Connect setup: group `telic_pro`; two products; billing grace period on, 16 days; Family Sharing off; subscription display name "Telic Pro"; Terms (EULA) and Privacy links in the listing.

## 7. Analytics events
No health values, no message text, no photo. Each carries `from`, `lock_on_offer`, `theme`, `text_size`.
| Event | When | Extra fields |
|---|---|---|
| `taste_used` | A taste answer is served | `kind`, `left` |
| `plan_opened` | Sheet shown | `taste_messages_left`, `taste_photos_left`, `proof` (`history`, `today`, `none`) |
| `plan_prices_loaded` / `plan_prices_failed` | Store answers | `ms` |
| `plan_selected` | Row tapped | `product_id` |
| `plan_buy_tapped` | Button | `product_id` |
| `plan_purchase_result` | Store answers | `product_id`, `result` (`paid`, `cancelled`, `failed`, `pending`, `owned`, `unavailable`, `offline`) |
| `plan_closed` | Close, swipe or Keep using Telic free | `how`, `seconds_open` |
| `plan_restore_result` | Restore answers | `result` (`found`, `none`, `offline`) |
| `plan_redeem_opened` | Redeem code | |
| `plan_manage_opened` | Manage or cancel | `state` |
| `plan_state_changed` | Server record changes | `to`, `product_id`, `reason` (webhook type) |
| `ai_tier_changed` | Budget reached or reset | `to` |
| `plan_pending_resumed` | Pending message, photo or check-in runs after purchase | `kind` |

## 8. Acceptance checks
1. Given a free user with no free messages left, when they send "Can I run tomorrow?", then the sheet opens with that exact text as a bubble and "Saved. It sends when Pro is on.", and no model call is made.
2. Given check 1, when they tap Close or Keep using Telic free, then they are back in Coach with the text still in the composer and nothing else on screen has changed.
3. Given check 1, when they buy and the server confirms, then "Pro is on." shows the plan, the amount paid, the renewal date and amount, and "Back to coach" shows their message sent and answered.
4. Given a free user with no free photos left, when they tap the photo button, then the sheet shows the photo, Search and Barcode as equal buttons that open those screens, and the photo is read after purchase without retaking it.
5. Given a free user whose first check-in is used, when they open week 4, then the sheet opens with their week 3 values, and their targets are unchanged if they close.
6. Given any opening, when the first frame of the sheet is drawn, then Close is visible and works, and it is at least 44 by 44 pt.
7. Given prices have loaded, when the sheet is shown at default text size on a 402 pt wide phone, then the plan name, period, full billed amount, the terms line and Keep using Telic free are visible without scrolling, and the billed amount is the largest price on screen.
8. Given the yearly row is selected, when they tap Monthly, then the button reads "Start monthly, <price>" and the terms line names that amount and "every month".
9. Given the price lock is on offer, when the sheet is shown, then the yearly price is the normal one, exactly one line states the end date and the locked price, and there is no timer, badge, percentage, saving or crossed-out price anywhere.
10. Given today is on or after `foundingEndsAt`, when the sheet opens, then the same two plans are listed at the same prices and the lock line is gone.
11. Given the window closes while the sheet is open, when they tap the button, then Apple's sheet does not open, nothing is charged, one line says the lock ended and that the price is unchanged, and a second tap buys normally.
11a. Given a yearly purchase dated before `foundingEndsAt`, then Your plan shows "Founding member" with the locked price; given a monthly purchase or a later date, then it does not.
12. Given the buy button was tapped, when they tap it again before the store answers, then no second purchase starts.
13. Given Apple's sheet is closed by the person, then the sheet returns to its earlier state with no message.
14. Given the payment fails, then "Apple could not take the payment. Nothing was charged." shows and the button works again.
15. Given Ask to Buy is pending, then the app stays free, the sheet and Your plan say "Waiting for approval", and Pro turns on without another tap when Apple approves.
16. Given the Apple account already has Pro, when they tap the button or Restore, then Pro turns on, nothing is charged and the screen says so.
17. Given Restore finds nothing, then the not-found line and Contact us show, and the plans are still buyable.
18. Given no connection, when the sheet opens, then no price and no buy button are shown, Try again works when the connection returns, and Close works throughout.
19. Given a modified app that claims Pro, when it calls a paid endpoint, then the server refuses with 402 and no model call is made.
20. Given Pro is on, when they open Your plan, then the plan name, next renewal date and amount, today's message and photo counts are shown, and Manage or cancel opens Apple's subscription sheet in one tap.
21. Given they cancel in Apple's sheet, when they return, then Your plan says "Pro ends <date>. Your log stays.", the coach still works until that date, and no offer or question was shown before or after.
22. Given a renewal fails, then Pro keeps working through the grace period, Your plan and Coach each show one line with Fix in Apple account, and at most one notification is sent.
23. Given Pro has expired or was refunded, then every log, chart, the recovery card, coach history (read only), export and delete work, and the words are "Pro has ended. Everything you logged is still here."
24. Given a payer passes the month's AI budget and the lighter model has passed the safety set, then answers continue from the lighter model, Your plan says so with the date it ends, and no feature or limit changes.
25. Given any plan state, including a cap or expiry, when the person reports pain, illness or a red-flag symptom, then the safety flow runs and no price or plan link appears in it.
26. Given largest text, then no price, date or button label is cut off, rows stack, and every control can be reached by scrolling.
27. Given dark mode, then all text meets 4.5:1 against its background.
28. Given VoiceOver, then the plan rows are announced as a radio group with name, price and period, and the reading order is the one in section 2.2.
29. Given the sheet, then it is never shown on app open, from a notification, during a live workout, or to an account that has not passed the age check or given AI consent (the consent screen comes first).
30. Given the public repository, when searched for currency amounts tied to these products, then none are found.

## 9. Settings it adds
None new. Settings > Your plan is this page (`Settings-Plan.dc.html`, drawn by `Plan.dc.html`). The settings engine no longer draws one.

## 10. Needs the owner
- Create the two products and the group in App Store Connect, with the prices, and set the 16 day grace period. Owner only.
- Paid Apps agreement, tax and banking in App Store Connect, or nothing can be sold.
- RevenueCat project and API keys; the webhook secret on the server.
- Terms of use and privacy policy text and URLs (legal text is owner only). The design links to Settings > About and Privacy until they exist.
- `foundingEndsAt`: a set number of days after public launch. The date drawn on the canvas is a sample.
- A support address for "Contact us".

## 11. Assumptions
- The sample values (5h 10m sleep, recovery 41, 16 to 10 sets, 2,700 to 2,800 kcal) are the ones already used on the canvas.
- The taste counter is shown at every count, not only from 3 down. It is one quiet line and hiding it would be less honest.
- The Coach view inside `Plan.dc.html` is a stand-in for the coach lane's screen, drawn only to play the counter and the three openings. The real counter line belongs in `Coach.dc.html`.
- Yearly is preselected. The button always names the plan and the amount, so the default cannot be bought by accident.
- A plan switch takes effect at the next renewal (same level, different length).
- Win-back, friend pass and trial states from the paywall brief are not in release 1 and are not drawn.
- Tested in a desktop browser only (light, dark, largest text, every control tapped). Not tested on a phone, with VoiceOver, or against the real store.
