import { began, ended, saveOpen, settle, type Editing } from './settle';

/** A number field as iOS has it: it saves in its blur event, which comes a moment after it was asked to give the cursor up. */
function field(log: string[], { blurs = true, name = 'weight' } = {}) {
  const save = () => void log.push(`save ${name}`);
  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    save();
    ended(e);
  };
  const e: Editing = {
    stop: () => {
      log.push(`stop ${name}`);
      if (blurs) setTimeout(leave, 30);
    },
    save,
  };
  began(e);
  return { e, leave };
}

describe('an action waits for the number that is still being typed', () => {
  let log: string[];
  beforeEach(() => {
    jest.useFakeTimers();
    log = [];
  });
  afterEach(() => {
    jest.runAllTimers();
    jest.useRealTimers();
  });
  const done = () => log.push('done');

  it('runs at once when nothing is being typed', () => {
    settle(done);
    expect(log).toEqual(['done']);
  });

  // No keyboard comes up, so nothing about a keyboard is ever said. The field is all there is to go by.
  it('with a Bluetooth keyboard: saves first, then runs', () => {
    field(log);
    settle(done);
    expect(log).toEqual(['stop weight']);
    jest.advanceTimersByTime(30);
    expect(log).toEqual(['stop weight', 'save weight', 'done']);
  });

  // The field has the cursor from the first moment, long before the keyboard says that it is up.
  it('with the keyboard still sliding up: the same', () => {
    setTimeout(() => log.push('keyboard is up'), 250);
    field(log);
    jest.advanceTimersByTime(10);
    settle(done);
    jest.advanceTimersByTime(300);
    expect(log).toEqual(['stop weight', 'save weight', 'done', 'keyboard is up']);
  });

  it('keeps the order when there are two actions, and runs each once', () => {
    field(log);
    settle(done);
    settle(() => log.push('finish'));
    jest.runAllTimers();
    expect(log.filter((x) => !x.startsWith('stop'))).toEqual(['save weight', 'done', 'finish']);
  });

  it('is not held up by the cursor going from one field to the other', () => {
    const weight = field(log);
    const reps = field(log, { name: 'reps' });
    weight.leave();
    settle(done);
    jest.runAllTimers();
    expect(log).toEqual(['save weight', 'stop reps', 'save reps', 'done']);
    reps.leave();
  });

  it('runs when the field went away with its set', () => {
    const it = field(log, { blurs: false });
    settle(done);
    ended(it.e);
    expect(log).toEqual(['stop weight', 'done']);
  });

  it('saves and runs by itself when the field never says that it stopped', () => {
    field(log, { blurs: false });
    settle(done);
    jest.advanceTimersByTime(600);
    expect(log).toEqual(['stop weight', 'save weight', 'done']);
    jest.advanceTimersByTime(5000);
    settle(done);
    expect(log).toEqual(['stop weight', 'save weight', 'done', 'done']);
  });

  it('saves when the app goes to the back, and stays open', () => {
    field(log);
    saveOpen();
    settle(done);
    jest.runAllTimers();
    expect(log).toEqual(['save weight', 'stop weight', 'save weight', 'done']);
  });
});
