// Serve either the plain ES modules or the exact directory shipped in the app.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('../../', import.meta.url));
const packed = process.argv.includes('--packed');
const server = spawn(
  'python3',
  [
    '-u',
    '-m',
    'http.server',
    '0',
    '--bind',
    '127.0.0.1',
    '--directory',
    packed ? 'mobile/dist' : 'game',
  ],
  { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] },
);
let browser;
try {
  const lines = createInterface({ input: server.stdout });
  const { value } = await lines[Symbol.asyncIterator]().next();
  const port = value?.match(/port (\d+)/)?.[1];
  assert.ok(port, 'static server started');
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({
    viewport: packed
      ? { width: 844, height: 390 }
      : { width: 390, height: 844 },
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
  });
  await page.addInitScript(() => {
    window.spoken = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel() {},
        speak(utterance) {
          window.spoken.push(utterance.text);
        },
      },
    });
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
  });
  if (packed)
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : get.call(this, type, ...args);
      };
    });
  await page.goto(`http://127.0.0.1:${port}/`);
  const button = (action, value) =>
    page
      .locator(
        `button[data-action="${action}"]${value === undefined ? '' : `[data-value="${value}"]`}`,
      )
      .first();
  const tap = (action, value) => button(action, value).tap();
  await tap('play', 'T-001');
  if (!packed) await page.locator('.arena-world.live').waitFor();
  await tap('trace');
  await tap('begin');
  if (packed) {
    await tap('object', 'stone_shan');
    await tap('drop');
  } else {
    const cdp = await page.context().newCDPSession(page);
    const center = async (el) => {
      const r = await el.boundingBox();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    const start = await center(button('object', 'stone_shan'));
    const end = await center(button('drop'));
    for (const [type, points] of [
      ['touchStart', [start]],
      ['touchMove', [end]],
      ['touchEnd', []],
    ])
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await cdp.detach();
  }
  const wrong = page
    .locator('[data-action="answer"]:not([data-value="山"])')
    .first();
  await wrong.tap();
  await tap('review');
  await tap('begin');
  for (let i = 0; i < 3; i++) await tap('answer', '山');
  await tap('finish');
  await page.getByText('A 级 · 格挡 1 次').waitFor();
  await tap('map');
  await tap('menu');
  await tap('parent');
  const label = await page.locator('dialog label').innerText();
  const [a, b] = label.match(/\d+/g).map(Number);
  const input = page.locator('dialog input');
  await input.fill('0');
  await input.press('Enter');
  await page.getByText('请再算一次。').waitFor();
  await input.fill(String(a * b));
  await input.press('Enter');
  await tap('theme', 'forest_squad_v1');
  await page.reload();
  await page.getByRole('button', { name: '小狐狸阿橘汉字' }).waitFor();
  const progress = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('bay-guardian.v1')),
  );
  assert.equal(progress.records['T-001'].lastTier, 'A');
  assert.equal(progress.records['T-001'].best, 'prompted');
  assert.equal(progress.theme, 'forest_squad_v1');
  await tap('track', 'math');
  await tap('select', 'Z-002');
  await tap('play', 'Z-002');
  const intro = '小松鼠跳跳：热气球要起飞了，请帮我装上四颗发光橡果！';
  await page.getByText(intro, { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.spoken.at(-1)), intro);
  if (!packed) await page.locator('.arena-world.live').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    `${packed ? '离线包轻量战场' : '源码 WebGL 战场'} 触屏通关、复习、家长门禁和重载通过`,
  );
} finally {
  await browser?.close();
  server.kill();
}
