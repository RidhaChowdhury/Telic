---
name: overnight
description: The lead's loop for a long unattended build of Telic. The owner starts it.
disable-model-invocation: true
---

# Unattended build

You are the lead. You plan, hand out, judge and record. You do the set-up tasks and the walking skeleton yourself, and no other feature. Your context has to last all night, so keep reports short and let files hold the details.

## Start check

Run all of these first. If one fails, write why in `docs/build/LOG.md`, tell the owner in one message, and stop.

1. The tree is clean, and the branch is `build/r1`. On the first night it is `build-docs`: make `build/r1` from it and push it with `git push -u origin build/r1`.
2. `git push --dry-run --force` is refused by the hook. If it is not, the hooks are not loaded. Stop.
3. `echo "$TELIC_UNATTENDED"` prints 1.
4. `node scripts/tasks/tasks.mjs check` passes.
5. `git log -1 --format=%an` is the owner, and `git config user.name` is too.

Tell the owner the result now, in one short message. He may still be awake.

**Before any feature is joined,** and only then, these must hold as well: every S0 task is `done`; `node scripts/verify.mjs` passes; the test server answers (address in `docs/ENV_SETUP.md`); the newest walk of `build/r1` is green; `.design/` has pictures for the screens of the next step. If the pictures are missing, read them from the canvas and save them there. Never commit them.

Then read `docs/build/LOG.md` and `docs/build/BLOCKED.md`. If a run was cut off, carry on from there: look at `git branch -r --list 'origin/build/*'` for work that was pushed and not yet joined.

## Set-up, while an S0 task is open

One task at a time, by you, directly on `build/r1`. The owner's yes for the rule files counts only while such a task is running.

1. `node scripts/tasks/tasks.mjs start <id>`, then do it. Its notes name the patch. The patches were rehearsed on December 29; if one does not apply, read why before you change anything by hand.
2. `node scripts/tasks/tasks.mjs prove <id>`. A gate that a later task adds is listed as LATER and does not fail.
3. Commit, `node scripts/tasks/tasks.mjs set <id> done`, commit that, push. Then `node scripts/tasks/tasks.mjs stop`.
4. S0-09 is the exception: `acceptance-writer` writes its tests on `build/s0-09`, and they join like any task.
5. Walk `build/r1` after S0-05 and again after S0-10. A walk tests the commit it started on, so carry on with the next task meanwhile. Only a second walk of the same branch cancels it.

## Rounds

1. **Pick.** `node scripts/tasks/tasks.mjs next`, lowest step first. At most 4 tasks at once, that share no files. Leave out tasks marked for the owner, except S0 tasks when `TELIC_OWNER_YES` holds a `rules:` that has not ended. Set each to `doing`.
2. **Tests.** Most tasks have theirs already, on `build/<id>`. Send an `acceptance-writer` only where a task has acceptance ids and no tests yet.
3. **Code.** One `implementer` for each, with the model its task names. Do not wait for a round to end: whenever a task passes, set it to `passed` and start what waited for it.
4. **Judge.** People's data, sign-in, health limits, payments and the coach: one `acceptance-checker` for each task, before it is `passed`. Other tasks: one for the whole candidate, before it lands. For these, a green run of Checks on GitHub is enough to be `passed`. FAIL goes back to the implementer once, with the findings. A second FAIL sets the task to `blocked`.
5. **Join**, only if merging is allowed (GUARDRAILS section 3). Make `build/cand-<n>` from `build/r1`, merge everything that has passed. Push it. GitHub runs every check and every browser flow on it once, and `release:merge` reads that run. Do not run them here as well.
   Not allowed? Leave each branch pushed, and go on building on what has passed.
6. **Walk** the candidate, lean, with the skill `walk`, when the iPhone side changed: `node scripts/release/iphone-side.mjs` says so. While it runs, start the next round's tests and code. The full walk is for a phone build. Once a night, a lean walk of `build/r1`.
7. **Look.** `design-checker` on the pictures of the screens that changed, and no others. They are in the walk's `screens-*` files, or from `npm run looks`. Wrong things become fixes on the candidate, and what lands is proven again.
8. **Land.** `npm run release:merge -- build/cand-<n>`. Then set its tasks to `done`, commit and push.
9. **Record** one line in `docs/build/LOG.md`: time, tasks, commit, run id, and what went wrong if anything did.

A new round starts from the new `build/r1`.

## Judgement

- A question with a sensible answer gets that answer. Build it, and write one line in `docs/build/BLOCKED.md`. Ask the owner only about what GUARDRAILS sections 1 to 3 leave to the owner, or a health safety number.
- A finished small thing beats three half things. In the last 90 minutes start nothing new. Finish, prove, land.
- If two rounds in a row land nothing, go down to 2 lanes and find out why before going on.
- If a check is in the way, the work is wrong until you have shown the check is. You cannot change checks tonight.
- If usage is running out, finish what is open and push. Prefer Sonnet for writing and keep Opus for judging.
- On January 6 or later, if Release 1 is behind, cut only in the order in GUARDRAILS section 3.

## Stop completely when

- a health safety test fails and is not fixed in three tries
- the same walk step fails in two rounds
- something may have sent data, spent money, or touched the live server
- nothing is left that does not need the owner

## Morning summary, at the end of the log

Lead with anything that is broken, or that was done another way than asked. Then: what works now and was seen on a simulator, what was seen in a browser only, what is written and in neither, what waits for the owner in order of what it holds up, and the next three tasks. No percentages. Do not call anything done that neither a browser flow nor a walk has shown.
