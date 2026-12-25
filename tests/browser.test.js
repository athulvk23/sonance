// Plays through the app in a real browser. Set BROWSER_CHANNEL=chrome to use Chrome instead of Edge.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { server } from '../serve.js';

await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 1360, height: 860 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('dialog', d => d.accept());

function wav(seconds) {
  const b = Buffer.alloc(44 + 8000 * seconds, 128);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  return b;
}
const step = async (name, run) => {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 4).join('\n     ')}`);
    process.exitCode = 1;
  }
};
const text = s => page.textContent(s);
const seconds = async () => { const [m, s] = (await text('#currentTime')).split(':').map(Number); return m * 60 + s; };

await page.goto(url);
await step('opens with six demo tunes', async () => assert.equal(await page.locator('.track-row').count(), 6));

await step('plays a tune and the clock moves', async () => {
  await page.locator('.track-row').first().click();
  await page.waitForFunction(() => document.getElementById('currentTime').textContent !== '0:00', null, { timeout: 15000 });
  assert.equal(await text('#playerTitle'), 'Night Drive');
  assert.equal(await page.getAttribute('#playBtn', 'aria-label'), 'Pause');
});

await step('the visualiser gets real sound and lyrics follow the song', async () => {
  await page.click('#nowBtn');
  await page.fill('#seekInput', '320');
  await page.locator('#seekInput').dispatchEvent('change');
  await page.waitForFunction(() => document.querySelector('.lyrics-line.active')?.textContent.includes('Every mile'));
  const drawn = await page.evaluate(async () => {
    await new Promise(r => setTimeout(r, 400));
    const c = document.getElementById('visualiser');
    const d = c.getContext('2d').getImageData(0, 0, c.width, Math.floor(c.height * 0.7)).data;
    return d.some(v => v > 0);
  });
  assert.ok(drawn, 'Bars should rise above the bottom of the visualiser');
  await page.click('#nowCloseBtn');
});

await step('next, pause and the space key work', async () => {
  await page.click('#nextBtn');
  assert.equal(await text('#playerTitle'), 'Neon Rain');
  await page.waitForFunction(() => document.getElementById('playBtn').ariaLabel === 'Pause');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('playBtn').ariaLabel === 'Play');
});

await step('the equaliser changes and is remembered', async () => {
  await page.click('#eqBtn');
  await page.click('#eqPresets button:has-text("Bass")');
  await page.reload();
  await page.click('#eqBtn');
  assert.equal(await page.inputValue('#eqBands input >> nth=0'), '7');
  await page.click('#eqCloseBtn');
});

await step('adds files with matching lyrics, and a song name cannot run code', async () => {
  await page.setInputFiles('#fileInput', [
    { name: 'Test Band - First Song.wav', mimeType: 'audio/wav', buffer: wav(3) },
    { name: 'Test Band - First Song.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:00.10] Hello from the file') },
    { name: '<img src=x onerror=window.hacked=1>.wav', mimeType: 'audio/wav', buffer: wav(2) },
    { name: 'broken.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is not music') },
  ]);
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('could not be added'));
  assert.equal(await page.locator('.track-row').count(), 2);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
});

await step('added songs are still there after closing the page, and play on to the next', async () => {
  await page.reload();
  await page.click('.nav-item[data-view="songs"]');
  assert.equal(await page.locator('.track-row').count(), 8);
  await page.locator('.track-row', { hasText: 'First Song' }).click();
  await page.waitForFunction(() => document.getElementById('playerTitle').textContent.includes('onerror'), null, { timeout: 9000 });
});

await step('a playlist holds songs from anywhere and playback carries on while browsing', async () => {
  await page.click('.nav-item[data-view="songs"]');
  await page.locator('.track-row', { hasText: 'First Light' }).getByLabel('More for').click();
  await page.click('#rowMenu button:has-text("new playlist")');
  await page.fill('#textInput', 'Evening');
  await page.click('#textForm button[value="save"]');
  await page.locator('.track-row', { hasText: 'First Song' }).getByLabel('More for').click();
  await page.click('#rowMenu button:has-text("Add to Evening")');
  const playing = await text('#playerTitle');
  await page.click('.playlist-link:has-text("Evening")');
  await page.waitForFunction(() => document.querySelector('.hero-heading')?.textContent === 'Evening');
  assert.equal(await page.locator('.track-row').count(), 2);
  assert.equal(await text('#playerTitle'), playing);
});

await step('back and forward buttons work', async () => {
  await page.click('#backBtn');
  await page.waitForFunction(() => document.querySelector('.hero-heading')?.textContent === 'All songs');
  await page.click('#forwardBtn');
  await page.waitForFunction(() => document.querySelector('.hero-heading')?.textContent === 'Evening');
});

await step('likes and the queue work', async () => {
  await page.click('.nav-item[data-view="songs"]');
  await page.locator('.track-row', { hasText: 'High Score' }).getByLabel('Like').click();
  await page.locator('.track-row', { hasText: 'Boss Door' }).getByLabel('More for').click();
  await page.click('#rowMenu button:has-text("Add to queue")');
  await page.click('#nextBtn');
  assert.equal(await text('#playerTitle'), 'Boss Door');
  await page.click('.nav-item[data-view="liked"]');
  await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 1);
});

await step('search finds songs and explains when nothing matches', async () => {
  await page.fill('#searchInput', 'city neon');
  assert.equal(await page.locator('.track-row').count(), 1);
  await page.fill('#searchInput', 'zzz');
  assert.ok((await text('#content')).includes('Nothing matches'));
});

await step('refuses links that are not YouTube', async () => {
  await page.click('#addMusicBtn');
  await page.fill('#linkInput', 'https://example.com/song');
  await page.click('#linkForm button');
  await page.waitForFunction(() => document.getElementById('linkError').textContent.includes('not a YouTube'));
  await page.keyboard.press('Escape');
});

await step('deleting a song removes it everywhere', async () => {
  await page.click('.nav-item[data-view="songs"]');
  await page.locator('.track-row', { hasText: 'First Song' }).getByLabel('More for').click();
  await page.click('#rowMenu button:has-text("Delete from Sonance")');
  await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 7);
  await page.click('.playlist-link:has-text("Evening")');
  await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 1);
});

await step('fits a phone', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const view of ['home', 'songs', 'albums', 'artists', 'liked']) {
    await page.click(`.nav-item[data-view="${view}"]`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${view} is too wide`);
  }
  assert.ok(await page.isVisible('#nextBtn'));
});

await step('no errors on the page', async () => assert.deepEqual(errors, []));
await browser.close();
server.close();
