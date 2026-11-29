// Serve either the plain ES modules or the exact directory shipped in the app.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { verifyPictureBooks } from './books.mjs';
import { verifyAdaptiveSample } from './adaptive.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fixture = process.argv.includes('--release-fixture');
const packed = fixture || process.argv.includes('--packed');
const lightweight = fixture ? process.argv.includes('--lightweight') : packed;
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
    window.spokenLanguages = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel() {},
        speak(utterance) {
          window.spoken.push(utterance.text);
          window.spokenLanguages.push(utterance.lang);
        },
      },
    });
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
  });
  if (lightweight)
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : get.call(this, type, ...args);
      };
    });
  const url = `http://127.0.0.1:${port}/`;
  if (!fixture && !process.argv.includes('--course')) {
    const boot = await browser.newPage({
      viewport: packed ? { width: 844, height: 390 } : { width: 320, height: 568 }, reducedMotion: 'reduce',
    });
    try {
      let releaseCss;
      const cssGate = new Promise(resolve => { releaseCss = resolve; });
      await boot.route('**/*.css', async route => { await cssGate; await route.continue(); });
      let releaseCatalog;
      const catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
      await boot.route('**/assets/levels.json', async route => {
        await catalogGate;
        await route.fulfill({ status: 503, body: 'offline' });
      }, { times: 1 });
      await boot.goto(url, { waitUntil: 'commit' });
      const welcome = boot.locator('.welcome');
      await welcome.locator('h1').waitFor();
      const view = await welcome.evaluate(el => {
        const title = el.querySelector('h1').getBoundingClientRect();
        const status = el.querySelector('[role=status]').getBoundingClientRect();
        return { fits: title.width > 80 && title.top >= 0 && status.bottom <= innerHeight,
          painted: getComputedStyle(el).backgroundImage !== 'none',
          motion: getComputedStyle(el.querySelector('.welcome-lights i')).animationName };
      });
      assert.deepEqual(view, { fits: true, painted: true, motion: 'none' });
      assert.ok(await welcome.getByRole('link', { name: '重新打开' }).isHidden());
      if (await welcome.locator('.welcome-art').count()) await welcome.locator('.welcome-art.ready').waitFor();
      releaseCss();
      releaseCatalog();
      await welcome.getByRole('link', { name: '重新打开' }).click();
      await boot.locator('.adventure-map').waitFor();
      assert.equal(await welcome.count(), 0);
    } finally { await boot.close(); }
  }
  await page.goto(url);
  const button = (action, value) =>
    page
      .locator(
        `button[data-action="${action}"]${value === undefined ? '' : `[data-value="${value}"]`}`,
      )
      .first();
  const tap = (action, value) => button(action, value).tap();
  const course = process.argv.indexOf('--course');
  if (course !== -1) {
    const { verifyLevels } = await import('./levels.mjs');
    await verifyLevels(page, button, tap, process.argv[course + 1], process.argv[course + 2]);
    assert.deepEqual(errors, []);
  } else if (fixture) {
    assert.equal(await page.title(), '星图 <出发>');
    await page.getByRole('button', { name: '航天员汉字' }).waitFor();
    await tap('menu');
    await page.getByRole('heading', { name: '空间站' }).waitFor();
    await tap('collection');
    await page.getByRole('heading', { name: '航行日志' }).waitFor();
    await tap('map');
    await tap('play', 'T-001');
    if (!lightweight) await page.locator('.arena-world.live').waitFor();
    await tap('begin');
    await tap('object', 'stone_shan');
    await tap('drop');
    await page.getByText('敌盾 2/2').waitFor();
    await page.locator('[data-action="answer"]:not([data-value="山"])').first().tap();
    await tap('answer', '山');
    await page.getByText('第 2 击 · 着陆').waitFor();
    await page.getByText('航天员 · 轨道形态').waitFor();
    assert.equal(await page.locator('[data-fx="battle-rings-1"] stop').first().getAttribute('stop-color'), '#123456');
    await tap('answer', '山');
    await page.getByRole('heading', { name: '抵达轨道' }).waitFor();
    assert.equal(await page.evaluate(() => window.spoken.at(-1)), '准备着陆');
    await tap('finish');
    await page.getByText('S 级 · 格挡 1 次').waitFor();
    await page.getByRole('heading', { name: '任务达成' }).waitFor();
    await page.reload();
    const records = await page.evaluate(() => JSON.parse(localStorage.getItem('bay-guardian.v1')).records);
    assert.equal(records['T-001'].lastTier, 'S');
    assert.deepEqual(errors, []);
    console.log(`独立 IP 离线包 ${lightweight ? '轻量' : 'WebGL'} 两击、变身、评级和重载通过`);
  } else {
    await tap('chapters');
    assert.equal(await page.locator('dialog [data-action=chap]').count(), 20);
    const fits = () => page.locator('dialog').evaluate((el) =>
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
    assert.ok(await fits(), '章节网格在一屏内完整显示');
    await tap('chap', '20');
    await button('select', 'T-200').waitFor();
    await tap('menu');
    assert.ok(await fits(), '基地完整显示');
    await tap('sound');
    assert.equal(await button('sound').getAttribute('aria-pressed'), 'false');
    await tap('sound');
    await tap('levels');
    await tap('chapters');
    await tap('chap', '1');
    await tap('map');
    await tap('play', 'T-001');
    if (!packed) {
      await page.locator('.arena-world.live').waitFor();
      const arena = await readFile(new URL('../../game/src/arena.js', import.meta.url));
      const version = createHash('sha256').update(arena).digest('hex').slice(0, 16);
      const arenaRequests = await page.evaluate(() => performance.getEntriesByType('resource')
        .map(({ name }) => new URL(name))
        .filter(({ pathname }) => pathname.endsWith('/src/arena.js'))
        .map(({ search }) => search));
      assert.deepEqual(arenaRequests, [`?v=${version}`], '试玩加载与当前内容一致的战场模块');
    }
    await tap('trace');
    const sheet = page.locator('canvas[aria-label="笔顺描画区"]');
    await sheet.scrollIntoViewIfNeeded();
    const box = await sheet.boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.15);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.73, { steps: 5 });
    await page.mouse.up();
    await page.getByText('从圆点起笔，第 2 / 3 笔').waitFor();
    await tap('trace-mode');
    await page.locator('canvas[aria-label="自由描画区"]').waitFor();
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
    const shield = page.locator('.enemy-meter');
    await shield.getByText('敌盾 3/3', { exact: true }).waitFor();
    assert.equal(await shield.locator('.lit').count(), 3);
    await wrong.tap();
    assert.equal(await shield.locator('.lit').count(), 3);
    await tap('review');
    await tap('begin');
    for (const remaining of [2, 1, 0]) {
      await tap('answer', '山');
      await shield.getByText(`敌盾 ${remaining}/3`, { exact: true }).waitFor();
      assert.equal(await shield.locator('.lit').count(), remaining);
      if (remaining === 1) {
        const line = '高高的山峰，可以用两个字来说。第一个字是“高”，第二个字是什么呢？';
        assert.match(await page.locator('.round-line h2').innerText(), /高 □/);
        const heard = () => page.evaluate(words => window.spoken.filter(text => text === words).length, line);
        assert.equal(await heard(), 1, '自动播放口头问法');
        await tap('listen');
        assert.equal(await heard(), 2, '听题立即重播同一句');
      }
    }
    await tap('finish');
    await page.getByText('A 级 · 格挡 1 次').waitFor();
    const returnButton = page.getByRole('button', { name: '回到地图', exact: true });
    const contrast = await returnButton.evaluate(el => {
      const luminance = rgb => rgb.match(/\d+/g).slice(0, 3).map(Number).reduce((sum, value, i) => {
        const v = value / 255;
        return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      }, 0);
      const style = getComputedStyle(el);
      const [lo, hi] = [style.color, style.backgroundColor].map(luminance).sort((a,b) => a-b);
      return (hi + 0.05) / (lo + 0.05);
    });
    assert.ok(contrast >= 4.5, '结算页返回按钮文字清晰');
    await returnButton.tap();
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
    await verifyAdaptiveSample(browser, page.url());
    await verifyPictureBooks(browser, page.url());
    console.log(
      `${packed ? '离线包轻量战场' : '源码 WebGL 战场'} 触屏通关、复习、家长门禁和重载通过`,
    );
  }
} finally {
  await browser?.close();
  server.kill();
}
