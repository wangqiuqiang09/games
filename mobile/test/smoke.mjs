// Serve either the plain ES modules or the exact directory shipped in the app.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { verifyHome } from './home.mjs';
import { verifyRectification } from './rectification.mjs';
import { verifyPictureBooks } from './books.mjs';
import { verifyMiniChapter } from './minigames.mjs';
import { observePlayback, sceneAudio, verifyAdaptiveSample } from './adaptive.mjs';
import { selectTheme } from '../../game/src/themes.js';
import { startSession } from '../../game/src/session.js';
import { battleRounds } from '../../game/src/battle.js';
import { gameClip, lessonSpeech, openingLine, practiceLine, roundLine, teachingLine } from '../../game/src/narration.js';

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
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ['--enable-unsafe-swiftshader'],
  });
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
  await page.addInitScript(observePlayback);
  await page.addInitScript(() => {
    window.spoken = [];
    window.spokenLanguages = [];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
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
  if (process.argv.includes('--chapter-minis')) {
    await verifyMiniChapter(browser, url, Number(process.argv[process.argv.indexOf('--chapter-minis') + 1]));
    process.argv.push('--minis-only');
  }
  if (process.argv.includes('--qa-batch2')) {
    await verifyRectification(browser, url);
    process.argv.push('--minis-only');
  }
  if (process.argv.includes('--home-only')) {
    await verifyHome(browser, url);
    process.argv.push('--minis-only');
  }
  if (!process.argv.includes('--minis-only')) {
  if (!fixture && !process.argv.includes('--course')) {
    const boot = await browser.newPage({
      viewport: packed ? { width: 844, height: 390 } : { width: 320, height: 568 }, reducedMotion: 'reduce',
    });
    try {
      let releaseCss;
      const cssGate = new Promise(resolve => { releaseCss = resolve; });
      await boot.route(/\.css(?:\?|$)/, async route => { await cssGate; await route.continue(); });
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
    await verifyHome(browser, url);
    await verifyRectification(browser, url);
    await page.addInitScript(() => {
      if (localStorage.getItem('bay-guardian.v1')) return;
      localStorage.setItem('bay-guardian.v1', JSON.stringify({
        version: 1, dailyCap: 0, records: { 'T-010': { cleared: true }, 'Z-001': { cleared: true } },
      }));
    });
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
    await page.getByRole('heading', { name: '航行日志' }).waitFor();
    await tap('cancel');
    await tap('play', 'T-001');
    if (!lightweight) await page.locator('.arena-world.live').waitFor();
    await tap('begin');
    await tap('object', 'stone_shan');
    await tap('drop');
    await page.getByText('敌盾 2/2').waitFor();
    await page.locator('[data-action="answer"]:not([data-value="山"])').first().tap();
    await tap('answer', '山');
    await tap('cast-steady');
    await page.getByText('第 2 击 · 着陆').waitFor();
    await page.getByText('航天员 · 轨道形态').waitFor();
    assert.equal(await page.locator('[data-fx="battle-rings-1"] stop').first().getAttribute('stop-color'), '#123456');
    await tap('answer', '山');
    await tap('cast-steady');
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
    assert.equal(await page.locator('dialog [data-action=chap]').count(), 2);
    const fits = () => page.locator('dialog').evaluate((el) =>
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
    assert.ok(await fits(), '章节网格在一屏内完整显示');
    assert.match(await page.locator('.chapter-locked').innerText(), /第三章/);
    await tap('chap', '2');
    await button('select', 'T-011').waitFor();
    await tap('menu');
    assert.ok(await fits(), '基地完整显示');
    await tap('sound');
    assert.equal(await button('sound').getAttribute('aria-pressed'), 'false');
    await tap('sound');
    await tap('cancel');
    await tap('chapters');
    await tap('chap', '1');
    await tap('play', 'T-001');
    await page.locator('.scene-quest[data-kind=inscription]').waitFor();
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
    await tap('discover');
    await tap('listen');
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
    await page.locator('.scene-quest[data-won="true"]').waitFor();
    assert.equal(await button('answer').count(),0);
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
    await tap('chapters'); await tap('chap', '2');
    await page.evaluate(() => { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined }); });
    const assets = packed ? '../dist/assets/' : '../../game/assets/';
    const [data, art] = await Promise.all(['levels', 'art-index'].map(async name =>
      JSON.parse(await readFile(new URL(`${assets}${name}.json`, import.meta.url)))));
    const catalog = selectTheme({ data, art }, data.default_theme);
    const track = catalog.subjects.chinese, glyph = track.levels.find(l => l.level_id === 'T-011');
    const session = startSession(glyph, catalog.battle), task = session.task;
    async function hear({ text, lang = 'zh-CN' }, play) {
      const clip = gameClip(catalog, lang, lessonSpeech(text, lang), track.actor.voice_id);
      assert.ok(clip, `T-011 缺少离线台词 ${text}`);
      const since = await page.evaluate(() => window.played.length);
      await play();
      await page.waitForFunction(([n, path]) => window.played.slice(n).includes(path), [since, new URL(clip, url).pathname]);
    }
    await hear({ text: openingLine(catalog, glyph) }, () => tap('play','T-011'));
    await hear(teachingLine(catalog, session), () => tap('listen'));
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
    await hear(practiceLine(catalog, session), () => tap('begin'));
    if (task.kind==='place') { await tap('object',task.target.id); await tap('drop'); }
    else if (task.kind==='pick') await tap('object',task.target.id);
    else for (const stage of task.stages) for (const word of stage.order) await tap('object',word);
    const rounds=battleRounds(glyph,task,'A');
    const shield=page.locator('.enemy-meter');
    await shield.getByText('敌盾 3/3',{exact:true}).waitFor();
    await page.locator('[data-action=answer]').filter({hasNotText:rounds[0].answer}).first().tap();
    await tap('review'); await tap('begin');
    for (const [i,r] of rounds.entries()) {
      await hear(roundLine(catalog, r), () => tap('listen'));
      if (i === 1) { await tap('star-clue'); assert.ok(await button('answer', r.answer).evaluate(el => el.classList.contains('guided'))); }
      await tap('answer', r.answer);
      if (i === 0) {
        await tap('back');
        assert.equal(await page.locator('.light-orb').evaluate(el => getComputedStyle(el).animationPlayState), 'paused');
        await tap('cancel');
        const positionOrb = (center) => page.locator('.light-orb').evaluate((el, center) => {
          const animation = el.getAnimations()[0];
          animation.pause();
          const target = parseFloat(getComputedStyle(el).getPropertyValue('--gate-center')) / 100;
          animation.currentTime = animation.effect.getTiming().duration * (center ? target : 0);
        }, center);
        await positionOrb(false); await tap('catch-light');
        await page.getByText('再来一次，等光点进金圈').waitFor();
        await shield.getByText('敌盾 3/3', { exact: true }).waitFor();
        await positionOrb(true); await tap('catch-light');
      } else if (i === 1) await tap('cast-steady');
      else {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await button('catch-light').press('Enter');
      }
      await shield.getByText(`敌盾 ${2-i}/3`,{exact:true}).waitFor();
    }
    await page.getByText('★ 星光追击 ×1').waitFor();
    await tap('finish'); await page.getByText('A 级 · 格挡 1 次').waitFor();
    assert.equal(await page.locator('.star-volley i').count(), 1);
    assert.equal(await page.locator('#notice').textContent(), '');
    await tap('map');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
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
    assert.equal(progress.records['T-001'].lastTier, undefined);
    assert.equal(progress.records['T-001'].best, 'independent');
    assert.equal(progress.records['T-011'].lastTier, 'A');
    assert.equal(progress.theme, 'forest_squad_v1');
    await tap('track', 'math');
    await tap('select', 'Z-002');
    const balloonVoice = await sceneAudio(page, 'Z-002');
    const intro = '热气球要起飞了，请帮我装上四颗发光橡果！';
    await balloonVoice.hear(intro, () => tap('play', 'Z-002'));
    await page.getByText(intro, { exact: true }).waitFor();
    await page.locator('.air-balloon').waitFor();
    const supplySide = () => page.locator('.quest-field').evaluate(field => {
      const pile = field.querySelector('.ground-pile').getBoundingClientRect();
      const dock = field.querySelector('.cargo-dock').getBoundingClientRect();
      return innerWidth > innerHeight ? Math.sign(pile.left - dock.left) : Math.sign(pile.top - dock.top);
    });
    const balloonSupplySide = await supplySide();
    for (let i=1;i<=5;i++) { await tap('object', `stone_${i}`); await tap('drop','goal'); }
    await tap('check'); assert.equal(await page.locator('.stored.excess').count(),1);
    await tap('object','stone_5'); await tap('check');
    await tap('transfer','Z-002'); await page.locator('.power-house').waitFor();
    assert.equal(await supplySide(), -balloonSupplySide);
    for (let i=2;i<=5;i++) { await tap('object',`stone_${i}`); await tap('drop','goal'); }
    await tap('check'); await page.locator('.scene-quest[data-won="true"]').waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bay-guardian.v1')).records['Z-002'].best),'transfer');
    assert.deepEqual(errors, []);
    await verifyAdaptiveSample(browser, page.url());
    await verifyPictureBooks(browser, page.url());
    console.log(
      `${packed ? '离线包轻量战场' : '源码 WebGL 战场'} 触屏通关、复习、家长门禁和重载通过`,
    );
  }
  }
} finally {
  await browser?.close();
  server.kill();
}
