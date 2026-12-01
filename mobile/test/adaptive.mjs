import assert from 'node:assert/strict';

import { gameRecordingName } from '../../game/src/narration.js';

export function observePlayback() {
  window.played = [];
  window.Audio = class extends Audio {
    constructor(...args) {
      super(...args);
      this.addEventListener('playing', () => window.played.push(new URL(this.currentSrc).pathname));
    }
  };
}

export async function sceneAudio(page, id) {
  const { scene, recordings, voice } = await page.evaluate(async id => {
    const course = await (await fetch('./assets/levels.json')).json();
    const level = Object.values(course.subjects).flatMap(track => track.levels).find(l => l.level_id === id);
    const theme = JSON.parse(localStorage.getItem('bay-guardian.v1'))?.theme || course.default_theme;
    const actor = course.theme_packs[theme].presentation.tracks[level.subject].actor;
    return { scene: level.scene_activity, recordings: course.game_recordings, voice: actor.voice_id };
  }, id);
  async function hear(text, act, lang = 'zh-CN') {
    const url = recordings[gameRecordingName(lang, text, voice)];
    assert.ok(url, `${id} ${voice} 需要离线录音：${text}`);
    const before = await page.evaluate(() => window.played.length);
    await act();
    const pathname = new URL(url, page.url()).pathname;
    await page.waitForFunction(([first, path]) => window.played.slice(first).includes(path), [before, pathname]);
    return pathname;
  }
  return { scene, hear };
}

async function verifyFirstMission(page, tap) {
  const { scene, hear } = await sceneAudio(page, 'T-001');
  await hear(scene.prompt, () => tap('play', 'T-001'));
  const sizes = [[320,568], [390,844], [667,375], [844,390], [768,1024]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const mountain = await page.locator('.mountain-discovery .stone-picture').boundingBox();
    assert.ok(Math.min(mountain.width, mountain.height) >= 100);
  }
  await hear(scene.after_discover, () => tap('discover'));
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const visible = await page.locator('.glyph-stone').evaluateAll(stones => stones.every(stone => {
      const image = stone.querySelector('img');
      const box = stone.getBoundingClientRect(), art = image.getBoundingClientRect();
      return image.naturalWidth && Math.min(art.width, art.height) >= 55 && Math.min(box.width, box.height) >= 80
        && stone.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }));
    assert.ok(visible, `${width}×${height} 的图石须完整显示、可直接触摸`);
  }
  const other = page.locator('.glyph-stone:not([data-value="stone_shan"])').first();
  await hear(scene.on_pick[await other.getAttribute('aria-label')], () => other.tap());
  await hear(scene.retry, () => tap('drop', 'goal'));
  await page.locator('[data-choice-wait]').waitFor({ state: 'detached' });
  const selected = scene.on_pick['山'];
  await hear(selected, () => tap('object', 'stone_shan'));
  await hear(selected, () => tap('listen'));
  await hear(scene.win, () => tap('drop', 'goal'));
  await tap('map');
  await tap('menu'); await tap('sound'); await tap('cancel');
  const before = await page.evaluate(() => window.played.length);
  await tap('select','T-001'); await tap('play','T-001');
  await page.locator('.mountain-discovery').waitFor();
  assert.equal(await page.evaluate(() => window.played.length), before);
  await hear(scene.prompt, () => tap('listen'));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('bay-guardian.v1')).sound), false);
  await tap('back'); await tap('leave');
  await tap('menu'); await tap('sound'); await tap('cancel');
}

async function verifyOrchard(page, tap) {
  const id = 'T-004';
  const { scene, hear } = await sceneAudio(page, id);
  await tap('select', id);
  await hear(scene.prompt, () => tap('play', id));
  await hear(scene.prompt, () => tap('listen'));
  await hear(scene.hint, () => tap('hint'));
  await hear(scene.hint, () => tap('listen'));
  const other = page.locator('.glyph-stone:not([data-value="gem_guang"])').first();
  const word = await other.getAttribute('aria-label');
  await hear(scene.on_pick[word], () => other.tap());
  await hear(scene.retry, () => tap('drop', 'goal'));
  await hear(scene.retry, () => tap('listen'));
  await hear(scene.trace_voice, () => tap('trace'));
  await hear(scene.trace_voice, () => tap('listen'));
  await tap('begin');
  await hear(scene.on_pick['光'], () => tap('object', 'gem_guang'));
  await hear(scene.on_pick['光'], () => tap('listen'));
  await hear(scene.win, () => tap('drop', 'goal'));
  await tap('map');
}

async function verifyArmorPictures(page, tap) {
  await tap('select', 'T-010');
  await tap('play', 'T-010');
  const board = page.locator('.mini-board');
  async function pictures(expected) {
    const order = board.locator('.mini-order img');
    const images = board.locator('.mini-piece img:not(.mini-texture)');
    await order.evaluate(img => img.decode());
    const source = await order.getAttribute('src');
    const hits = await images.evaluateAll(async figures => Promise.all(figures.map(async img => {
      await img.decode();
      const button = img.closest('button');
      const box = img.getBoundingClientRect(), touch = button.getBoundingClientRect();
      return [button.dataset.value,img.getAttribute('src'),Math.min(box.width,box.height),button.contains(document.elementFromPoint(touch.x + touch.width/2,touch.y + touch.height/2))];
    })));
    assert.equal(hits.length,3);
    assert.equal(new Set(hits.map(row=>row[1])).size,3);
    assert.ok(hits.every(row => row[2]>=40 && row[3]));
    assert.equal(hits.find(row=>row[0]===expected)[1],source);
  }
  for (const [width, height] of [[320,568], [568,320], [390,844], [844,390], [1420,816]]) {
    await page.setViewportSize({width,height});
    await pictures('water');
  }
  await tap('mini-object','mountain');
  await pictures('water');
  await tap('mini-object','water');
  await pictures('light');
  await tap('mini-object','light'); await tap('cast-steady'); await tap('arm'); await tap('finish');
  await page.locator('.scene-quest[data-won="true"]').waitFor();
  await tap('map');
}

// Run the shipped sample without an OS speech service. Record events from the
// real media element so a fetched but undecodable clip cannot pass this check.
export async function verifyAdaptiveSample(browser, url) {
  const page = await browser.newPage({ viewport: { width: 667, height: 375 }, hasTouch: true });
  try {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined });
      localStorage.setItem('bay-guardian.v1', JSON.stringify({
        version: 1, dailyCap: 0, records: {
          'T-002': { cleared: true }, 'T-003': { cleared: true }, 'T-009': { cleared: true },
          'Z-002': { cleared: true },
        },
      }));
    });
    await page.addInitScript(observePlayback);
    const tap = (action, value) => page.locator(
      `button[data-action="${action}"]${value ? `[data-value="${value}"]` : ''}`,
    ).first().tap();
    await page.goto(url);
    await tap('select', 'T-001');
    await verifyFirstMission(page, tap);
    await verifyOrchard(page, tap);
    const signal = await sceneAudio(page, 'T-003');
    await tap('select', 'T-003');
    await signal.hear(signal.scene.prompt, () => tap('play', 'T-003'));
    await signal.hear(signal.scene.prompt, () => tap('listen'));
    for (const [width, height] of [[390,844], [768,1024], [1024,768], [844,390], [667,375]]) {
      await page.setViewportSize({ width, height });
      const fits = await page.locator('.scene-quest button:visible').evaluateAll(nodes => nodes.every(el => {
        const r=el.getBoundingClientRect();
        return r.width>=44 && r.height>=44 && r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1;
      }));
      assert.ok(fits, `${width}×${height} 场景物件可见可点`);
    }
    const retry = '再看一眼，试试另一个。';
    const wrongSignal = page.locator('button[data-action="object"]:not([data-value="btn_fei"])').first();
    const tiga = await signal.hear(retry, () => wrongSignal.tap());
    await page.locator('[data-choice-wait]').waitFor({ state: 'detached' });
    await tap('object','btn_fei');
    await page.locator('.scene-quest[data-won="true"]').waitFor();
    assert.equal(await page.locator('[data-action="answer"]').count(),0);
    assert.equal(await page.locator('#notice').textContent(),'');
    await tap('map');
    await verifyArmorPictures(page, tap);
    await tap('track', 'math');
    const stars = await sceneAudio(page, 'Z-001');
    await tap('select', 'Z-001');
    await stars.hear(stars.scene.prompt, () => tap('play', 'Z-001'));
    await stars.hear('一颗星亮了。', () => tap('object', 'star_1'));
    await stars.hear('两颗星亮了。', () => tap('object', 'star_2'));
    await stars.hear(stars.scene.win, () => stars.hear('三颗星亮了。', () => tap('object', 'star_3')));
    await tap('map');
    await tap('select', 'Z-003');
    await tap('play', 'Z-003');
    const harvest = await sceneAudio(page, 'Z-003');
    const zero = await harvest.hear(retry, () => tap('object', 'car_right'));
    assert.notEqual(zero, tiga, '同一句反馈要听到当前角色的录音');
    await tap('back'); await tap('leave');
    await tap('track', 'english');
    await page.evaluate(() => { window.played.length = 0; });
    await tap('play', 'TR-001');
    await page.waitForFunction(() => window.played.length > 0);
    const greeting = await page.evaluate(() => window.played[0]);
    await tap('object', 'card_0');
    const replay = page.getByRole('button', { name: '跟读 Hello', exact: true });
    await replay.waitFor();
    await page.evaluate(() => { window.played.length = 0; });
    await replay.tap();
    await page.waitForFunction(file => window.played.includes(file), greeting);
    console.log('五种手机和平板视口、无系统朗读的离线音频和结算后英文跟读通过');
  } finally {
    await page.close();
  }
}
