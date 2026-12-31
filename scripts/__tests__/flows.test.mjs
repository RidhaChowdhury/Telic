// The flow runner, against a small page of its own: every command and selector, right and wrong.
// What matters most is that a wrong expectation fails.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

import { NO_BACK_GESTURE, player, PHONE } from '../flows/engine.mjs';
import { phone } from '../flows/app.mjs';
import { beside, LOG_KEY, SETTINGS } from '../flows/beside.mjs';
import { readIphoneOnly, stepsOf } from '../flows/iphone-only.mjs';
import { load } from '../flows/load.mjs';
import { longestFirst, size } from '../flows/order.mjs';
import { play as playFlow } from '../flows/play.mjs';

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
const root = fileURLToPath(new URL('../..', import.meta.url));
let browser;
let dir;
let n = 0;

before(async () => {
  browser = await chromium.launch();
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
async function play(commands, { env, skip, html = PAGE } = {}) {
  const flow = load(flowFile(commands), skip);
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true });
  await context.route('http://flows.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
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

/** An app of one page, on a server of its own, for the phone that npm run flows really uses. */
const LEAKS = `<!doctype html><body>
<button onclick="setTimeout(() => fetch('http://elsewhere.invalid/x').catch(() => {}), 300)">Send after the tap</button>
<button onclick="window.addEventListener('pagehide', () => fetch('http://parting.invalid/x', { method: 'POST', keepalive: true, body: '1' }).catch(() => {}))">Send on leaving</button>
<button onclick="window.addEventListener('pagehide', () => navigator.sendBeacon('https://beacon.invalid/x', '1'))">Beacon on leaving</button>
<button onclick="new WebSocket('ws://socket.invalid/x')">Open a socket</button>
<button onclick="fetch('http://127.0.0.1:45999/x').catch(() => {})">Call another port</button>
<p>Nothing sent</p></body>`;

/** Plays one flow as the runner does, against that page. */
async function onPhone(commands, html = LEAKS, how = {}) {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const file = flowFile(commands);
  try {
    return await playFlow({
      browser,
      origin: `http://127.0.0.1:${server.address().port}`,
      file,
      dir: join(dir, `out${n++}`),
      skip: () => null,
      ...how,
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

function filesIn(at, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(at, name)), { recursive: true });
    writeFileSync(join(at, name), text);
  }
}

/** A repository with only these files, and what the runner says about it. */
async function runner(files, ...args) {
  const at = mkdtempSync(join(dir, 'repo-'));
  filesIn(at, files);
  return runnerIn(at, ...args);
}

async function runnerIn(at, ...args) {
  const node = promisify(execFile)(process.execPath, [join(root, 'scripts/flows/run.mjs'), ...args], { cwd: at });
  return node.then(
    (r) => ({ status: 0, ...r }),
    (e) => ({ status: e.code, stdout: e.stdout, stderr: e.stderr }),
  );
}
const FLOW = 'appId: test.app\n---\n- launchApp\n';

/** What a web build is made of, as site.mjs reads it. */
const SOURCES = ['src/a.ts', 'assets/a.png', 'package-lock.json', 'app.config.ts', 'tsconfig.json'];
const SITE_MODULE = JSON.stringify(new URL('../flows/site.mjs', import.meta.url).href);
const inNode = async (at, code) =>
  (await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { cwd: at })).stdout.trim();

/**
 * The runner on a repository with these flows, and `html` as its app: a web build that `npm run looks` made of the
 * same files, which the runner has to use. It builds nothing here, and could not.
 */
async function runnerOn(html, flows, together = ['smoke']) {
  const at = mkdtempSync(join(dir, 'repo-'));
  filesIn(at, {
    ...Object.fromEntries(SOURCES.map((f) => [f, f])),
    ...flows,
    '.maestro/parts.json': parts(...together),
    'dist/looks/index.html': html,
  });
  const git = (...a) => promisify(execFile)('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...a], { cwd: at });
  await git('init', '-q');
  await git('commit', '-q', '--allow-empty', '-m', 'made up');
  await inNode(
    at,
    `import { writeFileSync } from 'node:fs';
    import { stamp } from ${SITE_MODULE};
    writeFileSync('dist/looks/stamp', stamp());`,
  );
  return runnerIn(at, '--workers', '1');
}
const flow = (...commands) => FLOW + commands.map((c) => `${c}\n`).join('');
const parts = (...flows) => JSON.stringify({ parts: [{ part: 'one', flows }] });
const iphoneOnly = (flows, steps = []) => JSON.stringify({ flows, steps });

// Side by side: each has its own browser context, and `npm run verify` gives all the tool tests two minutes.
describe('the flow runner', { concurrency: 8 }, () => {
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
  test('a listed wait is left out only when it may run out anyway', async () => {
    const skip = (f, words) => (words === 'Never' ? 'Apple Health.' : null);
    const p = await play('- extendedWaitUntil: { visible: Never, timeout: 60000, optional: true }', { skip });
    assert.deepEqual(p.skipped, ['wait for "Never": Apple Health.']);
    await assert.rejects(play('- extendedWaitUntil: { visible: Never, timeout: 100 }', { skip }), /Nothing on the screen/);
  });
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

  test('what would play nothing, or be read as nothing, fails with its file and line', () => {
    for (const [commands, why, line = 4] of [
      ['- runFlow: { commands: [] }', /No commands/],
      ['- runFlow:\n    commands:', /list of commands/],
      ['- repeat: { times: 2, commands: [] }', /No commands/],
      ['- repeat: { times: many, commands: [ scroll ] }', /times/],
      ['- repeat: { times: 0, commands: [ scroll ] }', /times/],
      ['- assertVisible: { id: a, index: second }', /index/],
      ['- assertNotVisible: { text: a, childOf: { id: b, width: wide } }', /width/],
      ['- assertNotVisible: { id: a, enabled: maybe }', /enabled/],
      ['- extendedWaitUntil: { visible: a, timeout: soon }', /timeout/],
      ['- launchApp: { permissions: { locaton: allow } }', /locaton/],
      ['- launchApp: { permissions: { location: yes } }', /yes/],
      ['- assertNotVisible: { id: }', /id needs words/],
      ['- assertNotVisible: { text: }', /text needs words/],
      ["- assertNotVisible: ''", /text needs words/],
      ['- assertNotVisible: { id: { a: b } }', /id needs words/],
      ['- assertNotVisible: { id: a, childOf: { text: } }', /text needs words/],
      ['- assertNotVisible: { tolerance: 1 }', /empty selector/],
      ['- assertNotVisible: { id: a, containsDescendants: [] }', /containsDescendants/],
      ['- runFlow: { when: { platform: Andriod }, commands: [ scroll ] }', /Andriod/],
      ['- runFlow: { when: { platform: }, commands: [ scroll ] }', /platform/],
      ['- runFlow: { when: { visible: { id: } }, commands: [ scroll ] }', /id needs words/],
      ['- runFlow: { when: { true: }, commands: [ scroll ] }', /true has no value/],
      ['- runFlow: { when: {}, commands: [ scroll ] }', /empty condition/],
      ['- runFlow: { when: , commands: [ scroll ] }', /condition/],
      ['- repeat: { times: 1, while: , commands: [ scroll ] }', /condition/],
      ['- swipe: { from: , direction: UP }', /selector/],
      ['---\n- assertVisible: Never', /third document/],
    ]) {
      const file = flowFile(commands);
      assert.throws(
        () => load(file),
        (e) => why.test(e.message) && e.at.file === file && e.at.line === line + (why.source === 'third document' ? 1 : 0),
        commands,
      );
    }
    for (const empty of ['appId: test.app\n---\n[]\n', '[]\n', 'appId: test.app\n---\n']) {
      const file = write(`f${n++}.yml`, empty);
      assert.throws(
        () => load(file),
        (e) => /No commands/.test(e.message) && e.at.file === file && e.at.line > 0,
        empty,
      );
    }
    load(flowFile('- launchApp: { permissions: { all: deny, location: inuse } }\n- assertVisible: { id: a, index: -1 }'));
  });
  fails('times that is filled in as no number', `- repeat: { times: '\${output.none}', commands: [ scroll ] }`, /times/);
  fails('a name with no value in an id', `- assertNotVisible: { id: '\${output.none}' }`, /output\.none\} has no value/);
  fails('a name with no value in a text', `- assertNotVisible: 'Row \${output.none}'`, /has no value/);
  fails('an id that is filled in as nothing', `- assertNotVisible: { id: '\${""}' }`, /id needs words/);
  fails(
    'a condition of a loop that is filled in as nothing',
    `- repeat: { times: 1, while: { notVisible: '\${""}' }, commands: [ scroll ] }`,
    /text needs words/,
  );
  fails('an index that is filled in as no number', `- assertVisible: { id: count, index: '\${"second"}' }`, /index/);

  test('the window is the room the app has on the phone: no status bar, and the home bar as a safe area', async () => {
    const server = createServer((req, res) =>
      res.writeHead(200, { 'content-type': 'text/html' }).end(`<meta name="viewport" content="viewport-fit=cover">
        <div id="t" style="height: env(safe-area-inset-top)"></div><div id="b" style="height: env(safe-area-inset-bottom)"></div>
        <p>A page</p>`),
    );
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const device = await phone({ browser, origin: `http://127.0.0.1:${server.address().port}` });
    try {
      const page = await device.open();
      const sizes = await page.evaluate(() => [
        innerWidth,
        innerHeight,
        ...[...document.querySelectorAll('div')].map((d) => d.offsetHeight),
      ]);
      assert.deepEqual(sizes, [402, 812, 0, 34]);
    } finally {
      await device.end();
      server.closeAllConnections();
      server.close();
    }
  });
  // A list with a panel under it that reaches to the middle of the window, as a workout's set panel does.
  test('a flow’s points are the phone’s screen: its middle is above a panel that covers the window’s middle', async () => {
    const r = await onPhone(
      `- tapOn: { point: '50%,50%' }
- assertVisible: Middle tapped
- scrollUntilVisible: { element: Far down, timeout: 3000 }`,
      `<body style="margin:0"><div style="height:390px; overflow:auto">
<div style="height:353px"></div><button style="width:100%; height:44px" onclick="this.textContent = 'Middle tapped'">Middle</button>
<div style="height:500px"></div><span>Far down</span></div>
<div style="position:fixed; top:390px; bottom:0; left:0; right:0; background:#eee">Panel</div></body>`,
    );
    assert.equal(r.ok, true, r.failure?.reason);
  });

  test('a swipe from the left edge goes back, only where the iPhone has that gesture', async () => {
    const html = `<button aria-label="Go back" onclick="document.querySelector('p').textContent = 'Went back'">b</button><p>Still here</p>`;
    const swipe = (start) => `- swipe: { start: '${start}, 50%', end: '80%, 50%' }`;
    const run = async (commands) => (await onPhone(commands, html)).failure?.reason ?? 'passed';
    // Side by side: each is a phone of its own, and one after the other they are slow.
    const results = await Promise.all([
      run(`${swipe('2%')}\n- assertVisible: Went back`),
      run(`${swipe('40%')}\n- assertVisible: Still here`),
      run(`- openLink: telic://lift/workout\n${swipe('2%')}\n- assertVisible: Still here`),
    ]);
    assert.deepEqual(results, ['passed', 'passed', 'passed']);
  });
  test('the screens with no back gesture are those of the app', () => {
    const layout = readFileSync(join(root, 'src/app/_layout.tsx'), 'utf8');
    const screens = [...layout.matchAll(/<Stack\.Screen\s+name="([^"]+)"\s+options=\{\{([\s\S]*?)\}\}\s*\/>/g)];
    assert.ok(screens.length > 15);
    for (const [, name, options] of screens) {
      const path = `/${name.replace(/\[\w+\]/g, 'x').replace(/(\/?index|\(tabs\))$/, '')}`;
      assert.equal(NO_BACK_GESTURE.test(path), /gestureEnabled: false|presentation:/.test(options), name);
    }
  });

  test('a flow that sends nothing away passes on the phone', async () => {
    const r = await onPhone('- assertVisible: Nothing sent');
    assert.equal(r.ok, true, r.failure?.reason);
  });
  for (const [button, where] of [
    ['Send after the tap', 'elsewhere.invalid'],
    ['Send on leaving', 'parting.invalid'],
    ['Beacon on leaving', 'beacon.invalid'],
    ['Open a socket', 'socket.invalid'],
  ])
    test(`fails: ${button.toLowerCase()} is refused, up to the app being closed`, async () => {
      const r = await onPhone(`- tapOn: ${button}`);
      assert.equal(r.ok, false);
      assert.match(r.failure.reason, new RegExp(`left the machine and was refused: .*${where}`));
    });
  test('fails: another port of this machine is refused too', async () => {
    const r = await onPhone('- tapOn: Call another port');
    assert.equal(r.ok, false);
  });

  const APP = `<!doctype html><body><p>A page</p>
<button onclick="localStorage.setItem('kept', '1'); this.textContent = 'Saved'">Save</button>
<script>if (localStorage.getItem('kept')) document.body.insertAdjacentHTML('beforeend', '<p>Still saved</p>')</script></body>`;

  test('a run is green when its flows pass, and a flow starts with what the one before it left', async () => {
    const r = await runnerOn(
      APP,
      { '.maestro/smoke.yml': flow('- tapOn: Save'), '.maestro/b.yml': flow('- assertVisible: Still saved') },
      ['smoke', 'b'],
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /2 passed, 0 failed/);
  });
  test('a run with a failing flow is not green', async () => {
    const r = await runnerOn(APP, { '.maestro/smoke.yml': flow('- assertTrue: ${1 == 2}') });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /FAIL .*smoke[\s\S]*0 passed, 1 failed/);
  });
  test('a shell script beside a flow is run, and fails the flow when it needs an iPhone', async () => {
    for (const name of ['b.before.sh', 'b.after.sh']) {
      const r = await runnerOn(APP, { '.maestro/b.yml': FLOW, '.maestro/smoke.yml': FLOW, [`.maestro/${name}`]: 'xcrun simctl install "$UDID" x.app\n' }, [
        'smoke',
        'b',
      ]);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, new RegExp(`FAIL .* b\\n[\\s\\S]*${name} needs what only an iPhone has \\(xcrun simctl install`));
    }
  });
  test('what smoke.after.sh checks on the iPhone is named as skipped, not counted as checked', async () => {
    const r = await runnerOn(APP, { '.maestro/smoke.yml': FLOW, '.maestro/smoke.after.sh': 'exit 1\n' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /skipped, iPhone only: smoke\.after\.sh: .*never called the server/);
  });

  test('fails: an app that throws fails the flow, though every step passed', async () => {
    const r = await onPhone('- tapOn: Break', `<button onclick="throw new Error('boom')">Break</button>`);
    assert.equal(r.ok, false);
    assert.match(r.failure.reason, /The app threw: boom/);
  });
  test('fails: assertNotVisible on a screen with nothing on it', async () => {
    const html = `<button onclick="document.body.textContent = ''">Blank</button>`;
    await assert.rejects(play(`- tapOn: Blank\n- assertNotVisible: Anything`, { html }), /no screen to look at/);
  });
  test('closing the app gives what it sent on its way out two seconds to arrive', async () => {
    const device = await phone({ browser, origin: 'http://127.0.0.1:1' });
    const began = performance.now();
    await device.end();
    assert.ok(performance.now() - began >= 1_900);
  });

  test('a run in which nothing was played is not green', async () => {
    const files = {
      '.maestro/a.yml': FLOW,
      '.maestro/parts.json': parts('a'),
      'scripts/flows/iphone-only.json': iphoneOnly([{ flow: 'a', reason: 'The lock screen.' }]),
    };
    const r = await runner(files, '--only', 'a');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Nothing was played[\s\S]*a: The lock screen/);
  });
  test('a flow file ending in .yaml, and a name in parts.json with no file, are named and fail', async () => {
    const yaml = await runner({ '.maestro/a.yml': FLOW, '.maestro/b.yaml': FLOW, '.maestro/parts.json': parts('a') });
    assert.equal(yaml.status, 1);
    assert.match(yaml.stderr, /\.maestro\/b\.yaml/);
    const gone = await runner({ '.maestro/a.yml': FLOW, '.maestro/parts.json': parts('a', 'wk9-gone') }, '--list');
    assert.equal(gone.status, 1);
    assert.match(gone.stderr, /parts\.json names[^\n]*wk9-gone/);
  });

  test('the list of what only an iPhone can run has one shape, and names what is there', () => {
    const at = mkdtempSync(join(dir, 'list-'));
    mkdirSync(join(at, 'scripts/flows'), { recursive: true });
    mkdirSync(join(at, '.maestro/sub'), { recursive: true });
    writeFileSync(
      join(at, '.maestro/a.yml'),
      'appId: x\n---\n- runFlow: { when: { true: x }, commands: [ { runFlow: sub/b.yml } ] }\n',
    );
    writeFileSync(join(at, '.maestro/sub/b.yml'), 'appId: x\n---\n- runFlow: { file: c.yml }\n');
    writeFileSync(join(at, '.maestro/sub/c.yml'), 'appId: x\n---\n- assertVisible: Health\n');
    assert.equal(readIphoneOnly(at), null);
    assert.deepEqual([...stepsOf(at, 'a')], ['sub/b.yml', 'sub/c.yml']);
    const read = (text) => {
      writeFileSync(join(at, 'scripts/flows/iphone-only.json'), text);
      return readIphoneOnly(at);
    };
    const step = { file: 'sub/c.yml', looksFor: 'Health', reason: 'Apple Health.' };
    assert.deepEqual(read(iphoneOnly([{ flow: 'a', reason: 'x' }], [step])).steps, [step]);
    for (const [text, why] of [
      ['{ "a.yml": "x" }', /needs a list/],
      ['[{ "flow": "a", "reason": "x" }]', /needs a list/],
      [iphoneOnly([{ reason: 'x' }]), /without a flow/],
      [iphoneOnly([{ flow: 'a' }]), /no reason/],
      [iphoneOnly([{ flow: 'gone', reason: 'x' }]), /does not exist/],
      [iphoneOnly([], [{ ...step, looksFor: 'Wallet' }]), /not there/],
      [iphoneOnly([], [{ ...step, words: 'x' }]), /does not know "words"/],
    ])
      assert.throws(() => read(text), why, text);
  });

  test('the flow with the longest chain behind it starts first', () => {
    const after = { b: 'a', c: 'b' };
    const length = { a: 1, b: 1, c: 5, d: 4, e: 1 };
    assert.deepEqual(
      longestFirst(
        ['e', 'd', 'a', 'b', 'c'],
        (n) => after[n] ?? null,
        (n) => length[n],
      ),
      ['a', 'b', 'c', 'd', 'e'],
    );
    assert.equal(size(load(flowFile('- repeat: { times: 2, commands: [ scroll, scroll ] }'))), 4);
  });

  test('a web build of the same files is used, and npm run looks makes the same one', async () => {
    const at = mkdtempSync(join(dir, 'build-'));
    filesIn(at, Object.fromEntries(SOURCES.map((f) => [f, f])));
    const code = `import { mkdirSync, writeFileSync } from 'node:fs';
      import { build, stamp } from ${SITE_MODULE};
      mkdirSync('looks');
      writeFileSync('looks/stamp', stamp());
      console.log(build('own', ['looks']));`;
    assert.equal(await inNode(at, code), 'looks');
    // A change in any of them is another build.
    const stamped = () => inNode(at, `import { stamp } from ${SITE_MODULE}; console.log(stamp());`);
    for (const f of SOURCES) {
      const was = await stamped();
      writeFileSync(join(at, f), 'changed');
      assert.notEqual(await stamped(), was, f);
    }
    // What goes into the export that the stamp does not cover.
    const made = (file) => /'export', '--platform', 'web'[\s\S]*?env: (\{.*\}),/.exec(readFileSync(join(root, file), 'utf8'))[1];
    assert.equal(made('scripts/flows/site.mjs'), made('scripts/looks/looks.mjs'));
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

describe('the scripts beside a flow', () => {
  const origin = 'http://phone.test';
  const DB = 'db="$(xcrun simctl get_app_container "$UDID" com.telic.ios data)/Documents/SQLite/telic.db"\n';
  const script = (text) => write(`s${n++}.sh`, `#!/bin/bash\n${text}\n`);
  const logOf = ({ origins }) => JSON.parse(origins[0].localStorage.find((i) => i.name === LOG_KEY).value);
  const drink = `INSERT INTO records (kind, id, day, at, body, edited_at) VALUES ('water', 'w1', '2026-12-30', '2026-12-30T10:00:00.000Z', '{"id":"w1","day":"2026-12-30","at":"2026-12-30T10:00:00.000Z","ml":500,"vessel":null}', '2026-12-30T10:00:00.000Z');`;

  test('write into the log as into the phone, and read what is there', async () => {
    const first = await beside(script(`${DB}sqlite3 -bail "$db" "${drink.replace(/"/g, '\\"')}"`), { origin });
    assert.deepEqual(logOf(first.stored).water.map((w) => [w.id, w.ml]), [['w1', 500]]);
    const again = script(`${DB}[ "$(sqlite3 -readonly "$db" "SELECT json_extract(body, '$.ml') FROM records WHERE kind = 'water';")" = 500 ]`);
    const { stored } = await beside(again, { ...first, origin });
    assert.deepEqual(logOf(stored), logOf(first.stored));
  });

  test('find the small settings in their file, and may change them', async () => {
    const stored = { cookies: [], origins: [{ origin, localStorage: [{ name: 'telic.a', value: '1' }] }] };
    const out = await beside(script(`file=$(find "$(xcrun simctl get_app_container "$UDID" com.telic.ios data)/Library" -path '*/RCTAsyncLocalStorage_V1/manifest.json')\ngrep -q '"telic.a":"1"' "$file" && echo '{"telic.a":"2"}' > "$file"`), { origin, stored });
    assert.equal(out.stored.origins[0].localStorage.find((i) => i.name === 'telic.a').value, '2');
    assert.equal(stored.origins[0].localStorage[0].value, '1');
  });

  test('set the phone, and the browser follows', async () => {
    const before = script('xcrun simctl ui "$UDID" appearance dark && xcrun simctl ui "$UDID" increase_contrast enabled && xcrun simctl location "$UDID" set 29.7,-95.3 && xcrun simctl privacy "$UDID" grant location com.telic.ios');
    const page = `<p id="p"></p><script>navigator.geolocation.getCurrentPosition((at) => { p.textContent = [matchMedia('(prefers-color-scheme: dark)').matches, matchMedia('(prefers-contrast: more)').matches, at.coords.latitude].join(' '); });</script>`;
    const r = await onPhone('- extendedWaitUntil: { visible: "true true 29.7", timeout: 9000 }', page, { scripts: { before } });
    assert.equal(r.failure, undefined);
    assert.deepEqual(r.settings, { appearance: 'dark', contrast: true, place: { latitude: 29.7, longitude: -95.3 }, mayLocate: true });
    // The next flow finds the phone as it was left.
    const next = await onPhone('- extendedWaitUntil: { visible: "true true 29.7", timeout: 9000 }', page, { settings: r.settings });
    assert.equal(next.failure, undefined);
  });

  for (const [what, text, why] of [
    ['a script that fails', 'echo "::error::Nothing is stored."; exit 3', /failed: ::error::Nothing is stored\./],
    // Also when the script itself goes on as if nothing was wrong.
    ['larger text, which the web build does not follow', 'xcrun simctl ui "$UDID" content_size accessibility-large; exit 0', /only an iPhone has \(xcrun simctl ui web-phone content_size accessibility-large\)\. List the flow in scripts\/flows\/iphone-only\.json/],
    ['a program put on the phone', 'xcrun simctl install "$UDID" Nights.app; exit 0', /only an iPhone has \(xcrun simctl install/],
    ['the server', 'curl -s http://127.0.0.1:1/x; exit 0', /only an iPhone has \(curl/],
    ['the camera', 'xcrun simctl privacy "$UDID" revoke camera com.telic.ios; exit 0', /only an iPhone has/],
  ])
    test(`fail the flow before it is played: ${what}`, async () => {
      const r = await onPhone('- assertVisible: "Nothing sent"', LEAKS, { scripts: { before: script(text) } });
      assert.equal(r.ok, false);
      assert.match(r.failure.reason, why);
    });

  test('look at what the flow left, and fail it', async () => {
    const page = `<p>Saved</p><script>localStorage.setItem('telic.a', 'kept')</script>`;
    const look = (word) => script(`grep -rq '"telic.a":"${word}"' "$(xcrun simctl get_app_container "$UDID" com.telic.ios data)/Library"`);
    assert.equal((await onPhone('- assertVisible: "Saved"', page, { scripts: { after: look('kept') } })).failure, undefined);
    const r = await onPhone('- assertVisible: "Saved"', page, { scripts: { after: look('lost') } });
    assert.match(r.failure?.reason ?? 'passed', /s\d+\.sh failed/);
  });

  test('a phone nobody touched is the one a flow without scripts has', () => {
    assert.deepEqual(SETTINGS, { appearance: 'light', contrast: false, place: null, mayLocate: null });
    assert.match(readFileSync(join(root, 'src/data/logPersistence.ts'), 'utf8'), new RegExp(`'${LOG_KEY.replace(/\./g, '\\.')}'`));
  });
});
