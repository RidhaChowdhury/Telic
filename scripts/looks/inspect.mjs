/**
 * Runs inside the page. Finds what a person would trip over: text that is cut off, overlapping or too faint, and
 * controls that are too small or have no spoken label. Returns [{ kind, what }], where `what` names the element.
 *
 * It must stand alone: Playwright sends its source to the browser. selftest.html has one of each fault, and every
 * run starts by checking that they are all found.
 */
export function inspect({ target, contrast }) {
  const found = [];
  const report = (kind, what) => found.push({ kind, what: what.replace(/\s+/g, ' ').trim().slice(0, 80) });
  const CONTROL =
    'a[href],button,input,textarea,select,[role=button],[role=link],[role=switch],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=slider],[role=spinbutton],[tabindex="0"]';

  // Letters that let a tap through would be missing from elementsFromPoint, and what covers them would go unseen.
  const solid = document.head.appendChild(document.createElement('style'));
  solid.textContent = '* { pointer-events: auto !important }';

  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const ownText = (el) =>
    [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.data)
      .join('')
      .trim();
  const texts = [...document.body.querySelectorAll('*')].filter(
    (el) => !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) && ownText(el) && shown(el),
  );

  /** Where the letters are: as wide as the words, as tall as the line they sit on. */
  const inkOf = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const words = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const inline = getComputedStyle(el).display === 'inline' || el instanceof SVGElement;
    return {
      left: words.left,
      right: words.right,
      top: inline ? words.top : box.top,
      bottom: inline ? words.bottom : box.bottom,
    };
  };
  const ink = new Map(texts.map((el) => [el, inkOf(el)]));
  /** The part of it that can be seen, once every parent has cut it. */
  const seen = new Map(
    texts.map((el) => {
      const at = { ...ink.get(el) };
      for (let up = el; up; up = up.parentElement) {
        const s = getComputedStyle(up);
        const box = up.getBoundingClientRect();
        if (s.overflowX !== 'visible') [at.left, at.right] = [Math.max(at.left, box.left), Math.min(at.right, box.right)];
        if (s.overflowY !== 'visible') [at.top, at.bottom] = [Math.max(at.top, box.top), Math.min(at.bottom, box.bottom)];
      }
      return [el, at];
    }),
  );

  if (!texts.length) report('blank', 'nothing on the screen');

  // Cut off: by its own box, by a parent, or by the edge of the phone. Things that scroll sideways may run on.
  for (const el of texts) {
    if (el instanceof SVGElement) continue;
    const own = getComputedStyle(el);
    if (own.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) report('cut-off', ownText(el));
    else if (own.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + parseFloat(own.fontSize) / 2)
      report('cut-off', ownText(el));
    else {
      const at = ink.get(el);
      let slides = false;
      for (let up = el.parentElement; up; up = up.parentElement) {
        const s = getComputedStyle(up);
        const box = up.getBoundingClientRect();
        if (/auto|scroll/.test(s.overflowX) && up.scrollWidth > up.clientWidth + 1) slides = true;
        const wide = /hidden|clip/.test(s.overflowX) && !slides && (at.right > box.right + 1 || at.left < box.left - 1);
        // A parent of no height is a closed drawer, not a cut.
        const tall =
          /hidden|clip/.test(s.overflowY) &&
          !/auto|scroll/.test(s.overflowY) &&
          box.height > 0 &&
          at.top < box.bottom &&
          at.bottom > box.bottom + 2;
        if (/auto|scroll/.test(s.overflowY)) break;
        if (wide || tall) {
          report('cut-off', ownText(el));
          slides = true;
          break;
        }
      }
      if (!slides && (at.right > innerWidth + 1 || at.left < -1)) report('cut-off', ownText(el));
    }
  }

  // Broken: a word with no room of its own goes on in the next line. It may break after a hyphen or a slash.
  for (const el of texts) {
    if (el instanceof SVGElement) continue;
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      for (const word of node.data.matchAll(/[^\s/\u2013\u2014-]{2,}/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) report('broken', word[0]);
      }
    }
  }

  const rgba = (c) => {
    const n = (c.match(/[\d.]+/g) ?? []).map(Number);
    return n.length < 3 ? [0, 0, 0, 0] : [n[0], n[1], n[2], n[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const opaque = (el) => rgba(getComputedStyle(el).backgroundColor)[3] === 1;

  // Overlap: two texts in the same place, unless something solid is between them.
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const [a, b] = [texts[i], texts[j]];
      if (a.contains(b) || b.contains(a)) continue;
      const [p, q] = [seen.get(a), seen.get(b)];
      const left = Math.max(p.left, q.left);
      const right = Math.min(p.right, q.right);
      const top = Math.max(p.top, q.top);
      const bottom = Math.min(p.bottom, q.bottom);
      if (right - left <= 2 || bottom - top <= 4) continue;
      const stack = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
      const [first, second] = [stack.indexOf(a), stack.indexOf(b)].sort((x, y) => x - y);
      if (first >= 0 && stack.slice(first, second).some(opaque)) continue;
      report('overlap', `${ownText(a).slice(0, 36)} / ${ownText(b).slice(0, 36)}`);
    }

  // Too faint. Text on a picture is left out, because its background cannot be known here.
  const light = ([r, g, b]) => {
    const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  for (const el of texts) {
    if (el.closest('[aria-disabled=true],[disabled]')) continue;
    const at = seen.get(el);
    if (at.right <= at.left || at.bottom <= at.top) continue;
    const stack = document.elementsFromPoint((at.left + at.right) / 2, (at.top + at.bottom) / 2);
    const from = stack.indexOf(el);
    const behind = [];
    if (from >= 0) behind.push(...stack.slice(from));
    else for (let up = el; up; up = up.parentElement) behind.push(up);
    const layers = [];
    let picture = false;
    for (const b of behind) {
      if (b !== el && (b.tagName === 'IMG' || (b instanceof SVGElement && b.tagName !== 'svg' && b.tagName !== 'g')))
        picture = true;
      const c = rgba(getComputedStyle(b).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    if (picture) continue;
    const ground = layers.reduceRight((under, c) => over(c, under), [255, 255, 255, 1]);
    const style = getComputedStyle(el);
    const colour = rgba(el instanceof SVGElement ? style.fill : style.color);
    for (let up = el; up; up = up.parentElement) colour[3] *= Number(getComputedStyle(up).opacity);
    const [hi, lo] = [light(over(colour, ground)), light(ground)].sort((x, y) => y - x);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < contrast) report('faint', `${ownText(el)} (${ratio.toFixed(1)} to 1)`);
  }

  // Controls. One inside another belongs to the outer one. Many alike side by side, such as the bars of a chart, are one fault.
  const small = new Map();
  for (const el of document.querySelectorAll(CONTROL)) {
    if (!shown(el) || el.parentElement.closest(CONTROL) || el.closest('[aria-hidden=true]')) continue;
    const by = el.getAttribute('aria-labelledby');
    const name = [
      el.getAttribute('aria-label'),
      by && document.getElementById(by)?.textContent,
      el.innerText,
      el.placeholder,
      el.title,
    ].find((t) => t?.trim());
    const id = el.dataset.testid ?? el.closest('[data-testid]')?.dataset.testid ?? el.tagName.toLowerCase();
    if (!name) report('no-label', id);
    // React Native's switch is Apple's own on the phone. This one only stands in for it.
    if (el.matches('input[role=switch]')) continue;
    const box = el.getBoundingClientRect();
    if (box.width >= target - 0.5 && box.height >= target - 0.5) continue;
    const size = `${Math.round(box.width)} x ${Math.round(box.height)}`;
    const row = small.get(el.parentElement) ?? small.set(el.parentElement, new Map()).get(el.parentElement);
    row.set(size, [...(row.get(size) ?? []), name?.trim() ?? id]);
  }
  for (const row of small.values())
    for (const [size, names] of row) {
      if (names.length > 3) report('small', `${names.length} alike, the first is ${names[0]} (${size})`);
      else for (const n of names) report('small', `${n} (${size})`);
    }
  solid.remove();
  return found;
}

/** Runs inside the page. Makes every text larger, as the phone's text size does. The browser has no such setting. */
export function enlarge(by) {
  const todo = [...document.body.querySelectorAll('*')].filter(
    (el) =>
      !el.dataset.large &&
      (el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim())),
  );
  const sizes = todo
    .map((el) => [el, getComputedStyle(el)])
    .map(([el, s]) => [el, parseFloat(s.fontSize), parseFloat(s.lineHeight)]);
  for (const [el, font, line] of sizes) {
    el.dataset.large = '1';
    el.style.setProperty('font-size', `${font * by}px`, 'important');
    if (line) el.style.setProperty('line-height', `${line * by}px`, 'important');
  }
}
