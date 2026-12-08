import sections from './quran-sections.json';
import { ayahKey, type QuranText } from './quran-words';

export interface AyahRef { surah: number; ayah: number }
export interface QuranRange { from: AyahRef; to: AyahRef }
export type NavigationUnit = 'rub' | 'hizb' | 'juz' | 'surah' | 'ayah' | 'page';
export interface RangeSelection { unit: NavigationUnit; from: number; to: number; custom: boolean }
export const AYAH_COUNTS = sections.surahs;
const offsets = AYAH_COUNTS.map((_, i) => AYAH_COUNTS.slice(0, i).reduce((a, b) => a + b, 0));
export const TOTAL_AYAHS = AYAH_COUNTS.reduce((a, b) => a + b, 0);
export function ayahIndex(ref: AyahRef): number {
  if (!ref || !Number.isInteger(ref.surah) || !Number.isInteger(ref.ayah) || ref.surah < 1 || ref.surah > 114 || ref.ayah < 1 || ref.ayah > AYAH_COUNTS[ref.surah - 1]) throw new RangeError('Invalid Quran reference.');
  return offsets[ref.surah - 1] + ref.ayah - 1;
}
export function ayahAt(index: number): AyahRef {
  if (!Number.isInteger(index) || index < 0 || index >= TOTAL_AYAHS) throw new RangeError('Invalid ayah index.');
  const surah = offsets.reduce((found, offset, i) => offset <= index ? i : found, -1) + 1;
  return { surah, ayah: index - offsets[surah - 1] + 1 };
}
export function validateRange(range: QuranRange): QuranRange {
  if (!range || ayahIndex(range.from) > ayahIndex(range.to)) throw new RangeError('The end must come after the start.');
  return range;
}
export function containsAyah(range: QuranRange, ref: AyahRef) {
  const n = ayahIndex(ref);
  return n >= ayahIndex(range.from) && n <= ayahIndex(range.to);
}
export class QuranNavigation {
  readonly starts: Record<NavigationUnit, number[]>;
  readonly text: QuranText;
  constructor(text: QuranText, pages: number[]) {
    this.text = text;
    if (text.size !== TOTAL_AYAHS || pages.length !== 604) throw new Error('Quran navigation data is incomplete.');
    const rub = sections.rub.map(ayahIndex);
    this.starts = { rub, hizb: rub.filter((_, i) => i % 4 === 0), juz: rub.filter((_, i) => i % 8 === 0), surah: offsets, page: pages, ayah: Array.from({ length: TOTAL_AYAHS }, (_, i) => i) };
    for (const starts of Object.values(this.starts)) {
      if (starts[0] !== 0 || starts.some((n, i) => n < 0 || n >= TOTAL_AYAHS || (i > 0 && n <= starts[i - 1]))) throw new Error('Invalid Quran section boundaries.');
    }
  }
  count(unit: NavigationUnit) { return this.starts[unit].length; }
  range(selection: RangeSelection): QuranRange {
    const { unit, from, custom } = selection, to = custom ? selection.to : from;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > this.count(unit)) throw new RangeError('Choose a valid section range.');
    return { from: ayahAt(this.starts[unit][from - 1]), to: ayahAt((this.starts[unit][to] ?? TOTAL_AYAHS) - 1) };
  }
  at(unit: NavigationUnit, ref: AyahRef) { const index = ayahIndex(ref); return this.starts[unit].reduce((found, n, i) => n <= index ? i : found, -1) + 1; }
  label(unit: NavigationUnit, number: number) {
    const ref = ayahAt(this.starts[unit][number - 1]);
    const name = this.text.get(ayahKey(ref.surah, ref.ayah))!.surahNameEn;
    if (unit === 'surah') return `${number}. ${name}`;
    if (unit === 'ayah') return `${ref.surah}:${ref.ayah} · ${name}`;
    const title = { rub: 'Rubʿ', hizb: 'Hizb', juz: 'Juz', page: 'Page' }[unit];
    return `${title} ${number} · ${name} ${ref.surah}:${ref.ayah}`;
  }
  title(range: QuranRange) {
    const name = (r: AyahRef) => this.text.get(ayahKey(r.surah, r.ayah))!.surahNameEn;
    return range.from.surah === range.to.surah ? `${name(range.from)} ${range.from.ayah}–${range.to.ayah}` : `${name(range.from)} ${range.from.ayah} → ${name(range.to)} ${range.to.ayah}`;
  }
  ayahs(range: QuranRange) {
    validateRange(range);
    return Array.from({ length: ayahIndex(range.to) - ayahIndex(range.from) + 1 }, (_, i) => ayahAt(ayahIndex(range.from) + i));
  }
}
