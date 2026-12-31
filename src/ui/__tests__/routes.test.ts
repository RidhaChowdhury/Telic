import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { closeSheet } from '../kit/leave';

const app = join(__dirname, '../../app');
const read = (file: string) => readFileSync(join(app, file), 'utf8');

function router(canGoBack: boolean) {
  const went: string[] = [];
  return { went, canGoBack: () => canGoBack, back: () => void went.push('back'), replace: (href: '/') => void went.push(href) };
}

describe('closing a sheet', () => {
  it('goes back to the screen under it', () => {
    const r = router(true);
    closeSheet(r);
    expect(r.went).toEqual(['back']);
  });

  it('opens Today when nothing is under it, as after a reload on its address', () => {
    const r = router(false);
    closeSheet(r);
    expect(r.went).toEqual(['/']);
  });

  // No React Native in these tests, so the wiring is read from the files: a bare router.back() is the fault.
  it.each(['add.tsx', '_layout.tsx'])('is how %s closes the + sheet', (file) => {
    expect(read(file)).toContain('closeSheet(router)');
    expect(read(file)).not.toContain('router.back()');
  });
});

describe('addresses that left the tab bar', () => {
  // docs/USER_FLOWS.md, section 12: each old address redirects for one release.
  it.each(['crew', 'log'])('/%s still opens, on Today, and has no place in the bar', (name) => {
    const file = `(tabs)/${name}.tsx`;
    expect(existsSync(join(app, file))).toBe(true);
    expect(read(file)).toMatch(/<Redirect href="\/" \/>/);
    expect(read('(tabs)/_layout.tsx')).toContain(`<Tabs.Screen name="${name}" options={{ href: null }} />`);
  });
});
