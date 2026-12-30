#!/usr/bin/env node
/**
 * PreToolUse. Holds docs/GUARDRAILS.md. The rules are in policy.mjs; this only reads the call and answers.
 * settings.json sets onFailure "block", so a crash here stops the call instead of letting it through.
 */
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { contextFor, relativeTo, rootOf } from './context.mjs';
import { checkCommand, checkFile, checkTool } from './policy.mjs';

/** The file as it will be after an Edit or Write. */
function after(path, { content, old_string: from, new_string: to, replace_all: all }) {
  if (content !== undefined) return content;
  let text = '';
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    // A new file.
  }
  return all ? text.split(from).join(to) : text.replace(from, () => to);
}

function judge(input) {
  const { tool_name: tool, tool_input: args = {}, cwd } = input;
  if (tool === 'Bash' || tool === 'PowerShell' || tool === 'Monitor') {
    const root = rootOf(cwd);
    return root && args.command ? checkCommand(args.command, contextFor(root, input, cwd)) : null;
  }
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') {
    const file = args.file_path ?? args.notebook_path;
    const root = rootOf(dirname(file));
    const path = root && relativeTo(root, file);
    return path ? checkFile(path, contextFor(root, input), after(file, args)) : null;
  }
  return tool.startsWith('mcp__') ? checkTool(tool) : null;
}

const verdict = judge(JSON.parse(readFileSync(0, 'utf8')));
if (verdict) {
  const alone = verdict.decision === 'ask' && process.env.TELIC_UNATTENDED === '1';
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: alone ? 'deny' : verdict.decision,
        permissionDecisionReason: alone ? `${verdict.reason} The owner is away: write it in docs/build/BLOCKED.md and take the next task. Do not look for another way.` : verdict.reason,
      },
    }),
  );
}
