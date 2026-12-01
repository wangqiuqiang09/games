import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { finishMini } from './minigames.mjs';
import { startSession } from '../../game/src/session.js';
import { gameClip, lessonSpeech } from '../../game/src/narration.js';
import { toneNumber } from '../../game/src/tones.js';
import { battleRounds } from '../../game/src/battle.js';

async function swipe(page, points) {
  const cdp = await page.context().newCDPSession(page);
  try {
    for (const [index, point] of points.entries()) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: index ? 'touchMove' : 'touchStart', touchPoints: [point],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

async function swipeTone(page, word) {
  const shapes = [[0.5, 0.5, 0.5], [0.8, 0.5, 0.2], [0.2, 0.8, 0.2], [0.2, 0.5, 0.8]];
  const pad = page.locator('[data-tone-pad]');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await swipe(page, shapes[toneNumber(word) - 1].map((y, i) => ({
    x: box.x + (0.2 + 0.3 * i) * box.width, y: box.y + y * box.height,
  })));
}

async function swipeToApples(page, button, target) {
  const from = await page.locator(`.wild-piece:not([data-value="${target}"])`).boundingBox();
  const to = await button('object', target).boundingBox();
  // Start on the edge of the neighboring canopy and sweep into the five apples, in either layout.
  const firstX = from.x + (to.x > from.x ? from.width - 1 : 1);
  const lastX = to.x + to.width / 2;
  await swipe(page, [0, 0.25, 0.5, 0.75, 1].map(t => ({
    x: firstX + (lastX - firstX) * t, y: to.y + to.height / 2,
  })));
}

// Drive only public touch controls. Compute the test inputs from the shipped curriculum.
export async function verifyLevels(page, button, tap, subjectId, range) {
  const data = JSON.parse(await readFile(new URL('../dist/assets/levels.json', import.meta.url)));
  const subject = Object.values(data.subjects).find((s) => s.subject_id === subjectId);
  const theme = data.theme_packs[data.default_theme];
  const catalog = { theme, recordings: data.game_recordings, courseNarration: data.course_narration };
  const voice = theme.presentation.tracks[subjectId].actor.voice_id;
  async function expectLine(text, lang, replay = false) {
    const clear = () => page.evaluate(() => { window.played.length = window.spoken.length = window.spokenLanguages.length = 0; });
    if (replay) { await clear(); await tap('listen'); }
    const words = lessonSpeech(text, lang), clip = gameClip(catalog, lang, words, voice);
    if (clip) {
      const pathname = new URL(clip, page.url()).pathname;
      await page.waitForFunction(path => window.played.at(-1) === path, pathname);
    } else {
      assert.deepEqual(await page.evaluate(() => [window.spoken.at(-1), window.spokenLanguages.at(-1)]), [words, lang]);
    }
    await clear();
  }
  const bounds = range?.split('-').map(Number);
  if (bounds) assert.ok(bounds.length === 2 && bounds[0] >= 1 && bounds[0] <= bounds[1] && bounds[1] <= subject.levels.length);
  const levels = bounds ? subject.levels.slice(bounds[0]-1, bounds[1]) : subject.levels;
  await page.evaluate(({ subjectId, previous }) => {
    const records = previous ? { [previous]: { cleared: true } } : {};
    localStorage.setItem('bay-guardian.v1', JSON.stringify({ version: 1, track: subjectId, eyeBreakMinutes: 0, records }));
  }, { subjectId, previous: bounds && subject.levels[bounds[0]-2]?.level_id });
  await page.reload();
  await page.clock.install();
  for (const level of levels) {
    try {
      if (!(await button('select', level.level_id).count())) {
        await tap('chapters');
        await tap('chap', level.chapter);
      }
      await tap('select', level.level_id);
      await tap('play', level.level_id);
      const { task, scene, discovered } = startSession(level, data.battle);
      if (level.mini_game) {
        await finishMini(page, level.mini_game, tap);
        await tap('map');
        continue;
      }
      if (!scene) await tap('begin');
      if (!discovered) await tap('discover');
      if (await button('support').count()) await tap('support');
      const drop = async (word, slot) => { await tap('object', word); await tap('drop', slot); };
      switch (task.kind) {
        case 'practice':
          for (const stage of task.stages) {
            if (stage.order) {
              for (const [index, word] of stage.order.entries()) {
                if (stage.voice && stage.lang === 'en-US') await expectLine(stage.voice[index], stage.lang);
                if (stage.motion === 'tone') await swipeTone(page, word);
                else await tap('object', word);
              }
            }
            else if (stage.bins) {
              const items = stage.goal - (stage.initial ?? []).reduce((a, b) => a + b, 0);
              for (let n = 0; n < items; n++) await drop(stage.choices[0], stage.bins[n % stage.bins.length]);
              await tap('check');
            } else for (const [slot, word] of Object.entries(stage.sockets)) await drop(word, slot);
          }
          break;
        case 'memory':
          for (const pair of new Set(task.objects.map((card) => card.pair))) {
            await tap('object', `${pair}_icon`); await tap('object', `${pair}_word`);
          }
          break;
        case 'place': await drop(task.target.id, 'goal'); break;
        case 'pick':
          if (scene?.kind === 'harvest') await swipeToApples(page, button, task.target.id);
          else await tap('object', task.target.id);
          break;
        case 'shape': for (const o of task.objects) await drop(o.id, o.shape); break;
        case 'sequence': for (const label of task.targets) await drop(task.objects.find((o) => o.label === label).id, 'goal'); break;
        case 'load': case 'count':
          for (const o of task.objects.slice(0, task.goal)) {
            await tap('object', o.id);
            if (scene && task.kind === 'load') await tap('drop','goal');
          }
          if (task.kind === 'load') await tap('check');
          break;
        default: assert.fail(task.kind);
      }
      if (scene) {
        if (level.rhythm_type === 'tokusatsu_climax') { await tap('cast-steady'); await tap('arm'); await tap('finish'); }
        await page.locator('.scene-quest[data-won="true"]').waitFor();
        assert.equal(await button('answer').count(), 0);
      } else {
        for (const round of battleRounds(level, task, 'A')) {
          if (round.voice) await expectLine(round.voice, round.lang ?? 'zh-CN', true);
          await tap('answer', round.answer);
          await tap('cast-steady');
          await page.clock.fastForward(data.battle.attack_ms + 50);
        }
        await tap('finish');
        await page.clock.fastForward(data.battle.finish_ms + 50);
        await page.getByText('S 级 · 格挡 0 次').waitFor();
      }
      await tap('map');
    } catch (cause) {
      const screen = await page.locator('#app').innerText();
      throw new Error(`触屏关卡 ${level.level_id}\n${screen}`, { cause });
    }
  }
  await page.reload();
  await button('menu').waitFor();
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('bay-guardian.v1')).records);
  for (const level of levels) assert.ok(records[level.level_id]?.cleared, level.level_id);
  console.log(`${subjectId} 的 ${levels.length} 关均由离线包触屏通关并重载存档`);
}
