# Build log

The lead adds a few lines after every round, newest last.

**Dec 29, 10:07 PM Houston. Start check failed, nothing built.**
- The two owner switches (unattended, owner yes) are not set in the environment. The session was also on its own branch, at the same commit as build-docs.
- Passed: clean tree, force push refused by the hook, task plan, owner as commit author, domains.
- The test server address answers 404. Expected: S0-07 makes it.
- `verify` fails on `types` only (`yaml` in docs/contracts). The S0-01 patch leaves `docs` out of the type check.
- Next: owner sets the switches and starts a new session on build-docs.

**Dec 29, 10:27 PM Houston. Start check failed again in the same session, nothing built.**
- The two owner switches are now saved in the environment, but this session started before that and cannot see them.
- Everything else passed. The test server still answers 404, as expected before S0-07.
- Next: a new session on build-docs. This one cannot pass.
