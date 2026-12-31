/** Something that is being changed and is not saved yet: a field with the cursor in it, or a finger on the dial. */
export interface Editing {
  /** Asks it to stop. It saves by itself and then calls `ended`, which for a text field is a moment later. */
  readonly stop: () => void;
  /** Saves at once. Only for one that did not stop when asked. */
  readonly save: () => void;
}

/** iOS answers within a frame or two. Longer than this and it is not going to, and Done must not die with it. */
const PATIENCE_MS = 600;

const open = new Set<Editing>();
let waiting: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function run() {
  if (timer) clearTimeout(timer);
  timer = null;
  const actions = waiting;
  waiting = [];
  for (const action of actions) action();
}

export function began(e: Editing) {
  open.add(e);
}

/** Call this after the last number is saved. */
export function ended(e: Editing) {
  open.delete(e);
  if (open.size === 0) run();
}

/**
 * Runs an action once a number still being typed is saved. A field saves when it loses the cursor, so this takes the
 * cursor away and waits for that. It never asks about the keyboard: with a Bluetooth one there is none on screen, and one
 * that is still sliding up does not count as there yet, and both times the last number was lost.
 */
export function settle(action: () => void) {
  if (open.size === 0) return action();
  waiting.push(action);
  timer ??= setTimeout(() => {
    for (const e of open) e.save();
    open.clear();
    run();
  }, PATIENCE_MS);
  for (const e of [...open]) e.stop();
}

/** Saves what is being changed and leaves it open: the app goes to the back and may not come forward again. */
export function saveOpen() {
  for (const e of open) e.save();
}
