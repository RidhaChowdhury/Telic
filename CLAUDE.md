@AGENTS.md

## Claude Code only

- Settings, hooks, agents and skills are in `.claude/`. `docs/CLAUDE_CODE_SETUP.md` explains them.
- To build a task, use the skill `build-task`. To check on iOS, use `walk`.
- Acceptance tests come from the agent `acceptance-writer`, before the code. Finished work is judged by `acceptance-checker`. Neither is the agent that wrote the code.
- A hook that stops you is telling you the rule. Do not look for another way. If the owner is away, write it in `docs/build/BLOCKED.md` and take other work.
- When you compact, keep: the task id, the branch, what is failing, and what is waiting for the owner.
