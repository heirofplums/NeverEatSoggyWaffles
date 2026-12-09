const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('vite');

async function main() {
  const fixture = path.join(__dirname, 'ui-fixture.jsx').replace(/\\/g, '/');
  const fixtureMiddleware = (_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<html><head><script type="module">
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {};
      window.$RefreshSig$ = () => type => type;
      window.__vite_plugin_react_preamble_installed__ = true;
      </script></head><body><div id="root"></div><script type="module" src="/@fs/${fixture}"></script></body></html>`);
  };
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{ name: 'ui-regression-fixture', configureServer(instance) {
      instance.middlewares.use('/__checks.html', fixtureMiddleware);
    } }]
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.clear();
      localStorage.setItem('hy-view', 'songs');
      window.testCalls = [];
      let settings = { language: 'en', theme: 'light', sidebar: {
        home: true, recent: true, artists: true, albums: true, songs: true, genres: true, playlists: true
      } };
      const tracks = Array.from({ length: 100 }, (_, index) => ({
        id: index + 1, libId: 'test', relpath: `${index}.mp3`, title: index === 0 ? 'Hello, WORLD! (Live)' : `Song ${String(index).padStart(3, '0')}`,
        artist: 'An Artist', album: 'An Album', genre: `Genre ${index % 30}`, duration: 180, tracknum: index + 1
      }));
      const playlists = [{ libId: 'test', id: 'one', name: 'Playlist One', count: tracks.length, arts: [] },
        { libId: 'test', id: 'two', name: 'Playlist Two', count: 0, arts: [] }];
      window.hy = { platform: 'win32', win: {}, on: () => () => {}, invoke: async (channel, payload) => {
        window.testCalls.push({ channel, payload });
        if (channel === 'settings:get') return settings;
        if (channel === 'settings:set') { await new Promise(resolve => setTimeout(resolve, 60)); settings = { ...settings, ...payload }; return settings; }
        if (channel === 'lib:list') return [{ id: 'test', name: 'Test', connected: true }];
        if (channel === 'tracks:all') return tracks;
        if (channel === 'pl:list') return playlists;
        if (channel === 'pl:tracks') return tracks.map((track, index) => ({ ...track, plIndex: index }));
        if (channel === 'track:detail') return tracks.find(track => track.id === payload.id);
        return [];
      } };
    });
    const url = `${server.resolvedUrls.local[0]}__checks.html`;
    await page.goto(url);
    await page.waitForSelector('.vlist .row');
    await page.getByTitle('Volume', { exact: true }).click();
    await page.waitForSelector('.vol-pop');
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => document.querySelector('.vol-pop .vol-num')?.textContent === '98');
    assert.equal(await page.evaluate(() => Number(localStorage.getItem('hy-volume'))), 0.98);
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => document.querySelector('.vol-pop .vol-num')?.textContent === '100');
    await page.mouse.wheel(0, -100);
    assert.equal(await page.locator('.vol-pop input').inputValue(), '1');
    await page.getByTitle('Volume', { exact: true }).click();
    await page.waitForTimeout(200);
    await page.mouse.wheel(0, 100);
    assert.equal(await page.evaluate(() => Number(localStorage.getItem('hy-volume'))), 1);
    await page.getByTitle('Settings', { exact: true }).click();
    await page.getByLabel('Combine volume & equalizer into one button').click();
    await page.waitForSelector('.knob-button');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByTitle('Volume & Equalizer', { exact: true }).click();
    await page.waitForSelector('.eqv-row');
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => document.querySelector('.eqv-row .vol-num')?.textContent === '98');
    await page.getByTitle('Volume & Equalizer', { exact: true }).click();
    console.log('PASS wheel changes volume in split and merged popups, persists it, clamps it, and stops on close');
    const search = page.locator('.side-search input');
    for (const query of ['HELLOWORLDLIVE', 'hello world live', 'Hello-World! (Live)']) {
      await search.fill(query);
      await page.waitForFunction(() => document.querySelectorAll('.vlist .row').length === 1);
      assert.match(await page.locator('.vlist .row').innerText(), /Hello, WORLD/);
    }
    await search.fill('');
    await page.waitForFunction(() => document.querySelectorAll('.vlist .row').length > 5);
    console.log('PASS search ignores case, punctuation, and spaces');

    for (const size of [{ width: 1280, height: 800 }, { width: 1000, height: 650 }]) {
      await page.setViewportSize(size);
      await page.locator('.vlist').evaluate(element => { element.scrollTop = element.scrollHeight; });
      await page.waitForTimeout(80);
      const clearance = await page.locator('.vlist').evaluate(element => {
        const wrap = element.parentElement.getBoundingClientRect();
        const track = element.parentElement.querySelector('.osb-track').getBoundingClientRect();
        const thumb = element.parentElement.querySelector('.osb-thumb').getBoundingClientRect();
        return { gap: wrap.bottom - track.bottom, overflow: thumb.bottom - track.bottom };
      });
      assert(clearance.gap >= 5, JSON.stringify(clearance));
      assert(clearance.overflow <= 0.5, JSON.stringify(clearance));
    }
    console.log('PASS scrollbar stays inset at the bottom at two window sizes');

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByTitle('Show in sidebar').click();
    assert.equal(await page.locator('.side-pop').evaluate(element => element.parentElement === document.body), true);
    for (const label of ['Artists', 'Albums', 'Songs']) {
      await page.locator('.side-pop label').filter({ hasText: label }).click();
      assert.equal(await page.locator(`.side-item[title="${label}"]`).count(), 0);
      assert.equal(await page.locator('.side-pop').isVisible(), true);
    }
    await page.waitForTimeout(250);
    const sidebarCalls = await page.evaluate(() => window.testCalls.filter(call => call.channel === 'settings:set'));
    assert.equal(sidebarCalls.at(-1).payload.sidebar.artists, false);
    assert.equal(sidebarCalls.at(-1).payload.sidebar.albums, false);
    assert.equal(sidebarCalls.at(-1).payload.sidebar.songs, false);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.side-pop').count(), 0);
    console.log('PASS library menu remains visible, hidden rows are removed, and rapid changes persist');

    await page.getByTitle('Playlist One', { exact: true }).click();
    await page.waitForSelector('.vlist .row');
    const source = await page.locator('.vlist .row').nth(1).boundingBox();
    const x = source.x + 90;
    const y = source.y + 20;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y + 10);
    await page.waitForSelector('.song-drag-preview');
    const before = await page.locator('.vlist').evaluate(element => element.scrollTop);
    await page.mouse.wheel(0, 1100);
    await page.waitForTimeout(80);
    const after = await page.locator('.vlist').evaluate(element => element.scrollTop);
    assert(after > before + 500, `${before} -> ${after}`);
    await page.mouse.up();
    await page.waitForFunction(() => window.testCalls.some(call => call.channel === 'pl:reorder'));
    const reordered = await page.evaluate(() => window.testCalls.find(call => call.channel === 'pl:reorder').payload);
    assert.deepEqual(reordered.from, [1]);
    assert(reordered.to > 15, JSON.stringify(reordered));
    assert.equal(await page.locator('.song-drag-preview').count(), 0);
    console.log('PASS wheel scrolls while holding a song and drop uses the scrolled destination');

    await page.locator('.vlist').evaluate(element => { element.scrollTop = 0; });
    await page.waitForFunction(() => document.querySelector('.vlist .row')?.textContent.includes('Hello, WORLD'));
    const secondSource = await page.locator('.vlist .row').nth(1).boundingBox();
    const playlistTarget = await page.getByTitle('Playlist Two', { exact: true }).boundingBox();
    await page.mouse.move(secondSource.x + 90, secondSource.y + 20);
    await page.mouse.down();
    await page.mouse.move(playlistTarget.x + 30, playlistTarget.y + 12, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(() => window.testCalls.some(call => call.channel === 'pl:addTracks'));
    assert.equal((await page.evaluate(() => window.testCalls.find(call => call.channel === 'pl:addTracks').payload)).plId, 'two');
    console.log('PASS pointer reordering retains sidebar playlist drops');

    const reorderCount = await page.evaluate(() => window.testCalls.filter(call => call.channel === 'pl:reorder').length);
    const cancelSource = await page.locator('.vlist .row').nth(1).boundingBox();
    await page.mouse.move(cancelSource.x + 90, cancelSource.y + 20);
    await page.mouse.down();
    await page.mouse.move(cancelSource.x + 100, cancelSource.y + 30);
    await page.waitForSelector('.song-drag-preview');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await page.locator('.song-drag-preview').count(), 0);
    assert.equal(await page.evaluate(() => window.testCalls.filter(call => call.channel === 'pl:reorder').length), reorderCount);
    console.log('PASS Escape cancels a reorder without changing the playlist');

    await page.goto(`${url}?genre`);
    await page.locator('.genre-toggle').click();
    await page.waitForSelector('.genre-options');
    assert.equal(await page.locator('.genre-options').getAttribute('data-direction'), 'up');
    assert.equal(await page.locator('.genre-toggle .points-up').count(), 1);
    const centers = await page.locator('.genre-input').evaluate(element => {
      const input = element.querySelector('input').getBoundingClientRect();
      const arrow = element.querySelector('svg').getBoundingClientRect();
      return Math.abs((input.top + input.bottom - arrow.top - arrow.bottom) / 2);
    });
    assert(centers <= 0.5, String(centers));
    await page.locator('#genre-fixture').evaluate(element => { element.style.top = '40px'; });
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.waitForFunction(() => document.querySelector('.genre-options')?.dataset.direction === 'down');
    assert.equal(await page.locator('.genre-toggle .points-up').count(), 0);
    await page.getByRole('option', { name: 'Genre 12', exact: true }).click();
    assert.equal(await page.getByRole('combobox').inputValue(), 'Genre 12');
    await page.getByRole('combobox').fill('new genre');
    assert.equal(await page.getByRole('combobox').inputValue(), 'new genre');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('combobox').inputValue(), 'Genre 29');
    console.log('PASS genre arrow is centered, follows dropdown placement, and accepts custom text');

    assert.deepEqual(errors, []);
    assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'))).description, '');
    console.log('PASS no renderer errors; installer description is blank');
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
