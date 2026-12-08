# Memorization practice

Open `/practice/`. Choose a passage, start the microphone, and wait for Listening before reciting. Words are visible while choosing or reviewing a passage. Start hides them; recognized words appear during the session. Finish or a failed start restores the preview. Pause keeps unrevealed words hidden. Confirmed mistakes reveal the expected word. Hints reveal the next hidden word and are counted separately.

## Choosing a passage

Navigate by Rubʿ (240), Hizb (60), Juz (30), Surah (114), Ayah or Page (604). A section selection includes its first through last ayah. Enable Custom range to include all sections between both dropdown endpoints. Ayah selection has independent start/end surah and ayah dropdowns, so it can cross surahs. Invalid backwards endpoints are excluded or clamped to the new start. Changes are a draft until Apply; Close/Escape discard them.

Manual page turns select the full page before recording, including pages containing several surahs. During recording, browsing changes the view but never changes the session range. Recognized words bring the view back to the recited page.

Single-surah passages use the SDK's declared memorization mode. The SDK only accepts one surah per declared passage, so cross-surah passages use continuous free recitation with evidence restricted to the chosen inclusive range. Recite several clear words to acquire position. The app does not claim to verify words before acquisition, automatically stop at the final ayah, or detect every skipped section. The engine/model is unchanged.

## Reading controls

The 3D mushaf fills the viewport with floating controls. Hide controls collapses secondary settings. Focus mode hides extra chrome with a persistent Exit focus button. On phones, recording actions sit in a bottom dock. The default responsive mushaf view adjusts automatically to the screen.

Listening status distinguishes loading, finding position, listening, silence and pause. Pause suspends microphone capture without creating a new session. Finish drains pending recognition and opens a summary showing tracked ayahs, mistakes, self-corrections and hints, with Retry and Review actions. Tracked ayahs contain recognized words and do not guarantee complete correctness.

Only the latest confirmed correction is shown in the floating feedback area. Revealed words with earlier mistakes carry a repeat marker; tap the word to inspect session dates. Hidden words never expose their text through repeat markers. My mistakes keeps all confirmed history and supports revision with surrounding context. Text view shows only the current page and opens automatically if WebGL2 is unavailable; page navigation still works there. Native dialogs support Escape and focus restoration. Expand enters browser fullscreen where supported.

## Data and state

`practice-navigation.ts` resolves every selector to one `QuranRange` with inclusive `{surah, ayah}` endpoints. An ordered ayah index handles section boundaries and cross-surah comparisons. All 6,236 ayahs are partitioned without gaps or overlap. `practice-selector.ts` owns the uncommitted draft. The application snapshots the applied range when recording begins and locks passage changes until Finish.

`practice-recorder.ts` owns engine creation, microphone capture and session phases, guarding concurrent starts and pause changes. `practice-history.ts` reduces evidence within the session range, deduplicates decisions, handles withdrawals and saves snapshots through a serial write queue. `practice-reading.ts` holds visible words and mounts only the displayed page, even for whole-Quran selections.

History uses the existing `tilawa-practice` IndexedDB database. Old single-surah records and version-1 backups normalize to the new range format on read; exports use version 2. Import merges unseen session IDs and preserves existing sessions. Repeat counts represent distinct sessions, self-corrections stay separate, and later attempts count only if finished, tracked, unhinted and without a decision at that word. Interrupted sessions retain saved feedback.

History stays in the same browser and origin. Export before clearing browser data or moving devices. No audio is stored or uploaded. Model feedback concerns memorization, not tajweed or pronunciation.

Section metadata in `src/lib/quran-sections.json` derives from [Tanzil Quran Metadata](https://tanzil.net/docs/Quran_Metadata), [source XML](https://tanzil.net/res/text/metadata/quran-data.xml), copyright 2008–2009 Tanzil.info, CC-BY. It retains surah ayah counts and Rubʿ starts; each four Rubʿ form a Hizb and each eight a Juz. Tests compare Juz boundaries with the existing mushaf data. This metadata is bundled; navigation makes no external request.

## Local development and validation

Build `packages/tilawa-core` first. In `web/frontend`, prepare v2 assets as described in the root instructions, or set `ASSETS_V2_DIR` to a prepared directory. Run `npm run dev` and open `/practice/`. Production builds include the route.

- `npm run build`, `npm run build:server`, and `npx vitest run`.
- `node scripts/practice-page-smoke.mjs`: section defaults, custom ranges, cross-surah ayahs, cancellation, manual page navigation and simplified controls. Defaults to port 5175.
- `node scripts/practice-smoke.mjs`: hidden text, legacy backup import, persistence, repeated history, revision, export, mobile layout, focus and fallback. Defaults to port 5174.
- Override `PRACTICE_URL` for either script. Browser scripts use installed Chrome and isolated profiles.
- Set `PRACTICE_CLIP` to the repository Yasin 36:1–5 fixture converted to 16 kHz mono PCM WAV to exercise real recognition, pause/resume, range locking, summary and original-demo regression. Set `PRACTICE_CROSS_SURAH=1` to select 35:45–36:5 and exercise continuous mode. That fixture verifies acquisition within a cross-surah range, not an audible transition between surahs.

For manual acceptance, recite naturally across a surah boundary, finish, refresh and revisit My mistakes. Practise a saved passage again to inspect repeat markers. Do not deliberately introduce recitation errors for testing.
