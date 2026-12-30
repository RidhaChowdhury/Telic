# Waiting for the owner

One line each: date, task, what is needed, what it holds up. Remove a line when it is answered.

- Dec 29, S0-07: GitHub's one Cloudflare token can change the live server too, and `build/*` branches can now use it. The deploy job refuses the live server, but a changed workflow on a build branch could get past that. Make two tokens and keep the live one in a GitHub environment that only `main` and `v1-slice-*` may use. Holds up nothing.
- Dec 30, S0-09: `build/s0-09` has no `.maestro/parts.json`, and merging `build/cand-2` into it needs a yes. The five new flows (`accept/lift-doing`, `accept/lift-changing`, `accept/lift-sheets`, `accept/lift-leaving`, `accept/lift-summary`) must be added to that file when the two branches meet. Until then `parts.mjs` fails there. Holds up the walk that proves S0-09.
