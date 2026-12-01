import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { observePlayback, sceneAudio } from './adaptive.mjs';

export async function verifyRectification(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url());
  });
  const control = (action, value) => page.locator(
    `button[data-action="${action}"]${value === undefined ? '' : `[data-value="${value}"]`}`,
  ).first();
  const tap = (action, value) => control(action, value).tap();
  const pilotLock = page.locator('[data-choice-wait]');
  const won = page.locator('.scene-quest[data-won=true]');
  const parent = async () => {
    await tap('parent');
    const [a, b] = (await page.locator('dialog label').innerText()).match(/\d+/g).map(Number);
    await page.locator('dialog input').fill(String(a * b));
    await page.locator('dialog input').press('Enter');
  };
  const launch = async id => { await tap('select', id); await tap('play', id); };
  const leave = async () => { await tap('back'); await tap('leave'); };
  try {
    await page.addInitScript(observePlayback);
    await page.addInitScript(() => {
      const key = 'bay-guardian.v1';
      if (localStorage.getItem(key)) return;
      const records = Object.fromEntries(['T-002', 'T-004', 'T-008', 'Z-002', 'G-007'].map(
        id => [id, { cleared: true, best: 'independent' }],
      ));
      records['T-007'] = { cleared: false };
      records['Z-006'] = { cleared: false };
      localStorage.setItem(key, JSON.stringify({ version: 1, records, dailyCap: 0 }));
    });
    let unblockFire;
    const fire = new Promise(resolve => { unblockFire = resolve; });
    // Simulate a slow distractor image on a fresh browser. No extra scroll/tap may be needed.
    await page.route('**/art/learning/fire.png', async route => { await fire; await route.continue(); });
    await page.goto(url);
    await tap('play', 'T-001');
    const styles = await page.locator('link[rel="stylesheet"]').evaluateAll(links =>
      links.map(link => link.href).filter(href => /\/(home|scenes)\.css\b/.test(href)));
    assert.equal(styles.length, 2);
    for (const href of styles) {
      const response = await page.request.get(href);
      assert.ok(response.ok());
      const digest = createHash('sha256').update(await response.body()).digest('hex').slice(0, 16);
      assert.equal(new URL(href).searchParams.get('v'), digest);
    }
    assert.equal(await page.locator('.mountain-discovery').count(), 0);
    unblockFire();
    await page.locator('.mountain-discovery img.stone-picture').waitFor();
    const titleCenter = () => page.locator('.quest-bar h1').evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.x + r.width / 2;
    });
    const center = await titleCenter();
    await tap('discover');
    assert.equal(await page.locator('.relic-socket .stone-picture, .relic-socket .inscription-glyph b').count(), 0);
    const stones = page.locator('.glyph-stone .stone-picture');
    assert.equal(await stones.count(), 3);
    assert.equal(await stones.evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0)), true);
    await tap('object', 'stone_shan');
    await tap('drop', 'goal');
    await won.waitFor();
    assert.ok(Math.abs(await titleCenter() - center) < 1);
    await page.locator('.quest-footer [data-action=map]').tap();

    await launch('T-003');
    const wild = page.locator('.wild-field');
    await wild.waitFor();
    assert.equal(await wild.locator('.signal-mark').count(), 0);
    await tap('object', 'btn_niao');
    await pilotLock.waitFor();
    await control('object', 'btn_tian').evaluate(btn => btn.click());
    assert.equal(await wild.locator('[data-choice-dimmed]').count(), 1);
    assert.equal(await wild.locator('[data-choice-highlight]').count(), 0);
    await pilotLock.waitFor({ state: 'detached' });
    await tap('object', 'btn_yun');
    await pilotLock.waitFor();
    assert.equal(await wild.locator('[data-choice-dimmed]').count(), 2);
    assert.equal(await control('object', 'btn_fei').getAttribute('data-choice-highlight'), '');
    await pilotLock.waitFor({ state: 'detached' });
    const cardStyle = id => control('object', id).evaluate(card => ({
      opacity: Number(getComputedStyle(card).opacity),
      filter: getComputedStyle(card).filter,
      fill: getComputedStyle(card.querySelector('b')).backgroundColor,
    }));
    const untouched = await cardStyle('btn_tian');
    for (const id of ['btn_niao', 'btn_yun']) {
      const dimmed = await cardStyle(id);
      assert.equal(dimmed.opacity, .45);
      assert.equal(dimmed.filter, 'saturate(0.35)');
      assert.notEqual(dimmed.fill, untouched.fill);
      assert.ok(await control('object', id).isDisabled());
    }
    assert.equal(untouched.opacity, 1);
    await tap('object', 'btn_fei');
    await won.waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('bay-guardian.v1')).records['T-003'].best), 'prompted');
    await page.locator('.quest-footer [data-action=map]').tap();
    await launch('T-003');
    await tap('hint');
    assert.equal(await wild.locator('.signal-mark').count(), 4);
    await leave();

    await launch('T-005');
    await page.locator('.mini-stock').waitFor();
    assert.equal(await page.locator('.mini-order, .mini-stock .mini-piece > span').count(), 0);
    assert.match(await page.locator('.scene-quest').getAttribute('style'), /kitchen\.webp/);
    await tap('mini-object', 'mountain');
    await tap('mini-object', 'fire');
    await won.waitFor();
    assert.equal(await page.locator('.mini-intro').count(), 0);
    await page.locator('.quest-footer [data-action=map]').tap();

    for (const [width, height] of [[320, 568], [390, 844], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await tap('menu');
      await tap('base-tab', 'collection');
      const tabs = await page.locator('.base-tabs').elementHandle();
      const measure = () => page.locator('dialog').evaluate(el => {
        const position = el.getBoundingClientRect();
        const tabPosition = el.querySelector('.base-tabs').getBoundingClientRect();
        const cards = el.querySelector('.base-cards');
        return {
          top: position.top, height: position.height, tabsTop: tabPosition.top,
          cardsHeight: cards.clientHeight, outsideScroll: el.scrollHeight > el.clientHeight,
        };
      });
      const before = await measure();
      assert.equal(before.outsideScroll, false);
      assert.ok(before.cardsHeight > 100);
      await page.waitForFunction(() => [...document.querySelectorAll('.base-cards .reward img')].every(img => img.complete && img.naturalWidth > 0));
      for (const tab of ['books', 'challenges', 'collection']) {
        await tap('base-tab', tab);
        assert.deepEqual(await measure(), before, `${width}×${height} ${tab}`);
        assert.ok(await tabs.evaluate(el => el.isConnected));
      }
      await tap('cancel');
    }
    await page.setViewportSize({ width: 390, height: 844 });

    assert.equal(await control('select', 'T-007').getAttribute('aria-disabled'), 'true');
    await parent();
    await page.locator('.report article').filter({ hasText: 'T-007' }).getByText('曾进入 · 当前未解锁').waitFor();
    await page.locator('.report article').filter({ hasText: 'Z-006' }).getByText('Z-006 · 果园合果子').waitFor();
    assert.equal(await control('fading').getAttribute('aria-pressed'), 'true');
    await tap('fading');
    await tap('parent-tab', 'handbook');
    assert.match(await page.locator('[data-handbook=track] option:checked').innerText(), /汉字/);
    await page.locator('[data-handbook=track]').selectOption('math');
    await page.locator('.handbook-entries').getByText('Z-006 · 果园合果子', { exact: true }).waitFor();
    await tap('map');
    await page.reload();
    await launch('T-003');
    assert.equal(await wild.locator('.signal-mark').count(), 4);
    await leave();
    await parent();
    assert.equal(await control('fading').getAttribute('aria-pressed'), 'false');
    await tap('fading');
    await tap('map');

    await tap('track', 'math');
    await tap('select', 'Z-003');
    const math = await sceneAudio(page, 'Z-003');
    assert.equal(await page.locator('.home-speech span').innerText(), math.scene.prompt);
    assert.equal(await page.locator('.home-preview p').innerText(), math.scene.prompt);
    await math.hear(math.scene.prompt, () => tap('home-listen'));
    await tap('play', 'Z-003');
    assert.equal(await page.locator('.apple-cluster i').count(), 8);
    await tap('object', 'car_left');
    await won.waitFor();
    await page.locator('.quest-footer [data-action=map]').tap();

    await tap('track', 'pinyin');
    await launch('G-008');
    await tap('begin');
    assert.equal(await page.locator('.practice-board .choice').count(), 2);
    for (let i = 0; i < 2; i++) {
      await tap('object', 'u');
      await pilotLock.waitFor();
      assert.equal(await page.locator('.practice-board .choice:enabled').count(), 2);
      await pilotLock.waitFor({ state: 'detached' });
    }
    assert.equal(await control('object', 'ü').getAttribute('data-choice-highlight'), '');
    await tap('object', 'ü');
    await page.locator('.tone-pad').waitFor();
    await leave();

    await tap('track', 'chinese');
    await launch('T-009');
    assert.equal(await control('support').count(), 0);
    await tap('object', '手');
    await won.waitFor();
    assert.deepEqual(errors, []);
    console.log('五关灰度、慢图首帧、旧日志、关名与文案、稳定布局、T-009 测试进度通过');
  } finally {
    await page.close();
  }
}
