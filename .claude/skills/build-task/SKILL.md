---
name: build-task
description: How to build one Telic task well, from reading to passing the checks. Use when implementing anything listed in docs/tasks.json, or any feature or fix in this repository.
---

# Build a task

Work inside out. Each layer is proven before the next uses it.

1. **Contract.** What shape goes in and out? It is in `src/contracts`. If it is missing, that is another task: stop and report.
2. **Rule.** Put every number, limit and decision in `src/domain` as a pure function. Time and ids are passed in. Write its unit test first and watch it fail.
3. **Storage.** `src/data`. A schema change is a new migration at the end, plus a test that upgrades a database made by the version before.
4. **State.** A hook in `src/state`. Screens and components talk only to hooks.
5. **Screen.** From `@/ui/kit`, with tokens only. Open the drawing in `.design/` before you start and again at the end.
6. **All its states.** Loading, empty, offline, error, denied, very long text, large type, dark. Each one can be reached by a test or by demo data.
7. **Labels.** Every control has a spoken label and a `testID` that says what it is. Targets are 44 points or more.

While working:

- `npx jest <path> --watchAll=false` for the file you are on.
- `npm run verify -- --tier fast` when a layer is finished.
- `npm run flows -- --only <flow>` when a screen or a flow changed.
- Look at the screen itself: `npm run looks -- --only <screen>`, then open the pictures. Tests cannot see ugly.

Before you say it is done:

- Its acceptance tests and `npm run verify -- --tier fast` pass. Paste the last lines in the report. GitHub runs every check and every browser flow on the push, and nothing lands without them.
- Read your own diff from the top. Remove what is not needed. Is there a simpler way that already exists here?
- Go through the acceptance ids one by one and say how each is proven.
- List what only a real iPhone can show, in `docs/build/PHONE_CHECKS.md`.

A library behaves in a way you did not expect? Read its docs for the version in `package.json`, or its files in `node_modules`. Do not guess, and do not try variants until one works.
