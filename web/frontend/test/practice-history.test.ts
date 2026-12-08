import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { CheckerEvent, PositionEvent } from '@tilawa/core';
import { locationStats, parseBackup, PracticeStore, recordEvent, type PracticeRecord } from '../src/lib/practice-history';

const words = [1, 2, 3, 4].map(word => ({ surah: 1, ayah: 1, word }));
const make = (id = 'one', date = '2026-12-08T10:00:00Z'): PracticeRecord => ({ id, date, range: { from: { surah: 1, ayah: 1 }, to: { surah: 1, ayah: 7 } }, ended: false, seen: [], hints: [], decisions: {} });
const mistake = (state: CheckerEvent['state']): CheckerEvent => ({ type: 'checker', v: 1, id: 'error', timeMs: 10, state, errorClass: 'wrong_word', location: words[1], confidence: 0.9 });
const position = (state: PositionEvent['state'] = 'locked'): PositionEvent => ({ type: 'position', v: 1, timeMs: 10, referenceVersion: 'v3', state, expected: words[3], observed: [{ word: words[2], span: { start: words[1], end: words[2] }, confidence: 0.9, cost: 0, per: 0 }] });
describe('practice history', () => {
  it('reveals only locked evidence, not future or skipped words, and retracts withdrawn words', () => {
    const r = make(); recordEvent(r, position('ambiguous'), words); expect(r.seen).toEqual([]);
    recordEvent(r, position(), words); expect(r.seen).toEqual(['1:1:2', '1:1:3']);
    recordEvent(r, { ...position('lost'), withdrawn: [words[1]] }, words); expect(r.seen).toEqual(['1:1:3']);
  });
  it('deduplicates decisions and counts repeated sessions rather than alerts', () => {
    const a = make(), b = make('two');
    recordEvent(a, mistake('suspected'), words); expect(Object.keys(a.decisions)).toHaveLength(0);
    recordEvent(a, mistake('confirmed'), words); recordEvent(a, mistake('confirmed'), words);
    recordEvent(b, mistake('confirmed'), words);
    expect(locationStats([a, b], '1:1:2').mistakes).toHaveLength(2);
    recordEvent(a, mistake('resolved'), words);
    expect(locationStats([a, b], '1:1:2').mistakes).toHaveLength(1);
    expect(locationStats([a, b], '1:1:2').corrections).toHaveLength(1);
  });
  it('excludes uncertain, hinted, incomplete and earlier attempts from later clean attempts', () => {
    const bad = make(); recordEvent(bad, mistake('confirmed'), words);
    const clean = make('clean', '2026-12-09T10:00:00Z'); clean.ended = true; clean.seen = ['1:1:2'];
    const hinted = { ...clean, id: 'hinted', hints: ['1:1:2'] };
    const uncertain = { ...clean, id: 'uncertain', decisions: { error: mistake('uncertain') } };
    expect(locationStats([bad, clean, hinted, uncertain, { ...clean, id: 'partial', ended: false }], '1:1:2').clean).toHaveLength(1);
  });
  it('persists across store instances and replaces same session without duplication', async () => {
    const store = new PracticeStore(), r = make();
    await store.put([r]); recordEvent(r, mistake('confirmed'), words); await store.put([r]);
    const loaded = await new PracticeStore().all(); expect(loaded).toHaveLength(1); expect(loaded[0].decisions.error.state).toBe('confirmed');
    expect(parseBackup({ version: 1, sessions: loaded })).toEqual(loaded);
  });
  it('rejects malformed backups and out-of-passage events', () => {
    expect(() => parseBackup({ version: 1, sessions: [{}] })).toThrow();
    const r = make(); recordEvent(r, { ...mistake('confirmed'), location: { surah: 2, ayah: 1, word: 1 } }, words);
    expect(r.decisions).toEqual({});
  });
  it('migrates legacy backups without losing session identity or decisions', () => {
    const old = { ...make(), range: undefined, passage: { surah: 1, fromAyah: 1, toAyah: 7 }, decisions: { error: mistake('confirmed') } };
    const [record] = parseBackup({ version: 1, sessions: [old] });
    expect(record.id).toBe(old.id); expect(record.range).toEqual(make().range);
    expect(record.decisions).toEqual(old.decisions);
    expect(() => parseBackup({ version: 2, sessions: [{ ...record, range: { from: { surah: 114, ayah: 7 }, to: { surah: 114, ayah: 7 } } }] })).toThrow();
  });
  it('tracks evidence crossing surah boundaries and clips it to the selected range', () => {
    const record = make(); record.range = { from: { surah: 1, ayah: 7 }, to: { surah: 2, ayah: 2 } };
    const selected = [{ surah: 1, ayah: 7, word: 1 }, { surah: 2, ayah: 1, word: 1 }, { surah: 2, ayah: 2, word: 1 }];
    const event = position(); event.observed[0] = { ...event.observed[0], word: selected[1], span: { start: { surah: 1, ayah: 6, word: 1 }, end: selected[1] } };
    expect(recordEvent(record, event, selected)).toBe(true);
    expect(record.seen).toEqual(['1:7:1', '2:1:1']);
    expect(recordEvent(record, event, selected)).toBe(false);
    recordEvent(record, { ...mistake('confirmed'), location: selected[1] }, selected);
    expect(record.decisions.error.location.surah).toBe(2);
    expect(parseBackup({ version: 2, sessions: [record] })[0]).toEqual(record);
  });
});
