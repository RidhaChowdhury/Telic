# Waiting for the owner

One line each: date, task, what is needed, what it holds up. Remove a line when it is answered.

- Dec 29, S0-07: GitHub's one Cloudflare token can change the live server too, and `build/*` branches can now use it. The deploy job refuses the live server, but a changed workflow on a build branch could get past that. Make two tokens and keep the live one in a GitHub environment that only `main` and `v1-slice-*` may use. Holds up nothing.
- Dec 30, icons: a yes to add the package `phosphor-react-native` (MIT, no native code) in place of `lucide-react-native`. Pick and reasons in LOG.md. It changes `src/ui/kit/icons.ts`, how the kit draws an icon, and DESIGN_SYSTEM section 5. Holds up nothing: every icon is named by meaning, so the swap is one small task at any time.
- Dec 30, S1-01, WATER-003 and WATER-004: 160 oz is allowed, but it is 4,732 ml, and the limit in milliliters is 4,730. When somebody types 160 oz and switches to ml, may it still be added? The tests only say that 160 oz comes back as 160 and can then be added. Holds up nothing.
