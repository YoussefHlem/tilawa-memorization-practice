import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const base = process.env.PRACTICE_URL ?? 'http://127.0.0.1:5175';
  await page.goto(`${base}/practice/`);
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  assert.equal(await page.locator('#from').evaluate(el => el.tagName), 'SELECT');
  assert.equal(await page.locator('#to').evaluate(el => el.tagName), 'SELECT');
  const data = await page.evaluate(async () => ({
    pages: (await (await fetch('/mushaf.json')).json()).pages,
    verses: await (await fetch('/quran.json')).json(),
  }));
  async function checkPage(number) {
    await page.waitForFunction(n => document.querySelector('#status').textContent.startsWith(`Page ${n} selected.`), number);
    const surah = Number(await page.inputValue('#surah'));
    const verses = data.verses.slice(data.pages[number - 1], data.pages[number] ?? data.verses.length).filter(v => v.surah === surah);
    assert.ok(verses.length);
    assert.equal(Number(await page.inputValue('#from')), verses[0].ayah);
    assert.equal(Number(await page.inputValue('#to')), verses.at(-1).ayah);
  }
  await page.locator('.mushaf').press('ArrowLeft'); await checkPage(3);
  assert.equal(await page.inputValue('#surah'), '2');
  await page.locator('.mushaf').press('ArrowRight'); await checkPage(1);
  assert.equal(await page.inputValue('#surah'), '1');
  const book = await page.locator('.mushaf').boundingBox();
  await page.mouse.move(book.x + book.width * 0.25, book.y + book.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(book.x + book.width * 0.8, book.y + book.height * 0.6, { steps: 12 });
  await page.mouse.up();
  await checkPage(3);
  await page.locator('.mushaf').press('ArrowRight'); await checkPage(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.mushaf canvas').width < 500);
  await page.locator('.mushaf').press('ArrowLeft'); await checkPage(2);
  await page.locator('.mushaf').press('ArrowLeft'); await checkPage(3);
  await page.locator('.mushaf').press('ArrowRight'); await checkPage(2);
  await page.selectOption('#surah', '114');
  assert.equal(await page.locator('#from option').count(), 6);
  await page.selectOption('#from', '6');
  assert.equal(await page.inputValue('#to'), '6');
  assert.equal(await page.locator('#to option').count(), 1);
  console.log('PASS: desktop page turns, mobile facing-page turns, surah transitions, dropdown limits and valid range.');
} finally { await browser.close(); }
