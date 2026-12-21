import fs from 'node:fs';
import path from 'node:path';

import { fontFamily, type } from '../tokens';

/**
 * iOS picks the file for a `fontWeight` by the ending of the font's PostScript
 * name (React Native's RCTGetFontWeight), and equal-width figures only work if
 * the file has the `tnum` feature. Both are facts about the font package, so a
 * package update could quietly break them.
 */
const FILES = {
  '400': ['400Regular', 'Figtree-Regular'],
  '500': ['500Medium', 'Figtree-Medium'],
  '600': ['600SemiBold', 'Figtree-SemiBold'],
  '700': ['700Bold', 'Figtree-Bold'],
} as const;
const PACKAGE = path.join(__dirname, '../../../node_modules/@expo-google-fonts/figtree');

/** Names in a TrueType file are stored as big-endian UTF-16. */
const utf16be = (s: string) => Buffer.from(s, 'utf16le').swap16();

describe('Figtree', () => {
  it.each(Object.entries(FILES))('weight %s has the name iOS matches on, and equal-width figures', (_weight, [folder, name]) => {
    const file = fs.readFileSync(path.join(PACKAGE, folder, `Figtree_${folder}.ttf`));
    expect(file.includes(utf16be(name))).toBe(true);
    expect(file.includes('tnum')).toBe(true);
  });

  it('is on every type role, at a weight that is loaded, with equal-width figures', () => {
    for (const role of Object.values(type)) {
      expect(role.fontFamily).toBe(fontFamily);
      expect(Object.keys(FILES)).toContain(role.fontWeight);
      expect(role.fontVariant).toEqual(['tabular-nums']);
    }
  });
});
