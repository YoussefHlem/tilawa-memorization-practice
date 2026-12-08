# Memorization practice

Open `/practice/` in the web demo. Choose a surah and ayah range, start the microphone, and wait for “Listening” before reciting. Words remain hidden until the tracker locks onto evidence. Confirmed mistakes reveal the expected word; hints reveal the next hidden word without counting as a mistake.

The primary view is the existing 3D mushaf, with page turning and camera tracking. Its practice mode starts from bare page artwork, revealing only tracked words, hints, and confirmed corrections. Previously difficult words receive a blue wash; corrections appear in orange. The expandable text view remains available for accessibility and opens automatically if WebGL2 is unavailable. The ordinary demo retains its printed-page behavior.

The mushaf occupies the browser viewport. Passage selection and recording controls float above it, while feedback sits at the bottom. On mobile, selectors collapse during recording to leave more space for the page. “My mistakes” opens a separate history panel; choosing a revision passage closes it and returns focus to Start. “Text view” opens the accessible passage panel. Dialogs support Escape and focus management. “Expand” enters browser fullscreen where supported.

Before recording, manual page turns update the surah and ayah dropdowns to the selected page. Desktop spreads select the right-hand page; mobile selects the page in focus. If a page contains multiple surahs, the current surah is kept when present, otherwise the first surah is selected. An active recording keeps its original passage. The end-ayah dropdown excludes ayahs before the chosen start. Run `node scripts/practice-page-smoke.mjs` against the built server to check manual turns and dropdown ranges.

The notebook stores sessions in the `tilawa-practice` IndexedDB database. It counts distinct sessions with a confirmed mistake at each Quran word, keeps self-corrections separately, and counts later finished attempts without warnings only when the word was tracked without a hint or an uncertain decision. These counts describe model feedback, not a guarantee of correct recitation. An interrupted session preserves the decisions already saved but does not count as a successful later attempt.

History stays in the same browser and origin. Export a JSON backup before clearing browser data or moving devices. Import merges previously unseen session IDs and preserves existing sessions. No audio is stored or uploaded by this page. The existing Tilawa model and SDK are unchanged.

## Local development

Build `packages/tilawa-core` first. In `web/frontend`, run `npm run dev` and open `/practice/`. Prepare the existing v2 assets as described in the root project instructions, or set `ASSETS_V2_DIR` to an existing prepared asset directory before starting Vite. Production builds include `/practice/` in the bundled server.

## Validation

- `npm run build` and `npm run build:server` in `web/frontend`.
- `npx vitest run` includes `test/practice-history.test.ts` for event filtering, deduplication, recurrence, self-correction, later attempts, persistence and backup validation.
- `node scripts/practice-smoke.mjs` tests the running app at `http://127.0.0.1:5174` (override with `PRACTICE_URL`). It uses installed Chrome; override `PRACTICE_BROWSER` for another Playwright channel.
- Set `PRACTICE_CLIP` to the repository's Yasin 36:1–5 fixture converted to 16 kHz mono PCM WAV to additionally exercise real recitation in practice and the original demo. The browser test imports synthetic history into an isolated browser profile, never the user's profile. Screenshots go into `test/practice-screens/`.

For manual acceptance, recite naturally, finish, refresh, and revisit “My mistakes.” Practise a saved passage again to inspect repeated warnings. Do not deliberately introduce errors into recitation for testing.
