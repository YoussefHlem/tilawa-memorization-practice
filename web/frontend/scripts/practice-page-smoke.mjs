import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await page.goto(`${process.env.PRACTICE_URL ?? 'http://127.0.0.1:5175'}/practice/`);
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  async function checkPage(number) {
    await page.waitForFunction(n => document.querySelector('#status').textContent.startsWith(`Page ${n} selected.`), number);
    assert.equal(await page.inputValue('#page-number'), String(number));
    await page.click('#choose-passage');
    assert.equal(await page.inputValue('#navigation-unit'), 'page');
    assert.equal(await page.inputValue('#section-from'), String(number));
    assert.equal(await page.isChecked('#range-custom'), false);
    await page.keyboard.press('Escape');
  }
  await page.locator('.mushaf').press('ArrowLeft'); await checkPage(3);
  await page.locator('.mushaf').press('ArrowRight'); await checkPage(1);
  await page.click('#next-page'); await checkPage(2);
  await page.selectOption('#page-number', '604'); await checkPage(604);
  await page.click('#choose-passage');
  for (const [unit, count] of [['rub', 240], ['hizb', 60], ['juz', 30], ['surah', 114]]) {
    await page.selectOption('#navigation-unit', unit);
    assert.equal(await page.locator('#section-from option').count(), count);
    assert.equal(await page.isChecked('#range-custom'), false);
    await page.selectOption('#section-from', '1');
    assert.equal(await page.locator('#section-end-label').isVisible(), false);
    await page.check('#range-custom'); await page.selectOption('#section-to', '2');
    assert.equal(await page.inputValue('#section-to'), '2');
    await page.selectOption('#section-from', String(count));
    assert.equal(await page.inputValue('#section-to'), String(count));
    assert.equal(await page.locator('#section-to option').count(), 1);
  }
  await page.selectOption('#navigation-unit', 'surah'); await page.uncheck('#range-custom');
  await page.selectOption('#section-from', '2');
  assert.match(await page.locator('#selection-preview').textContent(), /1–286/);
  await page.selectOption('#navigation-unit', 'ayah');
  await page.selectOption('#surah', '1'); await page.selectOption('#from', '7');
  await page.selectOption('#end-surah', '2'); await page.selectOption('#to', '2');
  assert.match(await page.locator('#selection-preview').textContent(), /3 ayahs/);
  await page.click('#apply-passage');
  const applied = await page.locator('#passage-title').textContent();
  await page.click('#choose-passage'); await page.selectOption('#surah', '114');
  assert.equal(await page.inputValue('#end-surah'), '114');
  await page.selectOption('#from', '6');
  assert.equal(await page.inputValue('#to'), '6');
  assert.equal(await page.locator('#to option').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#passage-title').textContent(), applied, 'Cancel must discard the draft');
  await page.selectOption('#book-view', 'single'); await page.click('#zoom-in');
  assert.equal(await page.locator('#zoom-value').textContent(), '110%');
  await page.selectOption('#book-view', 'spread'); await page.click('#zoom-out');
  await page.selectOption('#book-view', 'auto');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.selectOption('#page-number', '1'); await checkPage(1);
  await page.locator('.mushaf').press('ArrowLeft'); await checkPage(2);
  await page.locator('.mushaf').press('ArrowLeft'); await checkPage(3);
  await page.locator('.mushaf').press('ArrowRight'); await checkPage(2);
  console.log('PASS: manual and explicit page navigation, all section defaults/custom ranges, cross-surah ayahs, cancel, invalid-range prevention, view and zoom.');
} finally { await browser.close(); }
