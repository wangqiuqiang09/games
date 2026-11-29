import assert from 'node:assert/strict';

// Run the shipped sample without an OS speech service. Record events from the
// real media element so a fetched but undecodable clip cannot pass this check.
export async function verifyAdaptiveSample(browser, url) {
  const page = await browser.newPage({ viewport: { width: 667, height: 375 }, hasTouch: true });
  try {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined });
      window.played = [];
      window.Audio = class extends Audio {
        constructor(...args) {
          super(...args);
          this.addEventListener('playing', () => window.played.push(new URL(this.currentSrc).pathname));
        }
      };
    });
    const tap = (action, value) => page.locator(
      `button[data-action="${action}"]${value ? `[data-value="${value}"]` : ''}`,
    ).first().tap();
    const heard = (name, count = 1) => page.waitForFunction(([file, n]) =>
      window.played.filter((url) => url.endsWith('/' + file + '.mp3')).length >= n, [name, count]);
    await page.goto(url);
    await tap('select', 'T-003');
    await tap('play', 'T-003');
    await heard('t-003-intro');
    await tap('begin');
    await page.locator('.stage[data-phase="act"]').waitFor();
    const fits = () => page.locator('.stage-panel').evaluate((el) =>
      el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1);
    assert.ok(await fits(), '小屏横屏练习区完整显示');
    await tap('object', 'btn_fei');
    await heard('t-003-round-1');
    await tap('listen');
    await heard('t-003-round-1', 2);
    for (const [width, height] of [[390,844], [768,1024], [1024,768], [844,390], [667,375]]) {
      await page.setViewportSize({ width, height });
      const duel = await page.locator('.duel').boundingBox();
      const tray = await page.locator('.battle-controls').boundingBox();
      const card = await page.locator('.attack-card').first().boundingBox();
      assert.ok(duel.height > 90 && tray.y >= duel.y + duel.height - 1 && card.height >= 56);
      assert.ok(await fits(), `${width}×${height} 的答题区无需滚动`);
    }
    for (const [clip, count] of [['t-003-round-2', 1], ['t-003-round-1', 3], ['finish-ready', 1]]) {
      await tap('answer', '飞');
      await heard(clip, count);
    }
    assert.ok(await page.evaluate(() => window.played.every(url => !url.endsWith('/t-003-round-3.mp3'))));
    await tap('finish');
    await heard('t-003-win');
    await page.getByText('S 级 · 格挡 0 次').waitFor();
    assert.equal(await page.locator('#notice').textContent(), '');
    console.log('五种手机和平板视口旋转、无系统朗读的真实音频播放与通关通过');
  } finally {
    await page.close();
  }
}
