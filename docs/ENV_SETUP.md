# Environment and keys

Where every address, key and limit lives, and who puts it there.

Not used here: Docker, Postgres, Prisma, Tailwind, a `.env` full of secrets, seed scripts.

## 1. Where each value lives

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 18, "padding": 8}}}%%
flowchart TB
  E["Public: eas.json"] --> A["In the app. Anyone<br/>can read it"]
  A ~~~ C
  C["Server key or limit:<br/>Cloudflare"] --> W["The Worker only"]
  W ~~~ G
  G["Build or deploy<br/>token: GitHub"] --> J["GitHub's jobs only"]
```

- **Anything starting `EXPO_PUBLIC_` is printed into the app.** Never put a secret there.
- **Claude sessions hold no secrets.** They do not need any: GitHub builds and deploys.
- **Filled-in files are ignored by git** from task S0-01: `.env`, `.env.local`, `server/.dev.vars`.
- **You paste keys, agents never do.** Not in chat, not in a file, not in a commit.

## 2. Start working

### On Windows

You need [Node 22](https://nodejs.org) and Git for Windows. No Mac, no Docker, no database to install.

```powershell
git clone https://github.com/RidhaChowdhury/Telic.git
cd Telic
npm ci               # packages, then the exercise set
npm run typecheck
npm test
npm run web          # look at screens in the browser
```

- The browser has no Apple Health, camera or purchases. For those, use a development build on the phone.
- The `bundle` check needs Linux. On Windows run it in WSL, or let GitHub do it.

### In a Claude cloud session

Opening the repository runs `scripts/cloud-setup.sh`: packages, the exercise set, and your name on commits. If its first lines name a problem, fix that first. The allowed domains are in CLAUDE_CODE_SETUP, section 2.

### The server on your computer

Works after task S2-02 adds `server/migrations`.

```bash
cd server
npx wrangler@4 d1 migrations apply telic --local   # a database in a folder
npx wrangler@4 dev                                 # http://localhost:8787
```

- Copy the server part of `.env.example` into `server/.dev.vars` first. Fake values are fine: tests answer for Anthropic, Apple and RevenueCat.
- The decision model has no local version. Calls to it go to Cloudflare and need a login, so tests replace it.
- A phone cannot reach `localhost`. To try the app against new server code, use the test server.

## 3. What only you can make

| # | Make | Then put it | For | By |
|---|---|---|---|---|
| 1 | Workers Paid plan on Cloudflare | nothing to copy | coach streams, higher limits, 30 days of database undo | Jan 2 |
| 2 | Anthropic account with a monthly limit, and a key | Cloudflare: `ANTHROPIC_API_KEY` | coach, photos | Jan 2 |
| 3 | RevenueCat project with the iPhone app | secret key: Cloudflare. Public key: `eas.json` | subscriptions | Jan 2 |
| 4 | Apple key for Sign in with Apple (a `.p8` file) | Cloudflare: three values below | ending sign-in when an account is deleted | Jan 2 |
| 5 | Apple keys for App Store Connect and for In-App Purchase | the first on Expo, the second in RevenueCat | TestFlight, purchases | Jan 2 |
| 6 | `telicapp.com`, bought by you and added to Cloudflare | nothing to copy: task S8-06 uses it | `api.telicapp.com`, policies, support page | Jan 2 |

Apple lets you download a `.p8` file once. Keep it in your password manager, not in this folder.

**To put a secret in Cloudflare:** Workers and Pages, the Worker, Settings, Variables and Secrets, Add, type Secret. Do it for the live server and for the test server, with different keys.

## 4. Every value

"Now" means it exists today. "R1" means the code that reads it is still to be written.

### In the app: `eas.json`

Public, all of them.

| Name | What | State |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | server address: `https://api.telicapp.com` once the domain exists, the workers.dev one until then. Empty means the app works with no server | now |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY` | RevenueCat's public app key | R1, needed |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google sign-in for Fitbit HRV | R1.2, missing |
| `submit.production.ios.ascAppId` | the app's number in App Store Connect | a placeholder. Needed for TestFlight |

Only while building, read by `app.config.ts`:

| Name | What |
|---|---|
| `IOS_BUNDLE_ID` | leave unset: `com.telic.ios` |
| `TELIC_NO_NEW_SIGNING` | `1` builds without the Lock Screen card, if signing ever breaks |
| `TELIC_APPLE_SETUP` | `1` only while registering with Apple. Never for a build |

### On the server: open values in `wrangler.toml`

| Name | What | State |
|---|---|---|
| `APPLE_AUDIENCE` | the bundle id Apple's token must name | now |
| `COACH_MODEL` | id of the coach's model | R1 |
| `COACH_MODEL_LIGHT` | id of the lighter one after heavy use. Unset until it passes the safety questions | R1 |
| `PHOTO_MODEL` | id of the model that reads photos | R1 |
| `COACH_ON` | `0` stops the coach and photos for everyone at once | R1 |
| `COACH_MEMORY_ON`, `COACH_REACH_ON` | the first two things to drop if we are late | R1 |
| `ENVIRONMENT` | `staging`, in `[env.staging.vars]` only. The live server has none | now |
| `WALK_SIGN_IN` | `1`, in `[env.staging.vars]` only: lets a walk sign its simulator in as somebody made up. Never in `[vars]`: a test fails then | now |

Connections, not values: `DB` (the database, now), `OFF_DB` (Open Food Facts, kept apart, R1), `AI` (the decision model, R1), `PER_MINUTE_3` to `PER_MINUTE_600` (the requests a minute, one rate limit binding for each number in `src/contracts/api/endpoints.ts`, in `wrangler.toml` for the live server only), `FILES` (R2 storage for heart readings and routes, R1.1).

### On the server: secrets in Cloudflare

| Name | What | State |
|---|---|---|
| `ANTHROPIC_API_KEY` | the coach and photos | R1, needed |
| `REVENUECAT_SECRET_KEY` | asks who has paid, deletes a customer | R1, needed |
| `REVENUECAT_WEBHOOK_SECRET` | proves a message is from RevenueCat. Any long random text, pasted on both sides | R1, needed |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | end Sign in with Apple on deletion. The last is the text of the `.p8` file | R1, needed |
| `PLAN_LIMITS` | every cap, free try, AI limit and offer date, as one line of JSON | R1, needed |
| `FILE_KEY_SECRET` | wraps each person's file key | R1.1 |

`PLAN_LIMITS` has these fields. The real numbers are in the owner's private notes:

```json
{ "tasteMessages": 0, "tastePhotos": 0, "messagesADay": 0, "photosADay": 0,
  "lighterAfterMicroUsd": 0, "stopADayMicroUsd": 0, "foundingEndsAt": null }
```

- There is no weekly limit. `messagesADay` and `photosADay` are guards against abuse, `lighterAfterMicroUsd` is the month's share after which a lighter model answers, and `stopADayMicroUsd` stops all AI for everyone for the day.
- `foundingEndsAt`: whoever subscribes before it keeps the yearly price.
- With a zero or a missing field the server refuses paid calls. So a forgotten value costs nothing.

The needed ones go under `[secrets]` as `required` in `wrangler.toml`. A deploy then fails if one is missing, instead of a person finding out.

### On GitHub: repository secrets

| Name | What | State |
|---|---|---|
| `EXPO_TOKEN` | starts phone builds | now |
| `CLOUDFLARE_API_TOKEN` | deploys the server. Rights: Workers Scripts and D1, edit | now |
| `CLOUDFLARE_ACCOUNT_ID` | optional: the workflow already knows the account, which is not a secret | optional |

### In a Claude session

| Name | What |
|---|---|
| `TELIC_UNATTENDED` | `1` for a night run: anything that needs you is skipped and written down |
| `TELIC_OWNER_YES` | your dated yes, such as `merge:2026-12-30`. Lasts that day. A hook stops agents from setting it |
| `CLAUDE_CODE_REMOTE` | set by Claude in cloud sessions. Do not set it |

## 5. The two servers

| | Live | Test |
|---|---|---|
| Worker | `telic-api` | `telic-api-staging` |
| Databases | `telic`, `telic-off` | `telic-staging`, `telic-off-staging` |
| Address | `api.telicapp.com`. Until it exists, and for builds that have it inside: `telic-api.ridha-pulse.workers.dev` | `telic-api-staging.ridha-pulse.workers.dev` |
| Used by | the App Store and TestFlight | simulator walks and development builds |
| Deployed | by you, on GitHub, from `main` or a `v1-slice-*` branch only | on each push of server code to a `build/*` branch. The last one pushed is running |
| Real people's data | yes | never |
| Purchases | real | Apple's sandbox |
| Sign-in | Apple only | Apple, and `POST /walk/person` for walks (`docs/API_SPEC.md`, section 2) |
| State | runs today | runs since December 30, 2026 |

Order for each deploy: migrations first, then the Worker, then one check that `/v1/health` answers. The old Worker must still work after the migration, because there is a moment between the two.

**If a deploy goes wrong:** put the previous Worker back with `npx wrangler@4 rollback`. The database can go back to any minute of the last 30 days on the paid plan, 7 on the free one. Going back loses what was saved since, so fix forward when you can.

## 6. Data to work with

| Need | Use |
|---|---|
| A full app to look at | Demo data in Settings. Development builds only: it leaves the release build |
| Exercises | downloaded from RepDB by `npm ci`, pictures into `assets/repdb`. Never commit them, the licence forbids it |
| Exercise pictures | our own, drawn by `npm run pictures` into `assets/exercises` and committed (S4-14) |
| Foods | USDA's free download, no key: plain foods into the app, packaged ones into the server, by the load script of S3-02. Tests use a small made-up list |
| A log from an older app | the made-up one in the contract checks. Never your real export |
| Someone who has paid | an Apple sandbox account you make in App Store Connect |

## 7. Is it set up?

| Check | Good |
|---|---|
| `npm run typecheck` and `npm test` | both pass |
| `node scripts/verify.mjs` | every gate that exists passes, and the rest are named with the task that adds them |
| Open the server's address plus `/v1/entries` | `401`: it is up and asks who you are |
| Actions, Deploy API, on GitHub | green |
| `gh secret list` | the two names above. It never shows values |

## Sources

Read December 29, 2026: [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [D1 undo](https://developers.cloudflare.com/d1/reference/time-travel/), [Expo variables](https://docs.expo.dev/eas/environment-variables/), [RevenueCat keys](https://www.revenuecat.com/docs/projects/authentication), [USDA](https://fdc.nal.usda.gov/api-guide).
