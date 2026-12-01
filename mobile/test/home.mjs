import assert from 'node:assert/strict';
import { observePlayback } from './adaptive.mjs';

export async function verifyHome(browser, url) {
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  const control = (action, value) => page.locator(
    `button[data-action="${action}"]${value === undefined ? '' : `[data-value="${value}"]`}`,
  );
  const tap = (action, value) => control(action, value).tap();
  try {
    await page.clock.setFixedTime(new Date(2026, 9, 1, 12));
    await page.addInitScript(observePlayback);
    await page.goto(url);
    for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1024, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.locator('.home-hero img').evaluate(img => img.decode());
      assert.equal(await page.locator('.home-route button').count(), 10);
      const fits = await page.locator('.guardian-home').evaluate(el => {
        const launch = el.querySelector('.home-launch').getBoundingClientRect();
        const toolbar = [...el.querySelectorAll('.home-toolbar button')].map(btn => btn.getBoundingClientRect());
        return el.scrollWidth <= el.clientWidth && launch.height >= 44 && launch.bottom <= innerHeight
          && toolbar.every(rect => rect.height >= 44 && rect.right <= innerWidth);
      });
      assert.ok(fits, `${width}×${height} 主操作须可见、可触`);
    }
    for (const [subject, hero, id] of [
      ['math', '赛罗', 'Z-001'], ['english', '特利迦', 'TR-001'],
      ['pinyin', '捷德', 'G-001'], ['chinese', '迪迦', 'T-001'],
    ]) {
      await tap('track', subject);
      await page.getByRole('img', { name: hero, exact: true }).locator('img').evaluate(img => img.decode());
      assert.equal(await control('play').getAttribute('data-value'), id);
    }
    await tap('home-listen');
    await page.waitForFunction(() => window.played.some(path => path.endsWith('.mp3')));
    assert.equal(await page.locator('.home-toolbar [data-action=books]').count(), 0);
    await tap('menu');
    assert.equal(await control('books').count(), 1);
    assert.equal(await control('battle').count(), 1);
    await tap('cancel');
    assert.equal(await control('select', 'T-002').getAttribute('aria-disabled'), 'true');
    await tap('chapters');
    assert.equal(await control('chap').count(), 1);
    assert.match(await page.locator('.chapter-locked').innerText(), /第二章/);
    await tap('cancel');

    async function playFirst() {
      await tap('select', 'T-001');
      await tap('play', 'T-001');
      await tap('discover');
      await tap('object', 'stone_shan');
      await tap('drop', 'goal');
      await page.locator('.scene-quest[data-won=true]').waitFor();
      await page.locator('.quest-footer').getByRole('button', { name: '回到地图', exact: true }).tap();
    }
    await playFirst();
    assert.equal(await control('select', 'T-002').getAttribute('aria-disabled'), 'false');
    assert.match(await control('select', 'T-001').getAttribute('aria-label'), /3颗星/);
    await playFirst();
    await playFirst();
    await page.getByRole('heading', { name: '今天守护得太棒啦！' }).waitFor();
    await tap('cancel');
    await tap('play', 'T-002');
    async function unlock() {
      const [a, b] = (await page.locator('dialog label').innerText()).match(/\d+/g).map(Number);
      await page.locator('dialog input').fill(String(a * b));
      await page.locator('dialog input').press('Enter');
    }
    await tap('allow-extra');
    await unlock();
    await page.getByText('3/4', { exact: true }).waitFor();
    await playFirst();
    await page.getByRole('heading', { name: '今天守护得太棒啦！' }).waitFor();
    await page.reload();
    await page.getByText('4/4', { exact: true }).waitFor();
    await page.clock.setFixedTime(new Date(2026, 9, 2, 12));
    await page.reload();
    await page.getByText('0/3', { exact: true }).waitFor();
    assert.equal(await control('play').getAttribute('data-value'), 'T-002');

    await page.evaluate(() => {
      const key = 'bay-guardian.v1';
      const data = JSON.parse(localStorage.getItem(key));
      data.records['T-005'] = { cleared: true, best: 'prompted' };
      data.records['T-010'] = { cleared: true, best: 'seen_demo' };
      localStorage.setItem(key, JSON.stringify(data));
    });
    await page.reload();
    assert.equal(await control('play').getAttribute('data-value'), 'T-011');
    await tap('chapters');
    assert.equal(await control('chap').count(), 2);
    await tap('chap', '1');
    assert.match(await control('select', 'T-005').getAttribute('aria-label'), /2颗星/);
    assert.match(await control('select', 'T-010').getAttribute('aria-label'), /1颗星/);
    await tap('menu');
    await tap('collection');
    await page.getByRole('heading', { name: '迪迦能量徽章' }).waitFor();
    await page.getByRole('heading', { name: '迪迦守护闪卡' }).waitFor();
    await tap('map');
    await tap('parent');
    await unlock();
    await tap('daily-cap', '5');
    await tap('map');
    await page.getByText('0/5', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('新版主屏六种视口、真实通关解锁、护眼放行与跨日重置、旧档宝箱和闪卡通过');
  } finally {
    await page.close();
  }
}
