import assert from 'node:assert/strict';
import { observePlayback } from './adaptive.mjs';
import { gameClip, lessonSpeech } from '../../game/src/narration.js';
import { levelTitle, selectTheme } from '../../game/src/themes.js';

const gameButton = (page, action, value) => page.locator(
  `button[data-action="${action}"]${value === undefined ? '' : `[data-value="${value}"]`}`,
).first();

export async function finishMini(page, plan, tap, { beforeStage, checkMistakes } = {}) {
  for (const [index, stage] of plan.stages.entries()) {
    if (beforeStage) await beforeStage(stage, index);
    if (stage.distribution) {
      const bins = Object.entries(stage.distribution);
      if (checkMistakes) {
        await tap('mini-check');
        await page.getByText('看看两边的数量。可以拿回一件，放到另一边。',{exact:true}).waitFor();
      }
      let item=0;
      for (const [bin, count] of bins) for (let i=0; i<count;i++) {
        await tap('mini-object',`food-${++item}`);
        await tap('drop',bin);
      }
      await tap('mini-check');
    } else if (stage.quantity) {
      if (checkMistakes) {
        await tap('mini-check');
        await page.getByText('还没装够，再放一些吧。', { exact: true }).waitFor();
      }
      for (let i = 0; i < stage.quantity; i++) await tap('mini-object', `food-${stage.supply-i}`);
      if (checkMistakes && stage.supply > stage.quantity) {
        const spare = await gameButton(page, 'mini-object').getAttribute('data-value');
        await tap('mini-object', spare);
        await tap('mini-check');
        await page.getByText('装多了一点。点盘里的点心，可以拿回。', { exact: true }).waitFor();
        await tap('mini-remove', spare);
      }
      await tap('mini-check');
    } else {
      if (checkMistakes) {
        await tap('mini-object', stage.cards.find(card => card.id !== (stage.sequence?.[0] ?? stage.answer)).id);
        if (stage.grab) await tap('mini-grab');
        await page.getByText('这件还不合适。再听一遍，试试另一件。', { exact: true }).waitFor();
        await page.locator('[data-choice-wait]').waitFor({ state: 'detached' });
      }
      for (const choice of stage.sequence ?? [stage.answer]) await tap('mini-object', choice);
      if (stage.grab) await tap('mini-grab');
    }
  }
  if (plan.preview) await tap('mini-continue');
  if (plan.charge) {
    await page.locator('.scene-quest[data-phase="charge"]').waitFor();
    await tap('cast-steady');
    await tap('arm');
    await tap('finish');
  }
  await page.locator('.scene-quest[data-won="true"]').waitFor();
}

export async function verifyMiniChapter(browser, url, chapter) {
  const browserPage = await browser.newPage({ viewport: {width: 320,height: 568}, hasTouch: true });
  const source = await Promise.all(['levels','art-index'].map(async key => {
    const response = await browserPage.request.get(new URL(`assets/${key}.json`,url).href);
    assert.ok(response.ok());
    return response.json();
  }));
  await browserPage.close();
  const [data, art] = source;
  let runs = 0;
  for (const [i, theme] of Object.keys(data.theme_packs).entries()) {
    const catalog = selectTheme({data,art}, theme);
    const page = await browser.newPage({ viewport: i ? {width:568,height:320} : {width:320,height:568}, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    try {
      await page.addInitScript(observePlayback);
      const records = Object.fromEntries(Object.values(catalog.subjects).flatMap(({ levels }) =>
        levels.filter((level, index) => levels[index + 1]?.chapter === chapter && levels[index + 1].mini_game)
          .map((level) => [level.level_id, { cleared: true }])));
      await page.addInitScript(({ theme, records }) => {
        if (!localStorage.getItem('bay-guardian.v1')) localStorage.setItem('bay-guardian.v1', JSON.stringify({ version: 1, records, theme, sound: true, dailyCap: 0 }));
        Object.defineProperty(window,'speechSynthesis',{value:undefined});
      }, { theme, records });
      const tap = (action,value) => gameButton(page, action, value).tap({timeout:6000});
      await page.goto(url);
      for (const [subject, track] of Object.entries(catalog.subjects)) {
        const levels = track.levels.filter(level => level.chapter === chapter && level.mini_game);
        assert.equal(levels.length,2,`${chapter} ${subject}`);
        await tap('track', subject);
        for (const level of levels) {
          if (!await gameButton(page,'select',level.level_id).count()) {
            await tap('chapters');
            await tap('chap',chapter);
          }
          await tap('select',level.level_id);
          await tap('play',level.level_id);
          const plan = level.mini_game;
          const name = levelTitle(catalog, level);
          await page.getByRole('heading', {name, exact:true}).waitFor();
          await finishMini(page,plan,tap,{
            checkMistakes:true,
            async beforeStage(stage) {
              const target = stage.voice || stage.prompt, lang = stage.lang ?? 'zh-CN';
              const clip = gameClip(catalog,lang,lessonSpeech(target,lang),track.actor.voice_id);
              assert.ok(clip, `${level.level_id} 的 ${target} 需要离线录音`);
              const pathname = new URL(clip,url).pathname;
              await page.waitForFunction(path => window.played.includes(path),pathname,{timeout:9000});
              const touch = await page.locator('button[data-action="mini-object"]').evaluateAll(items => items.map(item => {
                const box = item.getBoundingClientRect();
                return Math.round(Math.min(box.width,box.height)) >= 56 && item.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
              }));
              assert.ok(touch.length >= 2 && touch.every(Boolean), `${level.level_id} 操作物件须可直接点到且足够大`);
            },
          });
          const stored = await page.evaluate(id => JSON.parse(localStorage.getItem('bay-guardian.v1')).records[id],level.level_id);
          assert.equal(stored.best,'independent');
          assert.equal(stored.cleared,true);
          await tap('map');
          runs++;
        }
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  console.log(`第 ${chapter} 章 ${runs} 个主题组合完成实际触屏、离线音频和结算检查`);
}
