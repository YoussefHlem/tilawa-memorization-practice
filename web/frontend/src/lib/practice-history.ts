import type { CheckerEvent, EngineEvent, WordRef } from '@tilawa/core';
import { containsAyah, validateRange, type QuranRange } from './practice-navigation';

export interface PracticeRecord {
  id: string;
  date: string;
  range: QuranRange;
  ended: boolean;
  seen: string[];
  hints: string[];
  decisions: Record<string, CheckerEvent>;
}
export const wordKey = (w: WordRef) => `${w.surah}:${w.ayah}:${w.word}`;
export const inPassage = (w: WordRef, range: QuranRange) => containsAyah(range, w);
const compareWord = (a: WordRef, b: WordRef) => a.surah - b.surah || a.ayah - b.ayah || a.word - b.word;
function lowerBound(words: WordRef[], value: WordRef, after = false) {
  let lo = 0, hi = words.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (compareWord(words[mid], value) < (after ? 1 : 0)) lo = mid + 1; else hi = mid; }
  return lo;
}
export function recordEvent(record: PracticeRecord, event: EngineEvent, words: WordRef[]) {
  if (event.type === 'checker' && inPassage(event.location, record.range) && event.state !== 'suspected') {
    if (record.decisions[event.id]?.state === event.state) return false;
    record.decisions[event.id] = event;
    return true;
  }
  if (event.type !== 'position') return false;
  const old = new Set(record.seen);
  const withdrawn = new Set((event.withdrawn ?? []).map(wordKey));
  record.seen = record.seen.filter(key => !withdrawn.has(key));
  const top = event.observed[0];
  if (event.state === 'locked' && top && top.confidence >= 0.6) {
    const start = lowerBound(words, top.span.start), end = lowerBound(words, top.word, true);
    if (end > start) record.seen = [...new Set([...record.seen, ...words.slice(start, end).map(wordKey)])];
  }
  return record.seen.length !== old.size || record.seen.some(key => !old.has(key));
}
export function locationStats(records: PracticeRecord[], key: string) {
  const mistakes = records.filter(r => Object.values(r.decisions).some(e => wordKey(e.location) === key && e.state === 'confirmed'));
  const corrections = records.filter(r => Object.values(r.decisions).some(e => wordKey(e.location) === key && e.state === 'resolved'));
  const lastMistake = mistakes.reduce((last, r) => r.date > last ? r.date : last, '');
  const clean = records.filter(r => r.ended && r.date > lastMistake && r.seen.includes(key) && !r.hints.includes(key)
    && !Object.values(r.decisions).some(e => wordKey(e.location) === key));
  return { mistakes, corrections, clean };
}

export function parseBackup(value: unknown): PracticeRecord[] {
  const data = value as { version?: number; sessions?: PracticeRecord[] };
  if (!data || ![1, 2].includes(data.version ?? 0) || !Array.isArray(data.sessions)) throw new Error('Choose a Tilawa practice backup.');
  const integer = (n: unknown, max: number) => Number.isInteger(n) && Number(n) > 0 && Number(n) <= max;
  const key = (s: unknown) => typeof s === 'string' && /^\d{1,3}:\d{1,3}:\d{1,3}$/.test(s);
  const records = data.sessions.map(raw => {
    const legacy = raw as PracticeRecord & { passage?: { surah: number; fromAyah: number; toAyah: number } };
    const r = { ...raw, range: raw?.range ?? (legacy?.passage ? { from: { surah: legacy.passage.surah, ayah: legacy.passage.fromAyah }, to: { surah: legacy.passage.surah, ayah: legacy.passage.toAyah } } : undefined) } as PracticeRecord;
    if (!r || typeof r.id !== 'string' || !r.id || typeof r.date !== 'string' || !Number.isFinite(Date.parse(r.date))
      || typeof r.ended !== 'boolean' || !r.range
      || !Array.isArray(r.seen) || !r.seen.every(key) || !Array.isArray(r.hints) || !r.hints.every(key)
      || !r.decisions || typeof r.decisions !== 'object' || Array.isArray(r.decisions)) throw new Error('Invalid practice backup.');
    validateRange(r.range);
    for (const k of [...r.seen, ...r.hints]) {
      const [surah, ayah, word] = k.split(':').map(Number);
      if (!integer(word, 300) || !inPassage({ surah, ayah, word }, r.range)) throw new Error('Invalid word in backup.');
    }
    for (const e of Object.values(r.decisions)) {
      if (!e || e.type !== 'checker' || typeof e.id !== 'string' || !['confirmed', 'resolved', 'uncertain'].includes(e.state)
        || !['wrong_word', 'omitted_word', 'added_word', 'skipped_passage'].includes(e.errorClass)
        || !e.location || !integer(e.location.surah, 114) || !integer(e.location.ayah, 286) || !integer(e.location.word, 300)
        || !inPassage(e.location, r.range)) throw new Error('Invalid mistake in backup.');
    }
    return { id: r.id, date: r.date, range: r.range, ended: r.ended, seen: r.seen, hints: r.hints, decisions: r.decisions };
  });
  return records;
}

export class PracticeStore {
  private database: Promise<IDBDatabase>;
  constructor() {
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open('tilawa-practice', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('sessions', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Close other practice tabs and reload.'));
    });
  }
  async all(): Promise<PracticeRecord[]> {
    const db = await this.database;
    return new Promise((resolve, reject) => {
      const request = db.transaction('sessions').objectStore('sessions').getAll();
      request.onsuccess = () => {
        try { resolve(parseBackup({ version: 2, sessions: request.result })); } catch (error) { reject(error); }
      };
      request.onerror = () => reject(request.error);
    });
  }
  async put(records: PracticeRecord[]) {
    const db = await this.database;
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('sessions', 'readwrite');
      for (const record of records) transaction.objectStore('sessions').put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}
