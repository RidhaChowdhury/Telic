/**
 * Reads a Maestro flow and checks every command, selector and option before anything runs, the branches that may
 * never be taken included. What is not known here fails with its name and line. Nothing is passed over.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { LineCounter, parseAllDocuments } from 'yaml';

export class FlowError extends Error {
  constructor(message, at) {
    super(message);
    this.at = at;
  }
}

const COMMON = ['optional', 'label'];
const SELECTOR = [
  'id',
  'text',
  'index',
  'enabled',
  'selected',
  'checked',
  'childOf',
  'below',
  'above',
  'leftOf',
  'rightOf',
  'containsChild',
  'containsDescendants',
  'width',
  'height',
  'tolerance',
];
const NESTED = ['childOf', 'below', 'above', 'leftOf', 'rightOf', 'containsChild'];
const TAP = ['point', 'repeat', 'delay', 'waitToSettleTimeoutMs'];
const CONDITION = ['visible', 'notVisible', 'true', 'platform'];
const DIRECTIONS = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
const KEYS = ['home', 'enter', 'backspace', 'lock'];

/** The command's allowed options. null: it takes none. */
const COMMANDS = {
  tapOn: [...SELECTOR, ...TAP],
  longPressOn: [...SELECTOR, 'point'],
  assertVisible: SELECTOR,
  assertNotVisible: SELECTOR,
  copyTextFrom: SELECTOR,
  extendedWaitUntil: ['visible', 'notVisible', 'timeout'],
  scrollUntilVisible: ['element', 'direction', 'timeout', 'centerElement', 'visibilityPercentage'],
  swipe: ['start', 'end', 'direction', 'from', 'duration', 'waitToSettleTimeoutMs'],
  runFlow: ['file', 'commands', 'env', 'when'],
  repeat: ['times', 'while', 'commands'],
  launchApp: ['appId', 'stopApp', 'clearState', 'permissions', 'arguments'],
  stopApp: ['appId'],
  runScript: ['file', 'env'],
  evalScript: ['script'],
  assertTrue: ['condition'],
  inputText: ['text'],
  eraseText: ['charactersToErase'],
  openLink: ['link'],
  pressKey: ['key'],
  takeScreenshot: ['path'],
  waitForAnimationToEnd: ['timeout'],
  scroll: [],
};
/** What the short form, a command with a plain value, stands for. */
const SHORT = {
  tapOn: 'text',
  longPressOn: 'text',
  assertVisible: 'text',
  assertNotVisible: 'text',
  copyTextFrom: 'text',
  runFlow: 'file',
  runScript: 'file',
  evalScript: 'script',
  assertTrue: 'condition',
  inputText: 'text',
  eraseText: 'charactersToErase',
  openLink: 'link',
  pressKey: 'key',
  takeScreenshot: 'path',
  stopApp: 'appId',
  launchApp: 'appId',
};
const BARE = ['launchApp', 'stopApp', 'eraseText', 'waitForAnimationToEnd', 'scroll'];
const HEADER = ['appId', 'name', 'tags', 'env'];
/** What Maestro can grant on an iPhone, and what it can say to each. */
const PERMISSIONS = [
  'all',
  'bluetooth',
  'calendar',
  'camera',
  'contacts',
  'faceid',
  'health',
  'homekit',
  'location',
  'medialibrary',
  'microphone',
  'motion',
  'notifications',
  'photos',
  'reminders',
  'siri',
  'speech',
  'usertracking',
];
const ANSWERS = ['allow', 'deny', 'unset', 'always', 'inuse', 'never', 'limited'];

/** Options that are numbers: [whole, smallest, largest]. A word here would be read as nothing, and pass. */
const NUMBERS = {
  index: [true, -Infinity],
  width: [false, 0],
  height: [false, 0],
  tolerance: [false, 0],
  timeout: [false, 0],
  duration: [false, 0],
  delay: [false, 0],
  waitToSettleTimeoutMs: [false, 0],
  repeat: [true, 1],
  charactersToErase: [true, 1],
  visibilityPercentage: [false, 1, 100],
};
const YES_OR_NO = ['enabled', 'selected', 'checked', 'centerElement', 'clearState', 'stopApp'];
/** Empty or a list, these match nothing, and an assertNotVisible of nothing passes. */
const WORDS = ['id', 'text'];
/** A word that is none of these would leave its branch out on every platform. */
const PLATFORM = /^(ios|android|web)$/i;

export function isNumber(value, whole, least, most = Infinity) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return false;
  const n = Number(value);
  return Number.isFinite(n) && n >= least && n <= most && (!whole || Number.isInteger(n));
}

/** What is wrong with a value of an option, at any depth. A ${...} is asked again once it is filled in. */
export function badValue(arg) {
  for (const [key, value] of Object.entries(arg)) {
    // Commands inside are checked as commands, and env holds any text.
    if (key === 'commands' || key === 'env' || key === 'arguments' || key === 'permissions') continue;
    if (typeof value === 'string' && value.includes('${')) continue;
    if (WORDS.includes(key) && !(['string', 'number', 'boolean'].includes(typeof value) && String(value) !== ''))
      return `${key} needs words to look for, not ${JSON.stringify(value)}`;
    if (key === 'platform' && !PLATFORM.test(value)) return `platform is iOS, Android or Web, not ${value}`;
    if (Object.hasOwn(NUMBERS, key) && !isNumber(value, ...NUMBERS[key])) return `${key} is no number it can be: ${value}`;
    if (YES_OR_NO.includes(key) && !['true', 'false'].includes(String(value))) return `${key} is true or false, not ${value}`;
    if (value && typeof value === 'object') {
      const inner = badValue(value);
      if (inner) return inner;
    }
  }
  return null;
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const only = (map, allowed, what, at) => {
  for (const k of Object.keys(map))
    if (!allowed.includes(k)) throw new FlowError(`The runner does not know "${k}" in ${what}`, at);
};

export function selector(value, what, at, extra = []) {
  if (typeof value === 'string') return { text: value };
  if (!isMap(value)) throw new FlowError(`${what} needs a selector`, at);
  only(value, [...SELECTOR, ...extra], what, at);
  const out = { ...value };
  for (const k of NESTED) if (k in out) out[k] = selector(out[k], `${what} ${k}`, at);
  if ('containsDescendants' in out) {
    if (!Array.isArray(out.containsDescendants) || !out.containsDescendants.length)
      throw new FlowError(`containsDescendants in ${what} needs a list`, at);
    out.containsDescendants = out.containsDescendants.map((s) => selector(s, `${what} containsDescendants`, at));
  }
  // A tolerance alone names nothing.
  const says = [...SELECTOR, 'point'].some((k) => k in out && k !== 'tolerance');
  if (!says) throw new FlowError(`${what} has an empty selector`, at);
  return out;
}

function condition(value, what, at) {
  if (!isMap(value)) throw new FlowError(`${what} needs a condition`, at);
  only(value, CONDITION, what, at);
  if (!Object.keys(value).length) throw new FlowError(`${what} has an empty condition`, at);
  // Read as false, so the branch would be left out without a word.
  if ('true' in value && (value.true === null || value.true === '')) throw new FlowError(`${what}: true has no value`, at);
  const out = { ...value };
  for (const k of ['visible', 'notVisible']) if (k in out) out[k] = selector(out[k], `${what} ${k}`, at);
  return out;
}

/**
 * @param file a flow or a step file
 * @param skip (absolute path) => reason, for step files that only an iPhone can run. They are not read further.
 *   skip(absolute path, text) => reason, for a scrollUntilVisible or an optional extendedWaitUntil of a file, named
 *   by the text it looks for.
 */
export function load(file, skip = () => null, seen = []) {
  const path = resolve(file);
  if (seen.includes(path)) throw new FlowError(`${path} runs itself`, { file: path, line: 1 });
  if (!existsSync(path)) throw new FlowError(`There is no file ${path}`, { file: path, line: 1 });
  const lineCounter = new LineCounter();
  const docs = parseAllDocuments(readFileSync(path, 'utf8'), { lineCounter });
  for (const d of docs) if (d.errors.length) throw new FlowError(d.errors[0].message, { file: path, line: 1 });
  const lineOf = (node) => ({ file: path, line: lineCounter.linePos(node.range[0]).line });
  // The commands are the second document. In a third one they would never be read.
  if (docs.length > 2)
    throw new FlowError('A flow has a head and one list of commands, and no third document', lineOf(docs[2].contents ?? docs[2]));
  const header = docs.length > 1 ? (docs[0].toJS() ?? {}) : {};
  only(header, HEADER, 'the head of the flow', { file: path, line: 1 });
  const body = docs.at(-1)?.contents;
  if (!body?.items) throw new FlowError('No commands', { file: path, line: 1 });
  const env = header.env ?? {};

  const list = (seq, at) => {
    if (!seq?.items) throw new FlowError('A list of commands is expected', at);
    if (!seq.items.length) throw new FlowError('No commands', at);
    return seq.items.map(command);
  };

  function command(node) {
    const at = { file: path, line: lineCounter.linePos(node.range[0]).line };
    const value = node.toJSON();
    let name, arg, inner;
    if (typeof value === 'string') {
      name = value;
      if (!(name in COMMANDS)) throw new FlowError(`The runner does not know the command "${name}"`, at);
      if (!BARE.includes(name)) throw new FlowError(`${name} needs a value`, at);
      arg = {};
    } else {
      if (!isMap(value) || Object.keys(value).length !== 1) throw new FlowError('One command for each line of the list', at);
      name = Object.keys(value)[0];
      if (!(name in COMMANDS)) throw new FlowError(`The runner does not know the command "${name}"`, at);
      arg = value[name];
      inner = node.items[0].value;
      if (!isMap(arg)) {
        if (!(name in SHORT) || arg === null || Array.isArray(arg)) throw new FlowError(`${name} does not take that value`, at);
        arg = { [SHORT[name]]: arg };
      }
      only(arg, [...COMMANDS[name], ...COMMON], name, at);
      const wrong = badValue(arg);
      if (wrong) throw new FlowError(`${name}: ${wrong}`, at);
    }
    const c = { name, at, optional: arg.optional === true, label: arg.label, arg: { ...arg } };
    delete c.arg.optional;
    delete c.arg.label;
    const a = c.arg;
    const sub = (key) => inner?.items?.find((p) => String(p.key) === key)?.value;

    if (['tapOn', 'longPressOn', 'assertVisible', 'assertNotVisible', 'copyTextFrom'].includes(name)) {
      c.arg = selector(a, name, at, ['point', ...(name === 'tapOn' ? TAP : [])]);
    } else if (name === 'extendedWaitUntil') {
      if (!('visible' in a) && !('notVisible' in a)) throw new FlowError(`${name} needs visible or notVisible`, at);
      for (const k of ['visible', 'notVisible']) if (k in a) a[k] = selector(a[k], `${name} ${k}`, at);
      // Only a wait that may run out can be left out: it asks for nothing.
      const reason = c.optional && a.visible?.text !== undefined && skip(path, a.visible.text);
      if (reason) c.skip = reason;
    } else if (name === 'scrollUntilVisible') {
      a.element = selector(a.element, `${name} element`, at);
      const reason = a.element.text !== undefined && skip(path, a.element.text);
      if (reason) c.skip = reason;
      if (!DIRECTIONS.includes(a.direction ?? 'DOWN')) throw new FlowError(`No direction "${a.direction}"`, at);
    } else if (name === 'swipe') {
      if (a.direction && !DIRECTIONS.includes(a.direction)) throw new FlowError(`No direction "${a.direction}"`, at);
      if ('from' in a) a.from = selector(a.from, 'swipe from', at);
      if (!a.direction && !(a.start && a.end)) throw new FlowError('swipe needs a direction, or a start and an end', at);
    } else if (name === 'runFlow') {
      if ('when' in a) a.when = condition(a.when, 'runFlow when', at);
      if ('file' in a === 'commands' in a) throw new FlowError('runFlow needs a file or commands', at);
      if ('commands' in a) c.commands = list(sub('commands'), at);
      else {
        const target = resolve(dirname(path), a.file);
        const reason = skip(target);
        if (reason) c.skip = reason;
        else c.flow = load(target, skip, [...seen, path]);
      }
    } else if (name === 'repeat') {
      if ('while' in a) a.while = condition(a.while, 'repeat while', at);
      if (!a.while && a.times === undefined) throw new FlowError('repeat needs times or while', at);
      // Written out it is one or more: none would play nothing and pass.
      if (a.times !== undefined && !String(a.times).includes('${') && !isNumber(a.times, true, 1))
        throw new FlowError(`repeat times is no number of one or more: ${a.times}`, at);
      c.commands = list(sub('commands'), at);
    } else if (name === 'launchApp') {
      if (a.permissions !== undefined) {
        if (!isMap(a.permissions)) throw new FlowError('launchApp permissions needs names and answers', at);
        for (const [k, v] of Object.entries(a.permissions)) {
          if (!PERMISSIONS.includes(k)) throw new FlowError(`The runner does not know the permission "${k}"`, at);
          if (!ANSWERS.includes(v)) throw new FlowError(`The runner does not know the answer "${v}" for ${k}`, at);
        }
      }
    } else if (name === 'runScript') {
      c.script = resolve(dirname(path), a.file);
      if (!existsSync(c.script)) throw new FlowError(`There is no script ${a.file}`, at);
    } else if (name === 'pressKey') {
      if (!KEYS.includes(String(a.key).toLowerCase())) throw new FlowError(`The runner does not know the key "${a.key}"`, at);
    } else if (SHORT[name] && !BARE.includes(name) && a[SHORT[name]] === undefined) {
      throw new FlowError(`${name} needs ${SHORT[name]}`, at);
    }
    return c;
  }

  return { path, name: header.name, appId: header.appId, env, commands: list(body, lineOf(docs.at(-1).contents)) };
}
