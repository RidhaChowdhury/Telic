---
name: walk
description: Start a simulator walk of Telic on GitHub's Macs, wait for it, and read the result properly. Use to prove a branch on iOS, or when a walk failed or was cancelled.
argument-hint: "[branch]"
---

# Simulator walk

Free while the repository is public. Only one walk at a time fits, so never start one while another runs.

| Walk | Macs | When |
|---|---|---|
| lean: what a browser cannot show | 2 | before landing, when the iPhone side changed. Each night on `build/r1` |
| full: every flow, about an hour | 5 | before each phone build. A lean walk never counts there |

`node scripts/release/iphone-side.mjs` names the files that ask for a walk. `npm run release:merge` refuses without it, and says how to start it.

**Start.** First push, and wait until the workflow Checks is green: never spend a walk on something it would catch.

```bash
gh api -X POST repos/RidhaChowdhury/Telic/actions/workflows/ios-smoke.yml/dispatches -f ref=<branch> -f 'inputs[walk]=lean'
gh api -X POST repos/RidhaChowdhury/Telic/actions/workflows/ios-smoke.yml/dispatches -f ref=<branch>    # the full walk
```

Do not push to that branch again until the walk ends. A new walk of the same kind and branch cancels the old one.

**Wait.** Look every 5 minutes in the foreground, or do other work and come back:

```bash
gh api "repos/RidhaChowdhury/Telic/actions/runs?branch=<branch>&per_page=3" -q '.workflow_runs[] | [.id,.name,.status,.conclusion] | @tsv'
gh api "repos/RidhaChowdhury/Telic/actions/runs/<id>/jobs" -q '.jobs[] | [.name,.status,.conclusion,(.steps|length)] | @tsv'
```

**Read the result**

| You see | It means | Do |
|---|---|---|
| `cancelled` with 0 steps | GitHub had no Mac | `gh run rerun <id> --failed`. Not a failure of the app |
| Failed in the first minutes, about Apple Health | The simulator's Health service did not start | Rerun once |
| Maestro hung or its driver did not start | The flow is retried by itself. If it failed twice, rerun once | Then treat it as real |
| A step's text or id was not found | Real, until proven otherwise | Open that Mac's screenshots and `failure-hierarchy.json` |

Never make a step optional, longer or looser to get a green tick. If the flow is wrong, say so and hand it to `acceptance-writer`.

**Then look.** Download the `screens-*` files and open the picture of every screen that changed. A green tick with an ugly or half-empty screen is a failure. Give the pictures to `design-checker`.

**Write it down** in one line of `docs/build/LOG.md`: branch, commit, run id, result, and what was wrong if anything was.
