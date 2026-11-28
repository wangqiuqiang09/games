import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startSession } from '../../game/src/session.js';
import { toneNumber } from '../../game/src/tones.js';
import { battleRounds } from '../../game/src/battle.js';

async function swipeTone(page, word) {
  const shapes = [[0.5, 0.5, 0.5], [0.8, 0.5, 0.2], [0.2, 0.8, 0.2], [0.2, 0.5, 0.8]];
  const pad = page.locator('[data-tone-pad]');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  try {
    for (const [i, y] of shapes[toneNumber(word) - 1].entries()) {
      const point = { x: box.x + (0.2 + 0.3 * i) * box.width, y: box.y + y * box.height };
      await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [point] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

// Drive only public touch controls. Compute the test inputs from the shipped curriculum.
export async function verifyLevels(page, button, tap, subjectId, range) {
  const data = JSON.parse(await readFile(new URL('../dist/assets/levels.json', import.meta.url)));
  const subject = Object.values(data.subjects).find((s) => s.subject_id === subjectId);
  const bounds = range?.split('-').map(Number);
  if (bounds) assert.ok(bounds.length === 2 && bounds[0] >= 1 && bounds[0] <= bounds[1] && bounds[1] <= subject.levels.length);
  const levels = bounds ? subject.levels.slice(bounds[0]-1, bounds[1]) : subject.levels;
  await tap('track', subjectId);
  await page.clock.install();
  for (const level of levels) {
    try {
      if (!(await button('select', level.level_id).count())) {
        await tap('chapters');
        await tap('chap', level.chapter);
      }
      await tap('select', level.level_id);
      await tap('play', level.level_id);
      await tap('begin');
      if (await button('support').count()) await tap('support');
      const { task } = startSession(level, data.battle);
      const drop = async (word, slot) => { await tap('object', word); await tap('drop', slot); };
      switch (task.kind) {
        case 'practice':
          for (const stage of task.stages) {
            if (stage.order) {
              for (const [index, word] of stage.order.entries()) {
                if (stage.voice && stage.lang === 'en-US') assert.equal(await page.evaluate(() => window.spoken.at(-1)), stage.voice[index]);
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
        case 'pick': await tap('object', task.target.id); break;
        case 'shape': for (const o of task.objects) await drop(o.id, o.shape); break;
        case 'sequence': for (const label of task.targets) await drop(task.objects.find((o) => o.label === label).id, 'goal'); break;
        case 'load': case 'count':
          for (const o of task.objects.slice(0, task.goal)) await tap('object', o.id);
          if (task.kind === 'load') await tap('check');
          break;
        default: assert.fail(task.kind);
      }
      for (const round of battleRounds(level, task, 'A')) {
        if (round.voice) {
          await tap('listen');
          assert.equal(await page.evaluate(() => window.spoken.at(-1)), round.voice);
          assert.equal(await page.evaluate(() => window.spokenLanguages.at(-1)), round.lang ?? 'zh-CN');
        }
        await tap('answer', round.answer);
        await page.clock.fastForward(data.battle.attack_ms + 50);
      }
      await tap('finish');
      await page.clock.fastForward(data.battle.finish_ms + 50);
      await page.getByText('S 级 · 格挡 0 次').waitFor();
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
