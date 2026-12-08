import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ayahAt, ayahIndex, QuranNavigation, TOTAL_AYAHS, type NavigationUnit } from '../src/lib/practice-navigation';
import { indexQuran } from '../src/lib/quran-words';

const quran = indexQuran(JSON.parse(readFileSync(new URL('../public/quran.json', import.meta.url), 'utf8')));
const meta = JSON.parse(readFileSync(new URL('../public/mushaf.json', import.meta.url), 'utf8'));
const nav = new QuranNavigation(quran, meta.pages);
it('covers all ayahs exactly once in every partition', () => {
  for (const [unit, count] of [['rub', 240], ['hizb', 60], ['juz', 30], ['surah', 114], ['page', 604]] as [NavigationUnit, number][]) {
    expect(nav.count(unit)).toBe(count);
    let previous = -1;
    for (let number = 1; number <= count; number++) {
      const range = nav.range({ unit, from: number, to: number, custom: false });
      expect(ayahIndex(range.from)).toBe(previous + 1);
      previous = ayahIndex(range.to);
    }
    expect(previous).toBe(TOTAL_AYAHS - 1);
  }
});
it('agrees with the existing mushaf juz boundaries', () => { expect(nav.starts.juz).toEqual(meta.juz); });
it('selects complete sections by default and includes both custom endpoints', () => {
  expect(nav.range({ unit: 'surah', from: 2, to: 100, custom: false })).toEqual({ from: { surah: 2, ayah: 1 }, to: { surah: 2, ayah: 286 } });
  expect(nav.range({ unit: 'surah', from: 112, to: 114, custom: true })).toEqual({ from: { surah: 112, ayah: 1 }, to: { surah: 114, ayah: 6 } });
  const range = nav.range({ unit: 'rub', from: 1, to: 4, custom: true });
  expect(range).toEqual(nav.range({ unit: 'hizb', from: 1, to: 1, custom: false }));
  expect(nav.range({ unit: 'hizb', from: 1, to: 2, custom: true })).toEqual(nav.range({ unit: 'juz', from: 1, to: 1, custom: false }));
});
it('handles custom ayahs across surahs and the last Quran ayah', () => {
  const range = nav.range({ unit: 'ayah', from: ayahIndex({ surah: 1, ayah: 7 }) + 1, to: ayahIndex({ surah: 2, ayah: 2 }) + 1, custom: true });
  expect(nav.ayahs(range)).toEqual([{ surah: 1, ayah: 7 }, { surah: 2, ayah: 1 }, { surah: 2, ayah: 2 }]);
  expect(ayahAt(6235)).toEqual({ surah: 114, ayah: 6 });
  expect(nav.range({ unit: 'juz', from: 30, to: 30, custom: false }).to).toEqual({ surah: 114, ayah: 6 });
});
it('rejects reversed ranges, invalid ayahs and sections outside the Quran', () => {
  expect(() => nav.range({ unit: 'juz', from: 2, to: 1, custom: true })).toThrow();
  expect(() => nav.range({ unit: 'rub', from: 241, to: 241, custom: false })).toThrow();
  expect(() => ayahIndex({ surah: 114, ayah: 7 })).toThrow();
});
