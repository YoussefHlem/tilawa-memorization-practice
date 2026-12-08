import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const base = process.env.PRACTICE_URL ?? 'http://127.0.0.1:5174';
const clip = process.env.PRACTICE_CLIP;
const browser = await chromium.launch({ channel: process.env.PRACTICE_BROWSER ?? 'chrome', args: clip ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${resolve(clip)}%noloop`, '--autoplay-policy=no-user-gesture-required'] : [] });
try {
  const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/practice/`);
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  assert.equal(await page.locator('#mushaf-stage').getAttribute('data-ready'), 'true');
  assert.equal(await page.evaluate(() => document.querySelector('#mushaf-stage').getBoundingClientRect().height === innerHeight), true);
  await page.click('#open-text');
  assert.equal(await page.locator('#text-panel').isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#text-panel').isVisible(), false);
  if (await page.locator('#fullscreen').isVisible()) {
    await page.click('#fullscreen');
    await page.waitForFunction(() => !!document.fullscreenElement);
    await page.click('#fullscreen');
    await page.waitForFunction(() => !document.fullscreenElement);
  }
  assert.equal(await page.locator('.word:not(.hidden-word)').count(), 0);
  await page.click('#choose-passage'); await page.selectOption('#navigation-unit', 'ayah');
  await page.selectOption('#surah', clip && process.env.PRACTICE_CROSS_SURAH ? '35' : '36');
  if (process.env.PRACTICE_CROSS_SURAH) await page.selectOption('#from', '45');
  await page.selectOption('#end-surah', '36'); await page.selectOption('#to', '5'); await page.click('#apply-passage');
  await page.waitForFunction(() => !document.querySelector('.mushaf').getAttribute('aria-label').includes('pages 1 and 2.'));
  mkdirSync('test/practice-screens', { recursive: true });
  await page.screenshot({ path: 'test/practice-screens/desktop.png', fullPage: true });
  if (clip) {
    const repeated = { id: 'smoke-yasin', date: '2026-12-01T10:00:00Z', range: { from: { surah: 36, ayah: 1 }, to: { surah: 36, ayah: 5 } }, ended: true, seen: [], hints: [], decisions: { repeat: { type: 'checker', v: 1, id: 'repeat', timeMs: 100, state: 'confirmed', errorClass: 'wrong_word', location: { surah: 36, ayah: 2, word: 1 }, confidence: 0.9 } } };
    await page.locator('#import').setInputFiles({ name: 'repeat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 2, sessions: [repeated] })) });
    await page.waitForFunction(() => document.querySelector('#storage').textContent.includes('Imported 1'));
    await page.click('#start');
    await page.waitForFunction(() => !document.querySelector('#stop').disabled, { timeout: 120000 });
    const selectedTitle = await page.locator('#passage-title').textContent();
    await page.click('#pause'); await page.waitForFunction(() => document.body.dataset.phase === 'paused');
    await page.locator('.mushaf').press('ArrowLeft');
    assert.equal(await page.locator('#passage-title').textContent(), selectedTitle);
    await page.click('#pause'); await page.waitForFunction(() => document.body.dataset.phase === 'listening');
    await page.waitForFunction(() => document.querySelectorAll('.word:not(.hidden-word)').length >= 10, { timeout: 90000 });
    await page.click('#open-text');
    await page.locator('.word.repeated').first().click();
    assert.match(await page.locator('#repeat-detail').textContent(), /Wrong word/);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.click('#hint');
    await page.click('#stop');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Session finished'));
    console.log('Real recitation:', await page.locator('#status').textContent(), 'revealed:', await page.locator('.word:not(.hidden-word)').count());
    await page.screenshot({ path: 'test/practice-screens/recited.png', fullPage: true });
    assert.equal(await page.locator('#summary-panel').isVisible(), true);
    assert.match(await page.locator('#summary-stats').textContent(), /Hints used/);
    await page.keyboard.press('Escape');
  }
  const decision = { type: 'checker', v: 1, id: 'e', timeMs: 100, state: 'confirmed', errorClass: 'wrong_word', location: { surah: 1, ayah: 2, word: 1 }, confidence: 0.9 };
  const sessions = ['a', 'b'].map((id, i) => ({ id: `smoke-${id}`, date: `2026-12-0${i+1}T10:00:00Z`, passage: { surah: 1, fromAyah: 1, toAyah: 7 }, ended: true, seen: ['1:2:1'], hints: [], decisions: { e: decision } }));
  await page.locator('#import').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, sessions })) });
  await page.waitForFunction(() => document.querySelector('#storage').textContent.includes('Imported 2'));
  assert.match(await page.locator('#mistakes').textContent(), /2 sessions with a mistake/);
  await page.reload(); await page.waitForFunction(() => !document.querySelector('#start').disabled);
  await page.click('#open-history');
  assert.match(await page.locator('#mistakes').textContent(), /2 sessions with a mistake/);
  await page.locator('[data-revise="1:2:1"]').click();
  await page.click('#choose-passage');
  assert.equal(await page.inputValue('#from'), '1'); assert.equal(await page.inputValue('#to'), '3');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.word:not(.hidden-word)').count(), 0);
  assert.equal(await page.locator('#history-panel').isVisible(), false);
  await page.click('#open-history');
  const download = page.waitForEvent('download'); await page.click('#export'); assert.match((await download).suggestedFilename(), /tilawa-practice/);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.mushaf canvas').width < 500);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), false);
  const startBox = await page.locator('#start').boundingBox();
  assert.ok(startBox.y > 700 && startBox.y + startBox.height < 844, 'Phone actions must be in the bottom dock');
  await page.screenshot({ path: 'test/practice-screens/mobile.png', fullPage: true });
  await page.click('#toggle-controls'); assert.equal(await page.locator('#toolbar-options').isVisible(), false);
  await page.click('#focus-mode'); assert.equal(await page.locator('header').isVisible(), false);
  assert.equal(await page.locator('#start').isVisible(), true);
  await page.click('#focus-mode'); await page.click('#toggle-controls');
  await page.click('#open-history');
  await page.screenshot({ path: 'test/practice-screens/mobile-history.png', fullPage: true });
  await page.keyboard.press('Escape');
  if (clip) {
    await page.goto(base);
    await page.click('#btn-start');
    await page.waitForFunction(() => document.body.dataset.view === 'listening', { timeout: 120000 });
    await page.waitForFunction(() => document.querySelector('#ayah').dataset.ref === '36:5', { timeout: 90000 });
    await page.click('#btn-stop');
    await page.waitForFunction(() => document.body.dataset.view === 'stopped');
    console.log('Existing demo regression:', await page.locator('#summary').textContent());
  }
  assert.deepEqual(errors, []);
  const fallback = await context.newPage();
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  await fallback.goto(`${base}/practice/`);
  await fallback.waitForFunction(() => !document.querySelector('#start').disabled);
  assert.equal(await fallback.locator('#mushaf-stage').isVisible(), false);
  assert.equal(await fallback.locator('#text-view').getAttribute('open'), '');
  assert.equal(await fallback.locator('.word:not(.hidden-word)').count(), 0);
  await fallback.click('#choose-passage'); await fallback.selectOption('#navigation-unit', 'page');
  await fallback.selectOption('#section-from', '604'); await fallback.click('#apply-passage');
  assert.ok(await fallback.locator('.word').count() > 0);
  await fallback.close();
  console.log('PASS: hidden text, backup import, repeated history, reload, revision selection, export, mobile overflow, no page errors.');
} finally { await browser.close(); }
