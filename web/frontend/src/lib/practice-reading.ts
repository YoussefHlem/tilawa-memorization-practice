import type { WordRef } from '@tilawa/core';
import type { Mushaf } from '../mushaf';
import { ayahKey, displayIndex } from './quran-words';
import { ayahIndex, containsAyah, QuranNavigation, type QuranRange } from './practice-navigation';
import { wordKey, type PracticeRecord } from './practice-history';

export const displayKey = (w: WordRef) => `${w.surah}:${w.ayah}:${displayIndex(w.surah, w.ayah, w.word)}`;
export const parseWord = (key: string): WordRef => { const [surah, ayah, word] = key.split(':').map(Number); return { surah, ayah, word }; };
/** Only mounts the visible page's text. Whole-Quran ranges never create a whole-Quran DOM. */
export class PracticeReading {
  words: WordRef[] = [];
  private nav: QuranNavigation;
  private container: HTMLElement;
  private range: QuranRange;
  private page = 0;
  private spans = new Map<string, HTMLSpanElement>();
  private visible = new Set<string>();
  private previewWords = new Set<string>();
  private practising = false;
  private marks = new Set<string>();
  private hints = new Set<string>();
  private counts = new Map<string, number>();
  private book: Mushaf | null = null;
  onRepeat: (key: string) => void;
  constructor(nav: QuranNavigation, container: HTMLElement, onRepeat: (key: string) => void) {
    this.nav = nav; this.container = container; this.onRepeat = onRepeat;
    for (const verse of nav.text.values()) verse.words.forEach((_, index) => this.previewWords.add(`${verse.surah}:${verse.ayah}:${index}`));
    this.range = { from: { surah: 1, ayah: 1 }, to: { surah: 1, ayah: 7 } };
  }
  attach(book: Mushaf) { this.book = book; this.paint(); }
  text(w: WordRef) { return this.nav.text.get(ayahKey(w.surah, w.ayah))?.words[displayIndex(w.surah, w.ayah, w.word)] ?? ''; }
  reset(range: QuranRange, history: PracticeRecord[], moveBook = true) {
    this.practising = false;
    this.range = structuredClone(range); this.words = []; this.visible.clear(); this.marks.clear(); this.hints.clear(); this.counts.clear();
    for (const r of history) {
      const keys = new Set(Object.values(r.decisions).filter(e => e.state === 'confirmed').map(e => displayKey(e.location)));
      for (const key of keys) this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    }
    for (const ref of this.nav.ayahs(range)) {
      const count = this.nav.text.get(ayahKey(ref.surah, ref.ayah))!.words.length + (['2:181', '8:6', '13:37'].includes(ayahKey(ref.surah, ref.ayah)) ? 1 : 0);
      for (let word = 1; word <= count; word++) this.words.push({ ...ref, word });
    }
    this.page = 0;
    this.showPage(this.nav.at('page', range.from));
    this.book?.survey(); this.paint();
    if (moveBook && this.book) void this.book.lock(this.book.index(range.from.surah, range.from.ayah));
  }
  begin() { this.practising = true; this.paint(); }
  preview() { this.practising = false; this.paint(); }
  showPage(page: number) {
    if (page === this.page) return;
    this.page = page; this.spans.clear(); this.container.replaceChildren();
    const pageRange = this.nav.range({ unit: 'page', from: page, to: page, custom: false });
    for (const ref of this.nav.ayahs(pageRange).filter(r => containsAyah(this.range, r))) {
      const row = document.createElement('p'); row.className = 'verse';
      const verse = this.nav.text.get(ayahKey(ref.surah, ref.ayah))!;
      verse.words.forEach((_, index) => {
        const span = document.createElement('span'); span.className = 'word hidden-word';
        this.spans.set(`${ref.surah}:${ref.ayah}:${index}`, span); row.append(span, ' ');
      });
      const marker = document.createElement('span'); marker.className = 'ayah-number'; marker.textContent = `﴿${ref.surah}:${ref.ayah}﴾`; row.append(marker); this.container.append(row);
    }
    if (!this.spans.size) this.container.textContent = 'This page is outside your selected passage.';
    this.paint();
  }
  update(record: PracticeRecord) {
    this.hints = new Set(record.hints.map(key => displayKey(parseWord(key))));
    this.visible = new Set([...record.seen, ...record.hints].map(key => displayKey(parseWord(key))));
    this.marks = new Set(Object.values(record.decisions).filter(e => e.state === 'confirmed').map(e => displayKey(e.location)));
    for (const key of this.marks) this.visible.add(key);
    this.paint();
  }
  follow(w: WordRef) {
    if (!containsAyah(this.range, w)) return;
    this.showPage(this.nav.at('page', w));
    this.book?.follow(w.surah, w.ayah, displayIndex(w.surah, w.ayah, w.word));
  }
  hint(): WordRef | undefined { return this.words.find(w => !this.visible.has(displayKey(w))); }
  inspect(key: string) { this.onRepeat(key); }
  private paint() {
    const visible = this.practising ? this.visible : this.previewWords;
    const repeated = new Set([...this.counts.keys()].filter(key => visible.has(key)));
    this.book?.reveal(visible, this.marks, repeated);
    for (const [key, span] of this.spans) {
      const [surah, ayah, index] = key.split(':').map(Number);
      const shown = visible.has(key), count = this.counts.get(key) ?? 0;
      span.className = `word${shown ? '' : ' hidden-word'}${this.hints.has(key) ? ' hinted' : ''}${this.marks.has(key) ? ' mistake' : ''}${shown && count ? ' repeated' : ''}`;
      span.textContent = shown ? this.nav.text.get(ayahKey(surah, ayah))!.words[index] : '\u00a0';
      span.title = shown && count ? `Flagged in ${count} earlier sessions. Open history.` : '';
      span.tabIndex = shown && count ? 0 : -1;
      if (shown && count) span.setAttribute('role', 'button'); else span.removeAttribute('role');
      span.onclick = shown && count ? () => this.inspect(key) : null;
      span.onkeydown = shown && count ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.inspect(key); } } : null;
      if (shown) span.removeAttribute('aria-label'); else span.setAttribute('aria-label', 'Hidden word');
    }
  }
  summary(record: PracticeRecord) {
    return { ayahs: new Set(record.seen.map(key => { const ref = parseWord(key); return ayahIndex(ref); })).size,
      mistakes: Object.values(record.decisions).filter(e => e.state === 'confirmed').length,
      corrections: Object.values(record.decisions).filter(e => e.state === 'resolved').length, hints: new Set(record.hints.map(wordKeyFromString)).size };
  }
}
const wordKeyFromString = (key: string) => wordKey(parseWord(key));
