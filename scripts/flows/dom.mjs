/**
 * Runs in the page: every element a flow could name, with what a phone would tell about it.
 * "shown" is how much of it is in the window and in its scroll views, and 0 when it is transparent, hidden or
 * covered. The function is sent to the browser as text, so it uses nothing from outside.
 */
export function snapshot() {
  const CONTROL =
    'button,a[href],[role=button],[role=link],[role=tab],[role=checkbox],[role=switch],[role=radio],[role=menuitem]';
  // Paint order is read with every element taking the pointer: a layer that lets touches through still hides.
  const all = document.createElement('style');
  all.textContent = '*{pointer-events:auto !important}';
  document.head.append(all);

  const clear = (color) => {
    // rgb() is solid, however black. Only a fourth number, or one after a slash, is how much shows.
    const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(color)?.[1] ?? /\/\s*([\d.]+)\)$/.exec(color)?.[1];
    return color === 'transparent' || (alpha !== undefined && Number(alpha) < 0.05);
  };
  const opacities = new Map();
  const opacity = (e) => {
    if (!e) return 1;
    let v = opacities.get(e);
    if (v === undefined) {
      v = Number(getComputedStyle(e).opacity) * opacity(e.parentElement);
      opacities.set(e, v);
    }
    return v;
  };
  const paints = (e) => {
    if (opacity(e) < 0.05) return false;
    if (/^(img|svg|canvas|video|input|textarea|select)$/i.test(e.tagName) || e.ownerSVGElement) return true;
    const s = getComputedStyle(e);
    if (!clear(s.backgroundColor) || s.backgroundImage !== 'none') return true;
    return [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  };
  /** The part of it inside the window and inside every box around it that cuts off. */
  const inside = (e, r) => {
    const box = {
      l: Math.max(r.left, 0),
      t: Math.max(r.top, 0),
      r: Math.min(r.right, innerWidth),
      b: Math.min(r.bottom, innerHeight),
    };
    let position = getComputedStyle(e).position;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (position === 'fixed') break;
      if (position === 'absolute' && s.position === 'static') continue;
      const c = p.getBoundingClientRect();
      if (s.overflowX !== 'visible') {
        box.l = Math.max(box.l, c.left);
        box.r = Math.min(box.r, c.right);
      }
      if (s.overflowY !== 'visible') {
        box.t = Math.max(box.t, c.top);
        box.b = Math.min(box.b, c.bottom);
      }
      position = s.position;
    }
    return box;
  };
  /** Whether nothing is painted over it at one of nine points. */
  const uncovered = (e, box) => {
    for (const fy of [0.5, 0.15, 0.85]) {
      for (const fx of [0.5, 0.1, 0.9]) {
        const stack = document.elementsFromPoint(box.l + (box.r - box.l) * fx, box.t + (box.b - box.t) * fy);
        for (const top of stack) {
          if (e.contains(top) || top.contains(e)) return true;
          if (paints(top)) break;
        }
      }
    }
    return false;
  };
  const words = (e) => (e.innerText ?? e.textContent ?? '').trim();

  const nodes = [];
  const index = new Map();
  for (const e of document.body.querySelectorAll('*')) {
    if (e.ownerSVGElement) continue;
    const id = e.getAttribute('data-testid');
    const label = e.getAttribute('aria-label') ?? e.getAttribute('alt');
    const control = e.matches(CONTROL);
    const field = e.matches('input,textarea');
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!id && !label && !control && !field && !own) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;

    // What a control says is the control's: a phone reads a button as one thing.
    const within = e.parentElement?.closest(CONTROL);
    const texts = [];
    if (!within || field) {
      if (field) texts.push(e.value, e.getAttribute('placeholder'), label);
      else if (label) texts.push(label);
      else if (control || own) texts.push(words(e));
    }
    // What a plain box with a testID holds. A phone may read it out for the box, so it counts where a selector
    // names the box by id, and never for words alone: they would be found where they have scrolled out of sight.
    const holds = id && !within && !field && !label && !control && !own ? words(e) : '';
    // A tab of the iPhone's tab bar says where it is: "Progress, tab, 2 of 5". The web bar leaves that to the phone.
    if (e.matches('[role=tab]')) {
      const tabs = [...(e.closest('[role=tablist]')?.querySelectorAll('[role=tab]') ?? [])];
      if (tabs.length) texts.push(`${label ?? words(e)}, tab, ${tabs.indexOf(e) + 1} of ${tabs.length}`);
    }
    const box = inside(e, r);
    const area = Math.max(0, box.r - box.l) * Math.max(0, box.b - box.t);
    let shown = area / (r.width * r.height);
    const whole = r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight;
    if (whole && area) shown = 1;
    if (!area || getComputedStyle(e).visibility !== 'visible' || opacity(e) < 0.05 || !uncovered(e, box)) shown = 0;

    let parent = -1;
    for (let p = e.parentElement; p; p = p.parentElement) {
      if (index.has(p)) {
        parent = index.get(p);
        break;
      }
    }
    const flag = (name) => e.getAttribute(name) ?? within?.getAttribute(name);
    index.set(e, nodes.length);
    nodes.push({
      parent,
      id,
      texts: [...new Set(texts.filter((t) => t))],
      holds,
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      shown,
      box: { x: box.l, y: box.t, w: box.r - box.l, h: box.b - box.t },
      enabled: !(e.disabled || flag('aria-disabled') === 'true' || e.closest('[aria-disabled=true],:disabled')),
      selected: flag('aria-selected') === 'true',
      checked: flag('aria-checked') === 'true' || e.checked === true,
      clickable: control || field,
    });
  }
  all.remove();
  return nodes;
}
