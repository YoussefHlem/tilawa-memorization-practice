import { ayahAt, ayahIndex, AYAH_COUNTS, QuranNavigation, type NavigationUnit, type QuranRange, type RangeSelection } from './practice-navigation';
import { ayahKey } from './quran-words';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function options(select: HTMLSelectElement, values: { value: number; label: string }[], selected: number) {
  select.replaceChildren(...values.map(item => { const option = document.createElement('option'); option.value = String(item.value); option.textContent = item.label; return option; }));
  select.value = String(selected);
}
const value = (id: string) => Number($<HTMLSelectElement>(id).value);
/** Edits a draft. The running application receives one validated range only on Apply. */
export class PracticeSelector {
  private nav: QuranNavigation;
  private draft: RangeSelection = { unit: 'surah', from: 1, to: 1, custom: false };
  private apply: (selection: RangeSelection, range: QuranRange) => void;
  constructor(nav: QuranNavigation, apply: (selection: RangeSelection, range: QuranRange) => void) {
    this.nav = nav; this.apply = apply;
    $('navigation-unit').onchange = () => {
      const anchor = nav.range(this.draft).from;
      this.draft.unit = $<HTMLSelectElement>('navigation-unit').value as NavigationUnit;
      this.draft.from = this.draft.to = nav.at(this.draft.unit, anchor);
      this.draft.custom = this.draft.unit === 'ayah'; this.render();
    };
    $('range-custom').onchange = () => { this.draft.custom = $<HTMLInputElement>('range-custom').checked; this.draft.to = this.draft.from; this.render(); };
    for (const id of ['section-from', 'section-to']) $(id).onchange = () => {
      this.draft.from = value('section-from'); this.draft.to = Math.max(this.draft.from, value('section-to')); this.render();
    };
    for (const id of ['surah', 'from', 'end-surah', 'to']) $(id).onchange = () => {
      const from = { surah: value('surah'), ayah: Math.min(value('from') || 1, AYAH_COUNTS[value('surah') - 1]) };
      const endSurah = Math.max(from.surah, value('end-surah'));
      const to = { surah: endSurah, ayah: Math.min(value('to') || 1, AYAH_COUNTS[endSurah - 1]) };
      this.draft.from = ayahIndex(from) + 1; this.draft.to = Math.max(this.draft.from, ayahIndex(to) + 1); this.render();
    };
    $('selection-form').onsubmit = event => {
      event.preventDefault();
      const range = nav.range(this.draft);
      this.apply({ ...this.draft }, range);
      $<HTMLDialogElement>('selection-panel').close();
      $('start').focus();
    };
  }
  open(selection: RangeSelection) { this.draft = { ...selection }; this.render(); $<HTMLDialogElement>('selection-panel').showModal(); }
  private render() {
    const { unit, from, custom } = this.draft;
    const end = custom ? Math.max(from, this.draft.to) : from;
    this.draft.to = end;
    $<HTMLSelectElement>('navigation-unit').value = unit;
    $<HTMLInputElement>('range-custom').checked = custom;
    $('custom-label').hidden = unit === 'ayah'; $('section-fields').hidden = unit === 'ayah'; $('ayah-fields').hidden = unit !== 'ayah';
    if (unit === 'ayah') {
      const startRef = ayahAt(from - 1), endRef = ayahAt(end - 1);
      const surahs = AYAH_COUNTS.map((_, i) => ({ value: i + 1, label: this.nav.label('surah', i + 1) }));
      options($('surah'), surahs, startRef.surah);
      options($('end-surah'), surahs.filter(s => s.value >= startRef.surah), endRef.surah);
      options($('from'), Array.from({ length: AYAH_COUNTS[startRef.surah - 1] }, (_, i) => ({ value: i + 1, label: String(i + 1) })), startRef.ayah);
      const min = startRef.surah === endRef.surah ? startRef.ayah : 1;
      options($('to'), Array.from({ length: AYAH_COUNTS[endRef.surah - 1] - min + 1 }, (_, i) => ({ value: min + i, label: String(min + i) })), endRef.ayah);
    } else {
      const values = Array.from({ length: this.nav.count(unit) }, (_, i) => ({ value: i + 1, label: this.nav.label(unit, i + 1) }));
      options($('section-from'), values, from); options($('section-to'), values.filter(v => v.value >= from), end);
      $('section-end-label').hidden = !custom;
      $('section-start-label').firstChild!.textContent = custom ? 'From ' : 'Select ';
    }
    const range = this.nav.range(this.draft);
    $('selection-preview').textContent = `${this.nav.title(range)} · ${ayahIndex(range.to) - ayahIndex(range.from) + 1} ayahs`;
    $('selection-note').textContent = range.from.surah !== range.to.surah ? 'This passage crosses surahs. Begin with a few clear words so Tilawa can find your place.' : 'The complete selected section is included, from its first ayah to its last.';
    // Use Quran data for both dropdown labels and the final preview, never independent boundary tables.
    $('selection-preview').setAttribute('aria-label', `${this.nav.text.get(ayahKey(range.from.surah, range.from.ayah))!.surahNameEn}: ${$('selection-preview').textContent}`);
  }
}
