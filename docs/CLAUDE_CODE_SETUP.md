# Claude Code setup

Where the build runs, what to switch on, and what this repository adds. Tonight's steps are in [OVERNIGHT.md](OVERNIGHT.md).

## 1. Where it runs

| | Cloud session | Your Windows PC |
|---|---|---|
| Keeps going when you close everything | Yes | No. It must stay awake |
| Permission mode for a long run | Auto | Auto |
| Hooks and deny rules from this repository | Yes | Yes |
| Allow rules from this repository | No, auto mode decides instead | Yes, once you trust the folder |
| Plugins | Added on your claude.ai account | Installed on the PC |
| TypeScript language server plugin | Does not start | Works |
| iPhone simulator | No | No. It needs a Mac |
| Machine | 4 processors, 16 GB memory, 30 GB disk | Yours |

Neither can run an iPhone simulator, so both use GitHub's Macs. Sources: [cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web), [what carries over](https://code.claude.com/docs/en/cloud-environments), [code intelligence](https://code.claude.com/docs/en/plugins/code-intelligence).

**Three traps, all handled in this setup**

1. **Start from the right branch.** `main` is the first version from December 16. Pick `build-docs` the first time and `build/r1` after that.
2. **Agent worktrees start from `main` unless told otherwise.** `.claude/settings.json` sets `worktree.baseRef` to `head`.
3. **One repository per session.** Add a second one and the cloud session stops loading this repository's hooks and deny rules.

## 2. Set up the cloud environment (10 minutes, once)

At [claude.ai/code](https://claude.ai/code), edit the environment:

- **Allowed domains**, on top of the package managers: `expo.dev`, `*.expo.dev`, `*.blob.core.windows.net`, `world.openfoodfacts.org`, `api.nal.usda.gov`, and the test server, `telic-api-staging.ridha-pulse.workers.dev`.
- **Environment variables**, the two switches only you set:
  - `TELIC_UNATTENDED=1` for a night run. It turns "ask the owner" into "skip and write it down". Remove it when you are working with it.
  - `TELIC_OWNER_YES` is your dated yes: `rules:2026-12-30,merge:2026-12-30` for the first night. `rules` counts only during set-up tasks, `merge` lets proven work be joined. Each lasts to the end of its day. Not needed from January 3 to 8.
- **No secrets.** Anyone who can use the environment can read its variables. GitHub Actions holds the Expo and Cloudflare tokens.
- **Connectors:** keep GitHub and Claude artifacts (for the design canvas). Turn off mail, calendar, money and everything else. In auto mode Claude can use a connector without asking.

## 3. Plugins to add

**Cloud:** add them at [claude.ai/customize/plugins](https://claude.ai/customize/plugins), then start a new session. **PC:** run the command.

| Plugin | Made by | For | Risk |
|---|---|---|---|
| [expo](https://github.com/expo/skills) | Expo | Current SDK 58 guidance, animation, builds | Its server can start builds and paid simulators. Our hook blocks those |
| [cloudflare](https://github.com/cloudflare/skills) | Cloudflare | Workers, D1, rate limits, deploys | Its server can change live resources. Our hook blocks that |
| [skills](https://github.com/software-mansion-labs/skills) from `swmansion` | Software Mansion, who make Reanimated and Gesture Handler | Drag, sheets, sliders, charts in SVG | Text only. Most of its 11 skills are not for us |
| [security-guidance](https://code.claude.com/docs/en/security-guidance) | Anthropic | A second look at every change, for leaks and injection | Two model reviews count toward your limits |

```bash
claude plugin install expo@claude-plugins-official --scope project
claude plugin install cloudflare@claude-plugins-official --scope project
claude plugin marketplace add software-mansion-labs/skills
claude plugin install skills@swmansion --scope project
claude plugin install security-guidance@claude-plugins-official --scope project
```

**Add when it is time**

| Plugin | When | Command |
|---|---|---|
| [revenuecat](https://github.com/RevenueCat/rc-claude-code-plugin), by RevenueCat | Once your account exists. It signs in as you and can change products | `claude plugin install revenuecat@claude-plugins-official` |
| [building-react-native-apps](https://github.com/callstackincubator/agent-skills), by Callstack | The speed pass before the freeze | `claude plugin marketplace add callstackincubator/agent-skills` then `claude plugin install building-react-native-apps@callstack-agent-skills` |
| [typescript-lsp](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/typescript-lsp), by Anthropic | Only if you work on the PC | `npm install -g typescript-language-server typescript` then `claude plugin install typescript-lsp@claude-plugins-official` |

Already inside Claude Code, nothing to install: `/code-review`, `/goal`, worktrees and subagents.

## 4. Your list

You said you have your own plugins and skills to add. Paste them here or in chat. Before one goes in, four questions: who makes it, what can it run, does it overlap with something above, and does it earn its context in every session.

| Yours | Verdict |
|---|---|
| nothing sent yet | |

## 5. Skip these

| Skip | Why |
|---|---|
| Maestro MCP | Drives a simulator on the same machine. We have none. Walks run on GitHub |
| Xcode, Swift language server | Need a Mac |
| Testing bundle from Callstack | Its device tool needs a local simulator |
| Superpowers | A good general method, but it brings its own planning and review loop, which would fight ours |
| Ralph loop | `/goal` does this now, built in |
| Frontend design | Invents a look. Yours is already drawn |
| Figma, Stripe, GitHub plugins | Design is not in Figma, payments go through Apple, `gh` is enough |
| Commit commands, Hookify | Our commit rules and hooks already exist |
| Context7 | Expo, Cloudflare and Tamagui publish their own current docs |
| Agent teams | Experimental, and teammates share one folder, so they overwrite each other |

## 6. What this repository adds

**Agents** in `.claude/agents/`

| Agent | Model | Job |
|---|---|---|
| `acceptance-writer` | Opus | Writes tests from PRD ids before any code. Never reads the implementation |
| `implementer` | set per task | Builds one task in its own worktree |
| `acceptance-checker` | Opus | Judges finished work in a fresh context. Cannot edit |
| `design-checker` | Fable | Compares screenshots with the canvas. Cannot edit |

**Skills** in `.claude/skills/`: `build-task` (one task from start to merged), `walk` (start and read a simulator walk), `overnight` (the lead's loop, only you can start it).

**Hooks** in `.claude/hooks/`. Their scripts have tests, and the settings pass the published schema and Claude Code's own check. They have not yet run inside a live session, so the kickoff tests one first.

| When | Does |
|---|---|
| Before an edit | Blocks protected files, shipped migrations, acceptance tests and files outside the task |
| Before a command | Blocks or asks for everything in GUARDRAILS sections 1 and 2 |
| After an edit | Formats and lints that file, about 3 seconds |
| Before an agent may finish | Runs the quick checks, about a minute. A failing agent keeps working |

**Models.** Sonnet for well-specified work, Opus for sync, purchases, the coach and all checking, Fable for the coach and settings screens. On Max, [Fable may use up to half of the weekly allowance](https://support.claude.com/en/articles/15424964-claude-fable-models-on-your-plan), and it uses it faster.

## 7. Usage limits

- Max has a five-hour limit and a weekly one, shared with everything else you do in Claude. Anthropic does not publish the numbers. [Source](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan)
- One burst of many agents [can use up the week before the five hours end](https://code.claude.com/docs/en/errors#youve-hit-your-session-limit). So: at most four lanes at once.
- In an open terminal, Claude Code [waits for a reset and carries on, up to three times](https://code.claude.com/docs/en/interactive-mode#wait-for-a-usage-limit-to-reset). The docs do not say a cloud session does. If it has stopped, send "continue".
- Run `/usage` before you start. Under half a week left is a reason to start smaller.
