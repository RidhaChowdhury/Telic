---
name: walk
description: Start a simulator walk of Telic on GitHub's Macs, wait for it, and read the result properly. Use to prove a branch on iOS, or when a walk failed or was cancelled.
argument-hint: "[branch]"
---

# Simulator walk

Free while the repository is public. About 45 minutes on 3 Macs. Only one walk at a time fits, so never start one while another runs.

**Start**

```bash
npm run verify                              # never spend a walk on something this would catch
git push origin <branch>
gh workflow run ios-smoke.yml -R RidhaChowdhury/Telic --ref <branch> -f phone=false
# if gh refuses in a cloud session:
gh api -X POST repos/RidhaChowdhury/Telic/actions/workflows/ios-smoke.yml/dispatches -f ref=<branch>
```

Do not push to that branch again until the walk ends. A new walk of the same branch cancels the old one.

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
