import './practice.css';
import { createMushaf, type Mushaf } from './mushaf';
import type { EngineEvent } from '@tilawa/core';
import { ayahKey, indexQuran } from './lib/quran-words';
import { inPassage, locationStats, parseBackup, PracticeStore, recordEvent, wordKey, type PracticeRecord } from './lib/practice-history';
import { ayahIndex, AYAH_COUNTS, QuranNavigation, type QuranRange, type RangeSelection } from './lib/practice-navigation';
import { displayKey, parseWord, PracticeReading } from './lib/practice-reading';
import { PracticeSelector } from './lib/practice-selector';
import { PracticeRecorder } from './lib/practice-recorder';
import { VoiceMonitor } from './lib/voice-meter';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const labels: Record<string, string> = { wrong_word: 'Wrong word', omitted_word: 'Missing word', added_word: 'Extra word', skipped_passage: 'Skipped passage' };
let nav: QuranNavigation, reading: PracticeReading, selector: PracticeSelector;
let selection: RangeSelection = { unit: 'surah', from: 1, to: 1, custom: false };
let records: PracticeRecord[] = [];
let store: PracticeStore | null = null;
let current: PracticeRecord | null = null, lastRecord: PracticeRecord | null = null;
let book: Mushaf | null = null;
let booting = true, finishing = false, pauseBusy = false, controlsCollapsed = false;
let saveQueue = Promise.resolve();
let saveFailed = false;
let lastWord = '', feedbackId = '', activeRepeat = '', zoom = 1;
const voice = new VoiceMonitor();
const recorder = new PracticeRecorder({
  phase(phase) {
    if (phase === 'listening') voice.start(Date.now()); else voice.stop();
    if (phase === 'paused') status('Paused. Resume when you are ready.');
    if (phase === 'listening') status('Listening. Begin your selected passage from memory.');
    if (phase === 'ending') status('Finishing your session…');
    $('listening-state').textContent = { ready: 'Ready', loading: 'Loading', listening: 'Listening', paused: 'Paused', ending: 'Saving' }[phase];
    $<HTMLMeterElement>('mic-level').value = 0;
    book?.reading(phase === 'listening'); renderControls();
  },
  started(session) {
    current = { id: session.id, date: new Date().toISOString(), range: structuredClone(nav.range(selection)), ended: false, seen: [], hints: [], decisions: {} };
    records.push(current);
  },
  event: handle, progress: status,
  level(db) { const sample = voice.sample(db, Date.now()); $<HTMLMeterElement>('mic-level').value = sample.level; if (sample.state === 'silent') $('listening-state').textContent = 'No sound detected'; },
  error: error => { void finish(error); },
});
function status(text: string) { $('status').textContent = text; }
const locked = () => booting || recorder.active || finishing || pauseBusy;
function storageError() { saveFailed = true; $('storage').textContent = 'History could not be saved. Export a backup now to keep your progress.'; }
function save(record = current) {
  if (!record) return;
  const snapshot = structuredClone(record);
  saveQueue = saveQueue.then(async () => { if (!store) throw new Error('Storage unavailable'); await store.put([snapshot]); saveFailed = false; }).catch(storageError);
}
function renderControls() {
  const phase = recorder.phase, active = ['listening', 'paused'].includes(phase);
  document.body.dataset.recording = String(recorder.active); document.body.dataset.phase = phase;
  for (const id of ['choose-passage', 'start', 'import', 'apply-passage', 'retry-passage']) $<HTMLButtonElement>(id).disabled = locked();
  $('start').hidden = recorder.active;
  $('pause').hidden = $('stop').hidden = $('hint').hidden = !recorder.active;
  $<HTMLButtonElement>('pause').disabled = $<HTMLButtonElement>('stop').disabled = !active || pauseBusy || finishing;
  $<HTMLButtonElement>('hint').disabled = !active || finishing;
  $('pause').textContent = phase === 'paused' ? 'Resume' : 'Pause';
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-revise], #repeat-practise')) button.disabled = locked();
  $('toolbar-options').hidden = controlsCollapsed;
  $('toggle-controls').textContent = controlsCollapsed ? 'Show controls' : 'Hide controls';
  $('toggle-controls').setAttribute('aria-expanded', String(!controlsCollapsed)); document.body.dataset.collapsed = String(controlsCollapsed);
}
function choose(next: RangeSelection, moveBook = true) {
  if (recorder.active || finishing) return;
  const range = nav.range(next); selection = { ...next }; current = null; lastWord = ''; feedbackId = '';
  reading.reset(range, records, moveBook); $('passage-title').textContent = nav.title(range);
  $('feedback').replaceChildren(); $('repeat-strip').replaceChildren();
  $<HTMLSelectElement>('page-number').value = String(nav.at('page', range.from));
  status('Words are hidden. Press Start reciting when you are ready.');
}
function chooseRange(range: QuranRange) { choose({ unit: 'ayah', from: ayahIndex(range.from) + 1, to: ayahIndex(range.to) + 1, custom: true }); }
function revise(surah: number, ayah: number) {
  if (locked()) return;
  chooseRange({ from: { surah, ayah: Math.max(1, ayah - 1) }, to: { surah, ayah: Math.min(AYAH_COUNTS[surah - 1], ayah + 1) } });
  for (const panel of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) panel.close();
  $('start').focus(); status('Revision passage selected, with surrounding context. Press Start reciting.');
}
function renderFeedback() {
  if (!current) return;
  const confirmed = Object.values(current.decisions).filter(e => e.state === 'confirmed');
  const last = confirmed.at(-1), signature = `${last?.id ?? ''}:${confirmed.length}`;
  if (signature === feedbackId) return;
  feedbackId = signature; $('feedback').replaceChildren(); if (!last) return;
  const note = document.createElement('div'); note.className = 'feedback-note';
  note.textContent = `${labels[last.errorClass] ?? 'Mistake'} · ${last.location.surah}:${last.location.ayah} · ${reading.text(last.location)}`;
  const review = document.createElement('button'); review.type = 'button'; review.textContent = `Review ${confirmed.length}`; review.onclick = openHistory; note.append(review); $('feedback').append(note);
}
function renderRepeat(key: string) {
  $('repeat-strip').replaceChildren(); if (!current || !current.seen.includes(key)) return;
  const count = locationStats(records.filter(r => r.id !== current!.id), key).mistakes.length; if (!count) return;
  const button = document.createElement('button'); button.type = 'button'; button.textContent = `↻ ${reading.text(parseWord(key))} · ${count} earlier sessions`;
  button.onclick = () => showRepeat(displayKey(parseWord(key))); $('repeat-strip').append(button);
}
function handle(event: EngineEvent) {
  if (!current) return;
  const changed = recordEvent(current, event, reading.words);
  if (event.type === 'position' && recorder.phase !== 'paused') {
    const top = event.observed[0];
    if (event.state === 'locked' && top && top.confidence >= 0.6 && inPassage(top.word, current.range)) {
      $('listening-state').textContent = 'Listening'; status(`Following ${top.word.surah}:${top.word.ayah}. Keep reciting.`);
      const key = wordKey(top.word);
      if (key !== lastWord) { lastWord = key; reading.follow(top.word); renderRepeat(key); $<HTMLSelectElement>('page-number').value = String(nav.at('page', top.word)); }
    } else { $('listening-state').textContent = 'Finding your place'; status(top && !inPassage(top.word, current.range) ? 'You are outside the selected passage. Return to your chosen range.' : 'Recite a few clear words so Tilawa can find your place.'); }
  } else if (event.type === 'checker' && event.state === 'uncertain') status('That phrase was unclear. No mistake was counted.');
  if (changed) { reading.update(current); renderFeedback(); save(); }
}
async function start() {
  if (locked()) return;
  lastWord = ''; feedbackId = ''; current = null; reading.reset(nav.range(selection), records); $('feedback').replaceChildren(); $('repeat-strip').replaceChildren();
  try { await recorder.start(nav.range(selection)); save(); }
  catch (error) {
    const failed = current as PracticeRecord | null;
    if (failed && !failed.seen.length && !Object.keys(failed.decisions).length) records = records.filter(r => r.id !== failed.id);
    status(`Could not start: ${error instanceof Error ? error.message : String(error)}. Check microphone permission and try again.`);
  }
  renderControls();
}
async function finish(captureError?: unknown) {
  if (finishing || pauseBusy || !['listening', 'paused'].includes(recorder.phase)) return;
  finishing = true; renderControls(); const record = current; let complete = false;
  try { complete = await recorder.stop(); } catch (error) { captureError = error; }
  if (record) {
    record.ended = complete && !captureError; lastRecord = record; save(record); await saveQueue;
    status(saveFailed ? 'Session finished, but browser storage failed. Open My mistakes and export a backup.' : record.ended ? 'Session finished. Your progress is saved on this device.' : 'Session interrupted. Detected mistakes were kept.'); showSummary(record);
  }
  finishing = false; renderControls();
}
function showSummary(record: PracticeRecord) {
  const result = reading.summary(record), total = ayahIndex(record.range.to) - ayahIndex(record.range.from) + 1;
  $('summary-passage').textContent = nav.title(record.range); $('summary-stats').replaceChildren();
  for (const [value, label] of [[`${result.ayahs}/${total}`, 'Ayahs tracked'], [result.mistakes, 'Mistakes'], [result.corrections, 'Self-corrections'], [result.hints, 'Hints used']]) {
    const card = document.createElement('div'), number = document.createElement('strong'), text = document.createElement('span'); number.textContent = String(value); text.textContent = String(label); card.append(number, text); $('summary-stats').append(card);
  }
  $('summary-note').textContent = result.ayahs ? 'Tracked ayahs contain recognized words; this does not guarantee every word was correct. Revisit mistakes or retry the passage.' : 'No words were tracked. Move closer to the microphone and try again.';
  for (const panel of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) panel.close();
  $<HTMLDialogElement>('summary-panel').showModal();
}
function renderHistory() {
  const keys = new Set(records.flatMap(r => Object.values(r.decisions).filter(e => e.state === 'confirmed' || e.state === 'resolved').map(e => wordKey(e.location))));
  const rows = [...keys].map(key => ({ key, ...locationStats(records, key) })).sort((a, b) => b.mistakes.length - a.mistakes.length || (b.mistakes.at(-1)?.date ?? '').localeCompare(a.mistakes.at(-1)?.date ?? ''));
  $('mistakes').replaceChildren(); if (!rows.length) { $('mistakes').textContent = 'No saved mistakes yet. Choose a passage and begin your first session.'; return; }
  for (const item of rows) {
    const w = parseWord(item.key), row = document.createElement('article'); row.className = 'mistake-row';
    const info = document.createElement('div'), title = document.createElement('strong'); title.lang = 'ar'; title.dir = 'rtl'; title.textContent = reading.text(w);
    const place = document.createElement('span'); place.textContent = `${nav.text.get(ayahKey(w.surah, w.ayah))?.surahNameEn} · ${w.surah}:${w.ayah}`;
    const counts = document.createElement('p'); counts.textContent = `${item.mistakes.length} sessions with a mistake · ${item.corrections.length} with self-correction · ${item.clean.length} later attempts without a warning`;
    const last = item.mistakes.map(r => r.date).sort().at(-1), dates = document.createElement('p'); dates.textContent = last ? `Last mistake: ${new Date(last).toLocaleDateString()}` : 'Self-correction recorded'; info.append(title, place, counts, dates);
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Practise ayah'; button.dataset.revise = item.key; button.disabled = locked(); button.onclick = () => revise(w.surah, w.ayah); row.append(info, button); $('mistakes').append(row);
  }
}
function openHistory() { renderHistory(); $<HTMLDialogElement>('history-panel').showModal(); }
function showRepeat(key: string) {
  activeRepeat = key; $('repeat-detail').replaceChildren(); const [surah, ayah, index] = key.split(':').map(Number);
  const word = document.createElement('p'); word.lang = 'ar'; word.dir = 'rtl'; word.className = 'repeat-word'; word.textContent = nav.text.get(ayahKey(surah, ayah))?.words[index] ?? ''; $('repeat-detail').append(word);
  for (const record of [...records].sort((a, b) => b.date.localeCompare(a.date))) {
    const decisions = Object.values(record.decisions).filter(e => displayKey(e.location) === key && e.state === 'confirmed'); if (!decisions.length) continue;
    const p = document.createElement('p'); p.textContent = `${new Date(record.date).toLocaleString()} · ${[...new Set(decisions.map(e => labels[e.errorClass]))].join(', ')}`; $('repeat-detail').append(p);
  }
  $<HTMLButtonElement>('repeat-practise').disabled = locked(); if (!$<HTMLDialogElement>('repeat-panel').open) $<HTMLDialogElement>('repeat-panel').showModal();
}
function view() { book?.setView($<HTMLSelectElement>('book-view').value as 'auto' | 'single' | 'spread', zoom); $('zoom-value').textContent = `${Math.round(zoom * 100)}%`; }
function browse(page: number) {
  $<HTMLSelectElement>('page-number').value = String(page); reading.showPage(page);
  if (locked()) return;
  choose({ unit: 'page', from: page, to: page, custom: false }, false);
  status(`Page ${page} selected. The full page is now your practice range.`);
}
function goToPage(page: number) {
  if (booting) return;
  const target = Math.max(1, Math.min(nav.count('page'), page));
  if (book) void book.goToPage(target); else browse(target);
}
$('start').onclick = () => void start(); $('stop').onclick = () => void finish();
$('pause').onclick = async () => { if (pauseBusy) return; pauseBusy = true; renderControls(); try { await recorder.togglePause(); } catch { status('Could not change microphone state. Try again.'); } finally { pauseBusy = false; renderControls(); } };
$('choose-passage').onclick = () => { if (!locked()) selector.open(selection); };
$('toggle-controls').onclick = () => { controlsCollapsed = !controlsCollapsed; renderControls(); };
$('focus-mode').onclick = () => { const focused = document.body.classList.toggle('focus-mode'); $('focus-mode').textContent = focused ? 'Exit focus' : 'Focus mode'; $('focus-mode').setAttribute('aria-pressed', String(focused)); };
$('book-view').onchange = view;
$('zoom-in').onclick = () => { zoom = Math.min(1.6, Math.round((zoom + 0.1) * 10) / 10); view(); };
$('zoom-out').onclick = () => { zoom = Math.max(0.8, Math.round((zoom - 0.1) * 10) / 10); view(); };
$('previous-page').onclick = () => goToPage(Number($<HTMLSelectElement>('page-number').value) - 1);
$('next-page').onclick = () => goToPage(Number($<HTMLSelectElement>('page-number').value) + 1);
$('page-number').onchange = () => goToPage(Number($<HTMLSelectElement>('page-number').value));
$('hint').onclick = () => {
  if (!current || !['listening', 'paused'].includes(recorder.phase)) return;
  const next = reading.hint(); if (!next) { status('All words in this passage have been revealed.'); return; }
  current.hints.push(wordKey(next)); reading.update(current); reading.follow(next); save(); status(`Hint revealed in ${next.surah}:${next.ayah}. Hints are tracked separately from mistakes.`);
};
$('retry-passage').onclick = () => { if (locked() || !lastRecord) return; $<HTMLDialogElement>('summary-panel').close(); chooseRange(lastRecord.range); void start(); };
$('review-mistakes').onclick = () => { $<HTMLDialogElement>('summary-panel').close(); openHistory(); };
$('repeat-practise').onclick = () => { const [surah, ayah] = activeRepeat.split(':').map(Number); revise(surah, ayah); };
$('open-history').onclick = openHistory;
$('open-text').onclick = () => { $('text-view').setAttribute('open', ''); const panel = $<HTMLDialogElement>('text-panel'); if (panel.open) panel.focus(); else panel.showModal(); };
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) button.onclick = () => $<HTMLDialogElement>(button.dataset.close!).close();
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { status('Fullscreen is unavailable. The mushaf still fills this browser window.'); } };
document.addEventListener('fullscreenchange', () => { $('fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Expand'; $('fullscreen').setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'); });
$('export').onclick = () => { const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 2, sessions: records }, null, 2)], { type: 'application/json' })); const link = document.createElement('a'); link.href = url; link.download = `tilawa-practice-${new Date().toISOString().slice(0, 10)}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
$('import-backup').onclick = () => $<HTMLInputElement>('import').click();
$('import').onchange = async () => {
  const input = $<HTMLInputElement>('import'), file = input.files?.[0]; if (!file || locked()) return;
  try {
    if (file.size > 20_000_000) throw new Error('Backup is too large (maximum 20 MB).');
    const incoming = parseBackup(JSON.parse(await file.text())), known = new Set(records.map(r => r.id));
    const added = incoming.filter(r => { if (known.has(r.id)) return false; known.add(r.id); return true; });
    if (!store) throw new Error('Browser storage is unavailable.');
    await store.put(added); records.push(...added); renderHistory(); reading.reset(nav.range(selection), records); $('storage').textContent = `Imported ${added.length} sessions. Existing sessions were preserved.`;
  } catch (error) { $('storage').textContent = error instanceof Error ? error.message : String(error); }
  input.value = '';
};
window.addEventListener('pagehide', () => { save(); void recorder.stop(); });
window.addEventListener('beforeunload', e => { if (recorder.active) { e.preventDefault(); e.returnValue = ''; } });
async function init() {
  try { store = new PracticeStore(); records = await store.all(); } catch { storageError(); }
  try {
    const [text, pages] = await Promise.all(['/quran.json', '/mushaf.json'].map(async url => { const response = await fetch(url); if (!response.ok) throw new Error('Quran data unavailable.'); return response.json(); }));
    nav = new QuranNavigation(indexQuran(text), pages.pages); reading = new PracticeReading(nav, $('verses'), showRepeat); selector = new PracticeSelector(nav, next => choose(next));
    $('page-number').replaceChildren(...Array.from({ length: 604 }, (_, i) => { const option = document.createElement('option'); option.value = String(i + 1); option.textContent = String(i + 1); return option; }));
    choose(selection);
    try {
      book = await createMushaf($('mushaf-stage'), { hiddenWords: true }); book.setText(nav.text); reading.attach(book); book.onWord = showRepeat;
      book.onBrowse = browse;
      $('mushaf-stage').dataset.ready = 'true'; choose(selection);
    } catch { $('mushaf-stage').hidden = true; document.body.classList.add('text-fallback'); $('text-view').setAttribute('open', ''); $<HTMLDialogElement>('text-panel').show(); $('book-help').textContent = '3D view unavailable. Your practice continues in text view.'; }
    booting = false; renderControls();
  } catch { status('Could not load Quran data. Reload this page to try again.'); }
}
void init();
