import type { CheckerEvent, EngineEvent, MemorizationPassage, WordRef } from '@tilawa/core';

export interface PracticeRecord {
  id: string;
  date: string;
  passage: MemorizationPassage;
  ended: boolean;
  seen: string[];
  hints: string[];
  decisions: Record<string, CheckerEvent>;
}
export const wordKey = (w: WordRef) => `${w.surah}:${w.ayah}:${w.word}`;
export function inPassage(w: WordRef, p: MemorizationPassage) {
  return w.surah === p.surah && w.ayah >= p.fromAyah && w.ayah <= p.toAyah;
}
export function recordEvent(record: PracticeRecord, event: EngineEvent, words: WordRef[]) {
  if (event.type === 'checker' && inPassage(event.location, record.passage) && event.state !== 'suspected') {
    record.decisions[event.id] = event;
  }
  if (event.type !== 'position') return;
  const withdrawn = new Set((event.withdrawn ?? []).map(wordKey));
  record.seen = record.seen.filter(key => !withdrawn.has(key));
  const top = event.observed[0];
  if (event.state !== 'locked' || !top || top.confidence < 0.6) return;
  const start = words.findIndex(w => wordKey(w) === wordKey(top.span.start));
  const end = words.findIndex(w => wordKey(w) === wordKey(top.word));
  if (start < 0 || end < start) return;
  record.seen = [...new Set([...record.seen, ...words.slice(start, end + 1).map(wordKey)])];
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
  if (!data || data.version !== 1 || !Array.isArray(data.sessions)) throw new Error('Choose a Tilawa practice backup.');
  const integer = (n: unknown, max: number) => Number.isInteger(n) && Number(n) > 0 && Number(n) <= max;
  const key = (s: unknown) => typeof s === 'string' && /^\d{1,3}:\d{1,3}:\d{1,3}$/.test(s);
  for (const r of data.sessions) {
    if (!r || typeof r.id !== 'string' || !r.id || typeof r.date !== 'string' || !Number.isFinite(Date.parse(r.date))
      || typeof r.ended !== 'boolean' || !r.passage || !integer(r.passage.surah, 114)
      || !integer(r.passage.fromAyah, 286) || !integer(r.passage.toAyah, 286) || r.passage.fromAyah > r.passage.toAyah
      || !Array.isArray(r.seen) || !r.seen.every(key) || !Array.isArray(r.hints) || !r.hints.every(key)
      || !r.decisions || typeof r.decisions !== 'object' || Array.isArray(r.decisions)) throw new Error('Invalid practice backup.');
    for (const e of Object.values(r.decisions)) {
      if (!e || e.type !== 'checker' || typeof e.id !== 'string' || !['confirmed', 'resolved', 'uncertain'].includes(e.state)
        || !['wrong_word', 'omitted_word', 'added_word', 'skipped_passage'].includes(e.errorClass)
        || !e.location || !integer(e.location.surah, 114) || !integer(e.location.ayah, 286) || !integer(e.location.word, 300)
        || !inPassage(e.location, r.passage)) throw new Error('Invalid mistake in backup.');
    }
  }
  return data.sessions;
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
      request.onsuccess = () => resolve(request.result);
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
