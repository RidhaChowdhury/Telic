# Verification

Anything a machine can check is a check here, not a sentence in a document. One command decides: `npm run verify`. The same command runs on an agent's machine and on GitHub.

**Nothing is skipped in silence.** A check that a later task adds is listed as LATER, with that task. From the moment that task is being proven or is done, a missing check is a failure.

## Four moments

| When | What runs | Time | If it fails |
|---|---|---|---|
| After each edit | that file is formatted and linted | about 3 s | the agent sees it at once |
| Before an agent may finish | the quick checks | about 1 min | it has to keep working |
| On every push to `build/*`, on GitHub | everything without a Mac, and every browser flow beside it | about 15 min | not done |
| Before anything is joined to the release branch | all of that, once, on what lands. A lean walk when the iPhone side changed | nothing more, or a walk | not joined |

Once a night: packages with known holes, version fit, and the coach questions.

The first two times were measured on December 29 on a quiet cloud machine, check by check. The others are estimates.

## The gates

Made by `npm run verify -- --list`. Seconds are the budget. A gate that takes four times as long is stopped.

<!-- gates:start -->
| Gate | Catches | When | Seconds |
|---|---|---|---|
| `plan` | Loops in the plan, two agents owning one file, acceptance ids nobody covers | fast, full | 2 |
| `guardrails` | Changed migrations, edited acceptance tests, silenced errors, unfinished text, secrets, Claude as author | fast, full | 5 |
| `types` | Type errors in the app | fast, full | 20 |
| `server-types` | Type errors in the server | fast, full | 20 |
| `lint` | Screens that reach into the database, raw colours and sizes, hooks used wrongly | fast, full | 40 |
| `format` | Noise in later changes | full | 10 |
| `contracts` | App, server, database and documents that disagree | full | 30 |
| `related` | Broken tests next to what changed | fast | 60 |
| `unit` | Wrong rules, storage and server behaviour. Coverage floor on src/domain | full | 90 |
| `safety` | Any break of the health limits | fast, full | 20 |
| `accept` | Behaviour that does not match the PRD | full | 90 |
| `claims` | Tasks called done without a test | full | 2 |
| `tools` | Broken hooks and checkers, and a changed number in the foods that ship | full | 40 |
| `looks` | Cut-off text, small targets, missing labels, crashes, in light, dark and large text | full | 240 |
| `bundle` | JavaScript that does not build for the iPhone | full | 180 |
| `packages` | Known security holes in packages | night | 20 |
| `doctor` | Package versions that do not fit Expo 58 | night | 40 |
| `coach` | A coach that got less safe, less true or less kind | night | 900 |
<!-- gates:end -->

## Rehearsed on December 29

The set-up was tried on a copy of the repository, not on GitHub and not on a Mac.

| Tried | Result |
|---|---|
| Contracts: types, 33 checks, documents match, API description | pass |
| Server database steps 1 to 5, in Cloudflare's own local D1 | pass |
| Plan: no loops, no shared files, all 437 checks covered | pass |
| Hooks and checkers | 45 tests pass |
| S0-01, S0-02 and S0-06 applied in order | types, server types, format, contracts, 464 tests and the iPhone bundle pass |
| S0-03 | applies. Lint then finds 51 errors and 1 warning, which are its work |
| S0-04, S0-05 | the patches apply. Not run |
| S0-10 | Expo's doctor: 20 of 20. Permission texts read back from the config |

**Known now:** the nightly check `packages` will fail. Three packages with a high finding come in through Expo's build tools and `react-native-svg`. Fix by updating those when a fixed version is out, never by lowering the check.

## Who checks the checkers

- The hooks and checkers have their own tests in `scripts/__tests__/`. They run as the gate `tools`.
- The rule files cannot be changed during a normal task. The hook blocks it, and the gate `guardrails` finds it if the hook was missed.
- `acceptance-checker` breaks a feature on purpose, and sees whether its test notices.

## What these cannot tell you

- Whether it feels right. That is you, with the phone.
- Whether a design is the right one.
- Hooks read the text of a command. A strange enough command could get past one. The gate reads the commits, so it does not depend on that.
