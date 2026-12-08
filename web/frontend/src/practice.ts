import './practice.css';
import { createMushaf, type Mushaf } from './mushaf';
import type { EngineEvent, MemorizationPassage, TilawaSession, WordRef } from '@tilawa/core';
import type { Microphone, Tilawa } from '@tilawa/core/web';
import { prepareMic } from './lib/mic';
import { ayahKey, displayIndex, indexQuran, surahList, type QuranText } from './lib/quran-words';
import { inPassage, locationStats, parseBackup, PracticeStore, recordEvent, wordKey, type PracticeRecord } from './lib/practice-history';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const labels: Record<string, string> = { wrong_word: 'Wrong word', omitted_word: 'Missing word', added_word: 'Extra word', skipped_passage: 'Skipped passage' };
let quran: QuranText;
let records: PracticeRecord[] = [];
let store: PracticeStore | null = null;
let engine: Tilawa | null = null;
let session: TilawaSession | null = null;
let mic: Microphone | null = null;
let current: PracticeRecord | null = null;
let words: WordRef[] = [];
let busy = false;
let saveQueue = Promise.resolve();
const spans = new Map<string, HTMLSpanElement>();
let lastLocation = '';
let mushaf: Mushaf | null = null;
const displayKey = (w: WordRef) => `${w.surah}:${w.ayah}:${displayIndex(w.surah, w.ayah, w.word)}`;

function storageError() { $('storage').textContent = 'History could not be saved in this browser. Export a backup now to keep your progress.'; }
function save() {
  if (!current) return;
  const snapshot = structuredClone(current);
  saveQueue = saveQueue.then(() => store ? store.put([snapshot]) : Promise.reject()).catch(storageError);
}
function controls(active: boolean) {
  document.body.dataset.recording = String(!!session);
  for (const id of ['surah', 'from', 'to', 'start', 'import']) ($<HTMLInputElement>(id)).disabled = active;
  $<HTMLButtonElement>('hint').disabled = !session;
  $<HTMLButtonElement>('stop').disabled = !session || busy;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-revise]')) button.disabled = active;
}
function passage(): MemorizationPassage {
  return { surah: Number($<HTMLSelectElement>('surah').value), fromAyah: Number($<HTMLSelectElement>('from').value), toAyah: Number($<HTMLSelectElement>('to').value) };
}
function setRange(surah: number, from: number, to: number, moveBook = true) {
  const max = surahList(quran).find(v => v.surah === surah)!.ayahs;
  from = Math.max(1, Math.min(max, from || 1));
  to = Math.max(from, Math.min(max, to || from));
  $<HTMLSelectElement>('surah').value = String(surah);
  for (const [id, start, value] of [['from', 1, from], ['to', from, to]] as const) {
    const select = $<HTMLSelectElement>(id);
    select.replaceChildren(...Array.from({ length: max - start + 1 }, (_, i) => {
      const option = document.createElement('option'); option.value = String(start + i); option.textContent = String(start + i); return option;
    }));
    select.value = String(value);
  }
  preview(moveBook);
}
function syncRange() {
  const p = passage();
  setRange(p.surah, p.fromAyah, p.toAyah);
}
function preview(moveBook = true) {
  const p = passage();
  words = [];
  spans.clear();
  $('verses').replaceChildren();
  $('feedback').replaceChildren();
  mushaf?.reveal(new Set(), new Set(), new Set());
  mushaf?.survey();
  if (mushaf && moveBook) void mushaf.lock(mushaf.index(p.surah, p.fromAyah));
  $('passage-title').textContent = `${quran.get(ayahKey(p.surah, p.fromAyah))?.surahNameEn} · ${p.fromAyah}–${p.toAyah}`;
  for (let ayah = p.fromAyah; ayah <= p.toAyah; ayah++) {
    const verse = quran.get(ayahKey(p.surah, ayah));
    if (!verse) continue;
    const row = document.createElement('p'); row.className = 'verse';
    // Three Uthmani display words correspond to two engine words.
    const extra = ['2:181', '8:6', '13:37'].includes(ayahKey(p.surah, ayah)) ? 1 : 0;
    const displaySpans = verse.words.map(() => {
      const span = document.createElement('span'); span.className = 'word hidden-word';
      span.textContent = '\u00a0'; span.setAttribute('aria-label', 'Hidden word'); row.append(span, ' '); return span;
    });
    for (let word = 1; word <= verse.words.length + extra; word++) {
      const ref = { surah: p.surah, ayah, word }; words.push(ref);
      spans.set(wordKey(ref), displaySpans[displayIndex(p.surah, ayah, word)]);
    }
    const number = document.createElement('span'); number.className = 'ayah-number'; number.textContent = `﴿${ayah}﴾`; row.append(number);
    $('verses').append(row);
  }
}
function wordText(w: WordRef) { return quran.get(ayahKey(w.surah, w.ayah))?.words[displayIndex(w.surah, w.ayah, w.word)] ?? ''; }
function renderReading() {
  if (!current) return;
  const visible = new Set([...current.seen, ...current.hints]);
  const confirmed = Object.values(current.decisions).filter(e => e.state === 'confirmed');
  for (const e of confirmed) visible.add(wordKey(e.location));
  const shown = words.filter(w => visible.has(wordKey(w)));
  mushaf?.reveal(new Set(shown.map(displayKey)), new Set(confirmed.map(e => displayKey(e.location))),
    new Set(shown.filter(w => locationStats(records.filter(r => r.id !== current!.id), wordKey(w)).mistakes.length > 0).map(displayKey)));
  // Render each display span once, including merged reference words.
  for (const span of new Set(spans.values())) {
    span.className = 'word hidden-word'; span.textContent = '\u00a0'; span.removeAttribute('title'); span.setAttribute('aria-label', 'Hidden word');
  }
  for (const w of words) {
    const key = wordKey(w), span = spans.get(key)!;
    if (!visible.has(key)) continue;
    span.textContent = wordText(w); span.classList.remove('hidden-word'); span.removeAttribute('aria-label');
    if (current.hints.includes(key)) span.classList.add('hinted');
    if (confirmed.some(e => wordKey(e.location) === key)) span.classList.add('mistake');
    const count = locationStats(records.filter(r => r.id !== current!.id), key).mistakes.length;
    if (count) { span.classList.add('repeated'); span.title = `Flagged in ${count} earlier session${count === 1 ? '' : 's'}`; }
  }
  $('feedback').replaceChildren();
  for (const e of confirmed) {
    const note = document.createElement('div'); note.className = 'feedback-note';
    const count = locationStats(records, wordKey(e.location)).mistakes.length;
    note.textContent = `${labels[e.errorClass] ?? 'Mistake'} · ${e.location.surah}:${e.location.ayah} · Correct word: ${wordText(e.location)}${count > 1 ? ` · Repeated in ${count} sessions` : ''}`;
    $('feedback').append(note);
  }
}
function handle(event: EngineEvent) {
  if (!current) return;
  recordEvent(current, event, words);
  if (event.type === 'position') {
    const top = event.observed[0];
    $('status').textContent = event.state === 'locked' && top ? `Listening · Ayah ${top.word.ayah}. Keep reciting.` : 'Finding your place. Recite clearly; unclear audio does not count as a mistake.';
    if (event.state === 'locked' && top && inPassage(top.word, current.passage)) {
      const next = wordKey(top.word);
      if (next !== lastLocation) {
        if (mushaf) mushaf.follow(top.word.surah, top.word.ayah, displayIndex(top.word.surah, top.word.ayah, top.word.word));
        else spans.get(next)?.scrollIntoView({ block: 'nearest' });
        lastLocation = next;
      }
    }
  } else if (event.type === 'checker' && event.state === 'uncertain') {
    $('status').textContent = 'That audio was unclear. Repeat the phrase; no mistake was counted.';
  }
  renderReading();
  if (event.type !== 'capabilities') save();
}
async function start() {
  if (busy || session) return;
  busy = true; controls(true);
  let prepared: ReturnType<typeof prepareMic> = null;
  try {
    prepared = prepareMic();
    preview(); lastLocation = '';
    $('status').textContent = 'Preparing microphone and recitation model…';
    const { createTilawa } = await import('@tilawa/core/web');
    engine ??= await createTilawa({ assetBase: new URL(import.meta.env.VITE_TILAWA_ASSET_BASE ?? '/v2/', location.href).href, tier: 'auto', onProgress: p => {
      $('status').textContent = `Preparing ${p.stage} · ${Math.round(p.fraction * 100)}%`;
    } });
    session = engine.startMemorization(passage(), { confirm: { after: 'next-word' } });
    current = { id: session.id, date: new Date().toISOString(), passage: passage(), ended: false, seen: [], hints: [], decisions: {} };
    records.push(current);
    session.subscribe(handle);
    mic = await engine.listen(session, prepared ? { prepared } : {});
    mushaf?.reading(true);
    save();
    $('status').textContent = 'Listening. Begin your selected passage from memory.';
  } catch (error) {
    prepared?.release(); session?.dispose(); session = null; mic = null;
    if (current && !current.seen.length && !Object.keys(current.decisions).length) records = records.filter(r => r.id !== current!.id);
    current = null;
    $('status').textContent = `Could not start: ${error instanceof Error ? error.message : String(error)}. Check microphone permission and try again.`;
  } finally { busy = false; controls(!!session); }
}
async function finish() {
  if (!session || busy) return;
  busy = true; controls(true);
  let ended = false;
  try { await mic?.stop(); ended = true; }
  catch { $('status').textContent = 'Recording stopped unexpectedly. Detected mistakes were kept.'; }
  finally {
    session.dispose(); session = null; mic = null;
    mushaf?.reading(false);
    if (current) {
      current.ended = ended; save(); await saveQueue;
      if (ended) {
        const count = Object.values(current.decisions).filter(e => e.state === 'confirmed').length;
        $('status').textContent = `Session finished · ${count} confirmed mistake${count === 1 ? '' : 's'}. ${current.seen.length ? 'Review your notebook below.' : 'No words tracked. Try again, closer to the microphone.'}`;
      }
    }
    busy = false; renderHistory(); controls(false);
  }
}
function renderHistory() {
  const keys = new Set(records.flatMap(r => Object.values(r.decisions).filter(e => e.state === 'confirmed' || e.state === 'resolved').map(e => wordKey(e.location))));
  const rows = [...keys].map(key => ({ key, ...locationStats(records, key) })).sort((a, b) => b.mistakes.length - a.mistakes.length || (b.mistakes.at(-1)?.date ?? '').localeCompare(a.mistakes.at(-1)?.date ?? ''));
  $('mistakes').replaceChildren();
  if (!rows.length) { $('mistakes').textContent = 'No saved mistakes yet. Choose a passage and begin your first session.'; return; }
  for (const item of rows) {
    const [surah, ayah, word] = item.key.split(':').map(Number);
    const row = document.createElement('article'); row.className = 'mistake-row';
    const info = document.createElement('div'), title = document.createElement('strong');
    title.lang = 'ar'; title.dir = 'rtl'; title.textContent = wordText({ surah, ayah, word });
    const place = document.createElement('span'); place.textContent = `${quran.get(ayahKey(surah, ayah))?.surahNameEn ?? surah} · ${surah}:${ayah}`;
    const counts = document.createElement('p'); counts.textContent = `${item.mistakes.length} session${item.mistakes.length === 1 ? '' : 's'} with a mistake · ${item.corrections.length} with self-correction · ${item.clean.length} later attempts without a warning`;
    const last = item.mistakes.map(r => r.date).sort().at(-1);
    const dates = document.createElement('p'); dates.textContent = last ? `Last mistake: ${new Date(last).toLocaleDateString()}` : 'Self-correction recorded';
    const types = document.createElement('p');
    types.textContent = [...new Set(item.mistakes.flatMap(r => Object.values(r.decisions)
      .filter(e => e.state === 'confirmed' && wordKey(e.location) === item.key)
      .map(e => labels[e.errorClass] ?? e.errorClass)))].join(' · ');
    info.append(title, place, types, counts, dates);
    const revise = document.createElement('button'); revise.textContent = 'Practise ayah'; revise.dataset.revise = item.key; revise.disabled = !!session || busy;
    revise.onclick = () => {
      if (session || busy) return;
      setRange(surah, Math.max(1, ayah - 1), ayah + 1);
      $<HTMLDialogElement>('history-panel').close();
      $('start').focus();
      $('status').textContent = 'Revision passage selected, with surrounding context. Press Start reciting.';
    };
    row.append(info, revise); $('mistakes').append(row);
  }
}
$('setup').onsubmit = e => { e.preventDefault(); void start(); };
$('surah').onchange = syncRange; $('from').onchange = syncRange; $('to').onchange = syncRange;
$('stop').onclick = () => void finish();
$('hint').onclick = () => {
  if (!current || !session) return;
  const next = words.find(w => spans.get(wordKey(w))?.classList.contains('hidden-word'));
  if (!next) return;
  current.hints.push(wordKey(next)); save(); renderReading();
  if (mushaf) void mushaf.lock(mushaf.index(next.surah, next.ayah));
  else spans.get(wordKey(next))?.scrollIntoView({ block: 'nearest' });
  $('status').textContent = `Hint revealed in ayah ${next.ayah}. Hints do not count as mistakes.`;
};
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, sessions: records }, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `tilawa-practice-${new Date().toISOString().slice(0, 10)}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('import-backup').onclick = () => $<HTMLInputElement>('import').click();
$('open-history').onclick = () => {
  renderHistory();
  $<HTMLDialogElement>('history-panel').showModal();
};
$('open-text').onclick = () => {
  $('text-view').setAttribute('open', '');
  const panel = $<HTMLDialogElement>('text-panel');
  if (panel.open) panel.focus();
  else panel.showModal();
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
  button.onclick = () => $<HTMLDialogElement>(button.dataset.close!).close();
}
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { $('status').textContent = 'Fullscreen is unavailable. The mushaf still fills this browser window.'; }
};
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Expand';
  $('fullscreen').setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
});
$('import').onchange = async () => {
  const input = $<HTMLInputElement>('import'), file = input.files?.[0];
  if (!file || session || busy) return;
  try {
    if (file.size > 20_000_000) throw new Error('Backup is too large (maximum 20 MB).');
    const incoming = parseBackup(JSON.parse(await file.text()));
    const known = new Set(records.map(r => r.id));
    const added = incoming.filter(r => { if (known.has(r.id)) return false; known.add(r.id); return true; });
    if (!store) throw new Error('Browser storage is unavailable.');
    await store.put(added); records.push(...added); renderHistory();
    $('storage').textContent = `Imported ${added.length} sessions. Existing sessions were preserved.`;
  } catch (error) { $('storage').textContent = error instanceof Error ? error.message : String(error); }
  input.value = '';
};
window.addEventListener('pagehide', () => { void mic?.stop(); });
window.addEventListener('beforeunload', e => { if (session) { e.preventDefault(); e.returnValue = ''; } });
async function init() {
  try { store = new PracticeStore(); records = await store.all(); } catch { storageError(); }
  try {
    const response = await fetch('/quran.json');
    if (!response.ok) throw new Error('Quran text could not be loaded.');
    quran = indexQuran(await response.json());
    for (const surah of surahList(quran)) {
      const option = document.createElement('option'); option.value = String(surah.surah); option.textContent = `${surah.surah}. ${surah.nameEn} · ${surah.name}`; $('surah').append(option);
    }
    syncRange(); renderHistory();
    try {
      mushaf = await createMushaf($('mushaf-stage'), { hiddenWords: true });
      mushaf.setText(quran);
      mushaf.onBrowse = (page, passages) => {
        if (session || busy || !passages.length) return;
        const selected = passages.find(p => p.surah === passage().surah) ?? passages[0];
        setRange(selected.surah, selected.fromAyah, selected.toAyah, false);
        $('status').textContent = 'Page ' + page + ' selected. The ayah dropdowns now match ' + quran.get(ayahKey(selected.surah, selected.fromAyah))?.surahNameEn + ' on this page.';
      };
      $('mushaf-stage').dataset.ready = 'true';
      $('text-view').removeAttribute('open');
      preview();
    } catch {
      $('mushaf-stage').hidden = true;
      document.body.classList.add('text-fallback');
      $('text-view').setAttribute('open', '');
      $<HTMLDialogElement>('text-panel').show();
      $('book-help').textContent = '3D view is unavailable in this browser. Your practice continues in the text view.';
    }
    controls(false);
    $('status').textContent = 'Words are hidden. Press Start reciting when you are ready.';
  } catch { $('status').textContent = 'Could not load Quran text. Reload this page to try again.'; }
}
void init();
