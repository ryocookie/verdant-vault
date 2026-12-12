// shots.mjs — takes The Verdant Vault's entry screenshots in a real
// Chromium, and can also play-test the game. Not part of the game;
// lives outside game/.
//
//   node tools/shots.mjs           take the four scene screenshots
//   node tools/shots.mjs --play    play-test: start, walk, click, pause
//
// Serves ../game over a local port, opens each shots.json query at
// 1280x720, waits for the game's window.__shotReady flag, and writes
// JPEGs into ../screenshots, shrinking quality until each is under
// the 256 KiB cap.

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(join(here, '..'));
const gameRoot = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');
const PORT = 8917;
const MAX_BYTES = 256 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function serve() {
  return new Promise((resolvePromise) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = resolve(join(gameRoot, normalize(pathname)));
      if (!file.startsWith(gameRoot + sep)) { res.writeHead(403).end(); return; }
      try {
        const body = readFileSync(file);
        res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404).end('not found');
      }
    });
    server.listen(PORT, () => resolvePromise(server));
  });
}

async function takeScreenshots(page) {
  const scenes = JSON.parse(readFileSync(join(repoRoot, 'shots.json'), 'utf8'));
  mkdirSync(shotsDir, { recursive: true });
  for (const { name, query } of scenes) {
    await page.goto(`http://localhost:${PORT}/${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 20000 });
    await page.waitForTimeout(150);
    let quality = 82;
    let buffer = await page.screenshot({ type: 'jpeg', quality });
    while (buffer.length > MAX_BYTES && quality > 40) {
      quality -= 10;
      buffer = await page.screenshot({ type: 'jpeg', quality });
    }
    writeFileSync(join(shotsDir, name), buffer);
    const info = await page.evaluate(() => ({
      state: window.__verdant.state,
      steps: window.__verdant.steps,
      seeds: window.__verdant.seeds,
      explored: window.__verdant.explored,
      level: window.__verdant.level,
    }));
    console.log(`${name}: ${buffer.length} bytes (jpeg q${quality}) ${JSON.stringify(info)}`);
    if (buffer.length > MAX_BYTES) throw new Error(`${name} still over the 256 KiB cap`);
  }
}

async function playTest(page) {
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto(`http://localhost:${PORT}/?seed=7`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__verdant && window.__verdant.state === 'title', null, { timeout: 10000 });
  console.log('play-test: title screen reached');

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__verdant.state === 'playing', null, { timeout: 5000 });
  const before = await page.evaluate(() => ({ steps: window.__verdant.steps, player: window.__verdant.player }));
  console.log(`play-test: started at ${JSON.stringify(before)}`);

  // Hold ArrowRight then ArrowDown (the start's east step is always open,
  // so the step counter must move).
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1100);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowDown');
  const afterKeys = await page.evaluate(() => ({ steps: window.__verdant.steps, player: window.__verdant.player, explored: window.__verdant.explored }));
  console.log(`play-test: after held keys ${JSON.stringify(afterKeys)}`);
  if (!(afterKeys.steps > before.steps)) throw new Error('held arrow keys did not increase steps');

  // Click a seen cell a few steps away and watch the player walk there.
  const target = await page.evaluate(() => window.__verdant.debug.findClickTarget());
  if (target === null) throw new Error('no click target found');
  console.log(`play-test: clicking cell (${target.cellX},${target.cellY}) at (${Math.round(target.x)},${Math.round(target.y)})`);
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(1600);
  const afterClick = await page.evaluate(() => ({ steps: window.__verdant.steps, player: window.__verdant.player }));
  console.log(`play-test: after click ${JSON.stringify(afterClick)}`);
  if (!(afterClick.steps > afterKeys.steps)) throw new Error('click-to-walk did not move the player');

  // Pause and resume with P.
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(120);
  const paused = await page.evaluate(() => window.__verdant.state);
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(120);
  const resumed = await page.evaluate(() => window.__verdant.state);
  console.log(`play-test: pause toggle ${paused} -> ${resumed}`);
  if (paused !== 'paused' || resumed !== 'playing') throw new Error('pause toggle failed');

  // The shot autopilot must be able to reach the gate through real rules.
  await page.goto(`http://localhost:${PORT}/?shot=clear&seed=7`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 20000 });
  const cleared = await page.evaluate(() => ({
    state: window.__verdant.state,
    cleared: window.__verdant.cleared,
    player: window.__verdant.player,
    gate: window.__verdant.gate,
    steps: window.__verdant.steps,
    explored: window.__verdant.explored,
  }));
  console.log(`play-test: autopilot clear scene ${JSON.stringify(cleared)}`);
  if (!cleared.cleared || cleared.player.x !== cleared.gate.x || cleared.player.y !== cleared.gate.y) {
    throw new Error('autopilot did not reach the gate');
  }

  console.log(`play-test: errors: ${errors.length ? errors.join(' | ') : 'none'}`);
  if (errors.length) throw new Error('console/page errors during play');
  console.log('play-test: PASS');
}

const server = await serve();
// Prefer a locally downloaded Chrome for Testing (tools/.chrome, or the
// shared riverlight tools copy), else the Playwright-managed browser.
const chromeCandidates = [
  join(here, '.chrome', 'chrome-linux64', 'chrome'),
  resolve(join(here, '..', '..', '..', 'riverlight', 'tools', '.chrome', 'chrome-linux64', 'chrome')),
];
const localChrome = chromeCandidates.find((path) => statSync(path, { throwIfNoEntry: false }));
const launchOptions = localChrome ? { executablePath: localChrome, args: ['--no-sandbox'] } : { args: ['--no-sandbox'] };
const browser = await chromium.launch(launchOptions);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  if (process.argv.includes('--play')) await playTest(page);
  else await takeScreenshots(page);
} finally {
  await browser.close();
  server.close();
}
