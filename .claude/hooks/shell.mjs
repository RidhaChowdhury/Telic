/** Splits a shell command into the simple commands it would run, well enough to check rules against. */

/** Text between << markers is data, unless a shell reads it. */
function splitHeredocs(text) {
  const lines = text.split('\n');
  const out = [];
  const scripts = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const marks = [...lines[i].matchAll(/(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_]\w*)\1/g)];
    const toShell = /(^|[|;&(\s])(ba|z|da)?sh(\s+-\w+)*\s*(-\s*)?<</.test(lines[i]);
    for (const [, , end] of marks) {
      const body = [];
      while (++i < lines.length && lines[i].trim() !== end) body.push(lines[i]);
      if (toShell) scripts.push(body.join('\n'));
    }
  }
  return { text: out.join('\n'), scripts };
}

/** @returns {{ argv: string[], env: Record<string,string>, writes: string[], pipedFrom: string|null, more: boolean, words: string[] }[]} more: started through xargs, which adds words nobody sees here. words: all as written */
export function parse(source, depth = 0) {
  if (depth > 5) return [];
  const { text, scripts } = splitHeredocs(source.replace(/\\\r?\n/g, ' '));
  const commands = [];
  const nested = [...scripts];
  let words = [];
  let word = null;
  let writes = [];
  let pipedFrom = null;
  let redirect = false;

  const endWord = () => {
    if (word === null) return;
    if (redirect) writes.push(word);
    else words.push(word);
    redirect = false;
    word = null;
  };
  const endCommand = (op) => {
    endWord();
    redirect = false;
    const made = make(words, writes, pipedFrom);
    if (made) commands.push(made);
    pipedFrom = op === '|' && made ? made.argv[0] ?? null : null;
    words = [];
    writes = [];
  };
  /** Reads a balanced $( ... ) that starts at i, the index of "(". Returns the index of its ")". */
  const closeParen = (i) => {
    let n = 0;
    let q = null;
    for (; i < text.length; i++) {
      const c = text[i];
      if (c === '\\') i++;
      else if (q) q = c === q ? null : q;
      else if (c === "'" || c === '"') q = c;
      else if (c === '(') n++;
      else if (c === ')' && --n === 0) return i;
    }
    return text.length;
  };

  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote === "'") {
      if (c === "'") quote = null;
      else word += c;
      continue;
    }
    if (c === '\\') {
      word = (word ?? '') + (text[++i] ?? '');
      continue;
    }
    if (c === '$' && text[i + 1] === '(' && text[i + 2] !== '(') {
      const end = closeParen(i + 1);
      nested.push(text.slice(i + 2, end));
      word = `${word ?? ''}$(…)`;
      i = end;
      continue;
    }
    if (c === '`') {
      const end = text.indexOf('`', i + 1);
      nested.push(text.slice(i + 1, end < 0 ? undefined : end));
      word = `${word ?? ''}$(…)`;
      i = end < 0 ? text.length : end;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
    } else if (c === '#' && word === null) {
      while (i < text.length && text[i] !== '\n') i++;
      i--;
    } else if (c === '>') {
      if (word !== null && /^[0-9&]$/.test(word)) word = null;
      endWord();
      while (text[i + 1] === '>' || text[i + 1] === '|') i++;
      if (text[i + 1] === '&') {
        i++;
        while (/[0-9-]/.test(text[i + 1] ?? '')) i++;
      } else redirect = true;
    } else if (c === '<') {
      endWord();
      while (text[i + 1] === '<') i++;
    } else if (c === '&' && text[i + 1] === '>') {
      endWord();
    } else if (c === '&' || c === '|' || c === ';' || c === '\n') {
      if (text[i + 1] === c && c !== '\n') {
        i++;
        endCommand(c + c);
      } else endCommand(c);
    } else if (/\s/.test(c)) endWord();
    else if ((c === '(' || c === ')') && word === null) endCommand(c);
    else word = (word ?? '') + c;
  }
  endCommand(null);

  for (const cmd of commands) nested.push(...inner(cmd.argv));
  return [...commands, ...nested.flatMap((n) => parse(n, depth + 1))];
}

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '}', 'time', 'fi', 'done', 'esac']);
const WRAPPERS = { sudo: 0, nohup: 0, command: 0, builtin: 0, exec: 0, nice: 0, stdbuf: 0, setsid: 0, timeout: 1, env: 0, xargs: 0, watch: 0 };

function make(words, writes, pipedFrom) {
  const env = {};
  let more = false;
  let argv = [...words];
  for (;;) {
    const w = argv[0];
    if (w === undefined) break;
    const set = /^([A-Za-z_]\w*)\+?=(.*)$/s.exec(w);
    const name = w.split('/').at(-1);
    if (set) env[set[1]] = set[2];
    else if (KEYWORDS.has(w)) {
      // The command follows the keyword.
    } else if (Object.hasOwn(WRAPPERS, name) && argv.length > 1) {
      if (name === 'xargs') more = true;
      let skip = WRAPPERS[name];
      argv = argv.slice(1);
      while (argv.length && (argv[0].startsWith('-') || skip > 0)) {
        if (!argv[0].startsWith('-')) skip--;
        // Options that take a value: env -u NAME, xargs -n 1, nice -n 5, timeout -s KILL.
        const takes = /^-(u|n|I|P|L|s|k|C|d)$/.test(argv[0]);
        if (name === 'env' && argv[0] === '-u') env[argv[1] ?? ''] = '';
        argv = argv.slice(takes ? 2 : 1);
      }
      continue;
    } else break;
    argv = argv.slice(1);
  }
  if (!argv.length && !Object.keys(env).length && !writes.length && !more) return null;
  if (argv[0]) argv[0] = argv[0].replace(/\\/g, '/').split('/').at(-1).replace(/\.(exe|cmd)$/i, '');
  return { argv, env, writes, pipedFrom, more, words };
}

/** Commands given as text to a shell: bash -c "...", eval ... */
function inner(argv) {
  const [name, ...rest] = argv;
  if (name === 'eval') return [rest.join(' ')];
  if (/^(ba|z|da)?sh$/.test(name ?? '')) {
    const at = rest.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
    if (at >= 0 && rest[at + 1]) return [rest[at + 1]];
  }
  return [];
}
