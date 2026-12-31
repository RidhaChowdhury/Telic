// The flow runner, against a small page of its own: every command and selector, right and wrong.
// What matters most is that a wrong expectation fails.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { chromium } from 'playwright';

import { player, PHONE } from '../flows/engine.mjs';
import { load } from '../flows/load.mjs';

const PAGE = `<!doctype html><style>
  body { margin: 0; font: 16px sans-serif; background: #fff }
  button, input, [role] { min-height: 44px }
  [role=tablist] { display: flex; gap: 20px }
  #sheet { position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 5; display: none }
  #card { position: absolute; bottom: 0; left: 0; right: 0; height: 200px; background: #fff }
  #pass { position: absolute; top: 300px; left: 0; width: 200px; height: 40px; background: #000; pointer-events: none }
  #list { height: 200px; overflow: auto }
  #wide { width: 300px; height: 100px; overflow: auto; touch-action: auto }
  #wide div { width: 900px; height: 100px }
</style>
<div>Title of page</div>
<button data-testid="open" onclick="sheet.style.display='block'">Open sheet</button>
<div id="sheet"><div id="card" data-testid="card"><button onclick="sheet.style.display='none'">Close</button><span>In the sheet</span></div></div>
<div data-testid="group"><span>Inside group</span></div>
<span>Outside group</span>
<div role="button" data-testid="row" aria-label="Water. 20 oz" tabindex="0"><span>Water</span></div>
<button data-testid="count" onclick="this.textContent = Number(this.textContent) + 1">0</button>
<button data-testid="hold">Hold me</button>
<input data-testid="field" aria-label="Weight" value="45">
<button disabled data-testid="off">Disabled one</button>
<div role="tablist"><div role="tab" aria-selected="true">Today</div><div role="tab" aria-selected="false">You</div></div>
<div role="checkbox" aria-checked="true" data-testid="box">Ticked</div>
<span style="opacity:0">Clear as glass</span>
<div style="opacity:0"><span>Child of glass</span></div>
<span style="visibility:hidden">Hidden word</span>
<div style="position:relative;height:40px"><span>Under a lid</span><div style="position:absolute;inset:0;background:#000"></div></div>
<div id="pass"></div>
<div data-testid="later"></div>
<div data-testid="list" id="list"><div style="height:150px">Item top</div><div style="height:600px"></div><div data-testid="deep">Item deep</div></div>
<div id="wide" data-testid="wide"><div><span>Left end</span></div></div>
<script>
  let t;
  document.querySelector('[data-testid=hold]').onpointerdown = (e) => { t = performance.now(); };
  document.querySelector('[data-testid=hold]').onpointerup = (e) => { e.target.textContent = performance.now() - t > 2000 ? 'Held long' : 'Tapped short'; };
  setTimeout(() => { document.querySelector('[data-testid=later]').textContent = 'Came later'; }, 700);
  addEventListener('keydown', (e) => { if (e.key === 'Enter') document.body.insertAdjacentHTML('afterbegin', '<div>Entered</div>'); });
</script>`;

const PATIENCE = { lookup: 600, optional: 300 };
let browser;
let dir;
let n = 0;

before(async () => {
  browser = await chromium.launch().catch((error) => chromium.launch({ channel: 'chrome' }).catch(() => Promise.reject(error)));
  dir = mkdtempSync(join(tmpdir(), 'flows-'));
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
});

const write = (name, text) => {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
};
const flowFile = (commands) => write(`f${n++}.yml`, `appId: test.app\n---\n- launchApp\n${commands}\n`);

/** Plays the commands on the page. Resolves with the player, rejects with what failed. */
async function play(commands, { env, skip } = {}) {
  const flow = load(flowFile(commands), skip);
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true });
  await context.route('http://flows.test/**', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
  let page = null;
  const open = async (path = '') => {
    page = await context.newPage();
    await page.goto(`http://flows.test/${path}`);
    return page;
  };
  const app = {
    open: () => open(),
    link: (url) => open(url.replace('telic://', '')),
    close: () => page?.close(),
    clear: async () => {},
  };
  const p = player({ app, appId: 'test.app', env, patience: PATIENCE });
  try {
    await p.play(flow);
    return p;
  } finally {
    await context.close();
  }
}
const passes = (name, commands, how) => test(name, async () => void (await play(commands, how)));
const fails = (name, commands, why = /./, how) =>
  test(`fails: ${name}`, async () => {
    await assert.rejects(play(commands, how), (e) => {
      assert.match(e.message, why);
      assert.ok(e.at?.line > 0, 'says the line');
      return true;
    });
  });
const see = (sel) => `- assertVisible: ${sel}`;
const notSee = (sel) => `- assertNotVisible: ${sel}`;

// Side by side: each has its own browser context, and `npm run verify` gives all the tool tests two minutes.
describe('the flow runner', { concurrency: 4 }, () => {
  // Text and id
  passes('text matches the whole text, whatever the case', see("'title OF page'"));
  fails('a part of a text is not the text', see("'Title'"), /Nothing on the screen/);
  passes('a regular expression with a flag in front', see("'(?is)title.*'"));
  passes('id and text together', see("{ id: row, text: '.*20 oz' }"));
  fails('the right id with the wrong text', see("{ id: row, text: '.*21 oz' }"));
  fails('an id that is not there', see('{ id: nowhere }'));
  passes('a control speaks as one', notSee("'Water'"));
  passes('a box holds its words for its id', see('{ id: group, text: Inside group }'));
  passes('a tab says where it is', see("{ text: 'You, tab, 2 of 2', selected: false }"));

  // What is visible
  fails('transparent', see("'Clear as glass'"), /covered or transparent/);
  fails('inside something transparent', see("'Child of glass'"));
  fails('hidden', see("'Hidden word'"));
  fails('covered by something painted, black included', see("'Under a lid'"), /covered/);
  passes(
    'an open sheet: what is in it is visible, what is behind it is not',
    `- tapOn: Open sheet
${see("'In the sheet'")}
${notSee("'Title of page'")}
${notSee('{ id: count }')}
- tapOn: Close
${see("'Title of page'")}`,
  );
  fails('what is behind a sheet cannot be tapped', `- tapOn: Open sheet\n- tapOn: { id: count }`, /Nothing on the screen/);
  fails('what is behind a sheet is not visible', `- tapOn: Open sheet\n${see("'Title of page'")}`);
  fails('assertNotVisible of what is there', notSee("'Title of page'"), /Still on the screen/);
  fails('off the screen', see('{ id: deep }'));

  // Other selectors
  passes(
    'index, top to bottom',
    `${see("{ text: 'Recover|Today|You', index: 0 }")}\n- copyTextFrom: { text: '(Outside|Inside) group', index: 1 }\n- assertTrue: \${maestro.copiedText == 'Outside group'}`,
  );
  fails('index past the end', see("{ text: 'Inside group', index: 1 }"));
  passes('enabled', see('{ id: off, enabled: false }'));
  fails('enabled, wrong', see('{ id: off, enabled: true }'));
  passes('selected', see('{ text: Today, selected: true }'));
  fails('selected, wrong', see('{ text: You, selected: true }'));
  passes('checked', see('{ id: box, checked: true }'));
  fails('checked, wrong', see('{ id: box, checked: false }'));
  passes('childOf', see('{ text: Inside group, childOf: { id: group } }'));
  fails('childOf, wrong parent', see('{ text: Outside group, childOf: { id: group } }'));
  passes('below and above', see('{ text: Outside group, below: Title of page, above: Hold me }'));
  fails('below, wrong', see('{ text: Title of page, below: Outside group }'));
  fails('above, wrong', see('{ text: Outside group, above: Title of page }'));
  passes('leftOf and rightOf', `${see("{ text: 'Today.*', leftOf: 'You' }")}\n${see("{ text: 'You', rightOf: 'Today' }")}`);
  fails('rightOf, wrong', see("{ text: 'Today', rightOf: 'You' }"));
  passes(
    'containsDescendants and containsChild',
    `${see('{ id: group, containsDescendants: [Inside group] }')}\n${see('{ id: group, containsChild: Inside group }')}`,
  );
  fails('containsDescendants, wrong', see('{ id: group, containsDescendants: [Outside group] }'));
  passes('size with a tolerance', see('{ id: hold, height: 244, width: 244, tolerance: 201 }'));
  fails('size, too small', see('{ id: hold, height: 100, tolerance: 2 }'));

  // Commands
  passes('tapOn, twice with repeat', `- tapOn: { id: count, repeat: 2, delay: 20 }\n${see('{ id: count, text: "2" }')}`);
  passes('tapOn a point', `- tapOn: { id: count }\n- tapOn: { point: '50%,1%' }\n${see('{ id: count, text: "1" }')}`);
  fails('tapOn what is not there', `- tapOn: Nothing`);
  passes(
    'optional says nothing and goes on',
    `- tapOn: { text: Nothing, optional: true }\n- assertVisible: { text: Nothing, optional: true }\n${see('Hold me')}`,
  );
  passes('longPressOn holds', `- longPressOn: Hold me\n${see('Held long')}`);
  passes('a tap does not hold', `- tapOn: Hold me\n${see('Tapped short')}`);
  passes('erase and input', `- tapOn: { id: field }\n- eraseText\n- inputText: '62.5'\n${see("{ id: field, text: '62\\.5' }")}`);
  fails('inputText with no field', `- inputText: x`, /keyboard/);
  fails('eraseText with no field', `- eraseText: 3`, /keyboard/);
  passes('pressKey Enter', `- pressKey: Enter\n${see("'.*Entered.*'")}`);
  fails('Home hides the app', `- pressKey: Home\n${see('Title of page')}`, /not running|in front|Home/);
  passes(
    'launchApp without stopping brings it back as it was',
    `- tapOn: { id: count }\n- pressKey: Home\n- launchApp: { stopApp: false }\n${see('{ id: count, text: "1" }')}`,
  );
  passes('stopApp and launchApp load anew', `- tapOn: { id: count }\n- stopApp\n- launchApp\n${see('{ id: count, text: "0" }')}`);
  fails('nothing is seen in a stopped app', `- stopApp\n${notSee('Nothing')}`, /not running/);
  fails('the lock screen', `- pressKey: Lock`, /iPhone/);
  fails('launch arguments', `- launchApp: { arguments: { A: b } }`, /arguments/);
  fails('another app', `- launchApp: { appId: com.example.nights }`, /iPhone/);
  passes('openLink', `- openLink: telic://settings\n${see('Title of page')}`);
  passes(
    'extendedWaitUntil visible and notVisible',
    `- extendedWaitUntil: { visible: Came later, timeout: 3000 }\n- extendedWaitUntil: { notVisible: Nothing, timeout: 100 }`,
  );
  fails('extendedWaitUntil runs out', `- extendedWaitUntil: { visible: Never, timeout: 200 }`);
  fails(
    'extendedWaitUntil notVisible of what stays',
    `- extendedWaitUntil: { notVisible: Title of page, timeout: 200 }`,
    /Still/,
  );
  passes('scrollUntilVisible', `- scrollUntilVisible: { element: { id: wide }, direction: DOWN }`);
  fails('scrollUntilVisible to nothing', `- scrollUntilVisible: { element: Never, timeout: 800 }`);
  passes(
    'swipe moves what is under the finger',
    `- scrollUntilVisible: { element: Left end }
${see('Left end')}
- swipe: { from: { id: wide }, direction: LEFT, duration: 200 }
${notSee('Left end')}`,
  );
  passes('scroll', `- scroll`);
  passes(
    'after Home, waiting and a picture are nothing',
    `- pressKey: Home\n- waitForAnimationToEnd\n- takeScreenshot: screens/home`,
  );
  test('one listed step is left out and named', async () => {
    const p = await play('- scrollUntilVisible: { element: Never }', {
      skip: (f, words) => (words === 'Never' ? 'Apple Health.' : null),
    });
    assert.deepEqual(p.skipped, ['scrollUntilVisible "Never": Apple Health.']);
  });
  passes('waitForAnimationToEnd and takeScreenshot', `- waitForAnimationToEnd\n- takeScreenshot: screens/x`);
  passes(
    'evalScript, copyTextFrom and assertTrue',
    `- copyTextFrom: { id: row }
- evalScript: \${output.oz = parseInt(/([0-9]+) oz/.exec(maestro.copiedText)[1], 10)}
- assertTrue: \${output.oz === 20}
- assertTrue: { condition: '\${output.oz > 1}', label: More than one }`,
  );
  fails('assertTrue of what is false', `- evalScript: \${output.a = 1}\n- assertTrue: \${output.a === 2}`, /false/);
  fails('a script that throws', `- evalScript: \${nothing.at.all}`);
  fails('an assertion that fails inside a subflow', `- runFlow:\n    commands:\n      - assertVisible: Never`);

  test('runFlow: file, env and when', async () => {
    write('sub.yml', 'appId: test.app\n---\n- assertVisible: ${WORD}\n');
    write('set.js', 'output.word = WORD + " page";');
    await play(`- runFlow: { file: sub.yml, env: { WORD: Title of page } }
- runScript: { file: set.js, env: { WORD: Title of } }
- runFlow: { when: { visible: Never }, commands: [ { assertVisible: Never } ] }
- runFlow: { when: { notVisible: Title of page }, commands: [ { assertVisible: Never } ] }
- runFlow: { when: { true: '\${1 == 2}' }, commands: [ { assertVisible: Never } ] }
- runFlow: { when: { visible: '\${output.word}', true: '\${1 == 1}', platform: iOS }, commands: [ { tapOn: { id: count } } ] }
- assertVisible: { id: count, text: "1" }`);
    await assert.rejects(
      play(`- runFlow: { file: sub.yml, env: { WORD: Never } }`),
      (e) => /sub\.yml$/.test(e.at.file) && e.at.line === 3,
    );
  });
  test('repeat: times and while', async () => {
    await play(`- repeat: { times: 3, commands: [ { tapOn: { id: count } } ] }
- repeat: { while: { notVisible: { id: count, text: "5" } }, commands: [ { tapOn: { id: count } } ] }
- assertVisible: { id: count, text: "5" }`);
  });
  test('a step that only an iPhone can run is left out and named', async () => {
    write('phone.yml', 'appId: test.app\n---\n- assertVisible: Never\n');
    const p = await play('- runFlow: phone.yml', { skip: (f) => (f.endsWith('phone.yml') ? 'Apple Health.' : null) });
    assert.deepEqual(p.skipped, ['phone.yml: Apple Health.']);
  });

  test('what the runner does not know fails at once, with its name and line, branches never taken included', () => {
    for (const [commands, name] of [
      ['- hideKeyboard', 'hideKeyboard'],
      ['- tapOn: { id: a, retryTapIfNoChange: true }', 'retryTapIfNoChange'],
      ['- assertVisible: { traits: text }', 'traits'],
      ['- assertVisible: { id: a, childOf: { css: b } }', 'css'],
      ['- runFlow: { when: { visible: Never, later: 1 }, commands: [ back ] }', 'later'],
      ['- runFlow: { when: { visible: Never }, commands: [ back ] }', 'back'],
      ['- pressKey: Power', 'Power'],
      ['- swipe: { direction: SIDEWAYS }', 'SIDEWAYS'],
      ['- repeat: { times: 1, commands: [ { killApp: a } ] }', 'killApp'],
    ]) {
      assert.throws(
        () => load(flowFile(commands)),
        (e) => e.message.includes(name) && e.at.line === 4,
        commands,
      );
    }
  });
});
