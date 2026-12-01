import { activeRecognition } from '../game/src/recognition.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { playable } from '../game/src/course.js';
import { startSession, resultFor } from '../game/src/session.js';
import { battleRounds, strike, currentRound, pulseWindow } from '../game/src/battle.js';

const data = JSON.parse(
  await readFile(new URL('../game/assets/levels.json', import.meta.url)),
);
const subjects = Object.values(data.subjects);

const answers = {
  chinese: ['山', '火', '飞', '光', '大/小/大'],
  math: ['3', '4', '5/5/4', '圆形/方形/三角形', '蓝星/红星/黄圆'],
  english: ['Hello', 'Bird', 'Blue', 'Sun', 'Apple/Banana/Apple'],
  pinyin: ['a', 'o', 'e', 'i', 'u/ü/i'],
};
for (const { subject_id, levels } of subjects) {
  test(`${subject_id} 的开放范围、三档难度和三击答案`, () => {
    assert.ok(levels.length >= 20 && levels.length <= 200 && levels.length % 20 === 0);
    levels.forEach((level, i) => {
      assert.equal(Number(level.level_id.split('-')[1]), i + 1);
      assert.equal(level.chapter, Math.floor(i / 10) + 1);
    });
    const open = levels.filter(playable);
    assert.deepEqual(open, levels);
    for (const [i, l] of open.entries())
      for (const tier of ['S', 'A', 'B']) {
        const s = startSession(l, data.battle, tier);
        const rounds = battleRounds(l, s.task, tier);
        const expected = answers[subject_id][i]?.split('/') ?? l.battle_lesson.map((r) => r.answer);
        assert.deepEqual(
          rounds.map((r) => r.answer),
          expected.length === 1 ? Array(3).fill(expected[0]) : expected,
        );
        s.battle = { rounds, charge: 0, blocks: 0, combo: 0 };
        s.phase = 'fight';
        for (const r of rounds) {
          assert.equal(currentRound(s), r);
          assert.equal(r.options.filter((o) => o.word === r.answer).length, 1);
          assert.ok(r.options.length >= 2);
          strike(s, r.answer);
          assert.equal(s.phase, 'charge');
          respond(s, 'cast-steady');
        }
        assert.equal(s.phase, 'ready');
        assert.deepEqual(resultFor(s), {
          tier: 'S',
          mastery: tier === 'B' ? 'prompted' : 'independent',
        });
      }
  });
}

import { respond, nextHintDelay } from '../game/src/session.js';
import { enterLevel, learned, recordResult } from '../game/src/progress.js';

test('800 关均按实际场景或战斗流程结算，旧最佳记录永久保留', () => {
  for (const { levels } of subjects)
    for (const level of levels.filter(playable)) {
      const records = { [level.level_id]: { best: 'transfer', cleared: true } };
      const s = startSession(level, data.battle, enterLevel(records, levels, level));
      const act = (name, value, objectId) => respond(s, name, value, objectId);
      const t = s.task;
      act('begin');
      if (s.scene) { assert.equal(nextHintDelay(s), null); if (!s.discovered) act('discover'); }
      else if (activeRecognition(s)) assert.equal(nextHintDelay(s), null);
      else assert.ok(nextHintDelay(s) > 0);
      if (s.coopMode === 'family') act('support');
      if (s.mini) {
        for (const stage of s.mini.game.stages) {
          if (stage.distribution) {
            let index = 0;
            for (const [slot,count] of Object.entries(stage.distribution))
              for (let i=0;i<count;i++) act('drop', slot, `food-${++index}`);
            act('mini-check');
          } else if (stage.quantity) {
            for (let i = 1; i <= stage.quantity; i++) act('mini-object', `food-${i}`);
            act('mini-check');
          } else {
            for (const choice of stage.sequence ?? [stage.answer]) act('mini-object', choice);
            if (stage.grab) act('mini-grab');
          }
        }
        if (s.mini.preview) act('mini-continue');
      } else switch (t.kind) {
        case 'practice':
          for (const stage of t.stages) {
            if (stage.order) for (const word of stage.order) act('object', word);
            else if (stage.bins) {
              const items = stage.goal - (stage.initial ?? []).reduce((a,b) => a+b, 0);
              for (let n = 0; n < items; n++) act('drop', stage.bins[n % stage.bins.length], stage.choices[0]);
              act('check');
            } else for (const [slot, word] of Object.entries(stage.sockets)) act('drop', slot, word);
          }
          break;
        case 'pick':
          act('object', t.target.id);
          break;
        case 'place':
          act('object', t.target.id);
          act('drop', 'goal');
          break;
        case 'sequence':
          for (const label of t.targets)
            act('drop', 'goal', t.objects.find((o) => o.label === label).id);
          break;
        case 'shape':
          for (const o of t.objects) act('drop', o.shape, o.id);
          break;
        case 'count':
        case 'load':
          for (const o of t.objects.slice(0, t.goal)) { act('object', o.id); if (s.scene && t.kind === 'load') act('drop','goal'); }
          if (t.kind === 'load') act('check');
          break;
        case 'shield':
          for (const o of t.objects)
            for (let n = 0; n < t.needs[o.shape]; n++) act('object', o.id);
          act('check');
          break;
        case 'memory':
          for (const pair of new Set(t.objects.map((o) => o.pair)))
            for (const o of t.objects.filter((o) => o.pair === pair))
              act('object', o.id);
          break;
        default:
          assert.fail(t.kind);
      }
      if (s.scene) {
        if (s.mini ? s.mini.game.charge : level.rhythm_type === 'tokusatsu_climax') {
          assert.equal(s.phase, 'charge'); act('cast-steady');
          assert.equal(s.phase, 'scene-ready'); act('finish'); assert.equal(s.phase, 'scene-ready');
          act('arm'); act('finish'); assert.equal(s.result.tier, 'S');
        } else assert.equal(s.result.tier, undefined);
      } else {
        assert.equal(s.phase, 'fight', level.level_id);
        act('review'); act('begin');
        for (const r of s.battle.rounds) { act('answer', r.answer); act('cast-steady'); }
        act('finish');
      }
      recordResult(records, s);
      assert.equal(s.phase, 'result');
      assert.equal(s.result.mastery, s.scene ? 'independent' : 'prompted');
      assert.equal(records[level.level_id].best, 'transfer');
      assert.equal(learned(records), 1);
    }
});

test('亲子护盾、三级提示和示范可推进剧情并保留援助记录', () => {
  const { scene_activity, ...legacy } = subjects[0].levels[2];
  const s = startSession(legacy, data.battle);
  respond(s, 'begin');
  respond(s, 'coop');
  respond(s, 'object', s.task.target.id);
  assert.equal(s.phase, 'act');
  for (let i = 0; i < 3; i++) respond(s, 'hint', '提示');
  assert.equal(nextHintDelay(s), null);
  respond(s, 'assist');
  respond(s, 'fight');
  const round = currentRound(s);
  respond(s, 'answer', round.answer);
  assert.equal(s.battle.charge, 0);
  respond(s, 'support');
  const wrong = round.options.find((o) => o.word !== round.answer).word;
  respond(s, 'answer', wrong);
  respond(s, 'answer', wrong);
  for (const r of s.battle.rounds) { respond(s, 'answer', r.answer); respond(s, 'cast-steady'); }
  respond(s, 'finish');
  assert.deepEqual(s.result, { tier: 'B', mastery: 'seen_demo' });
});

test('接光按金圈实际范围命中，失手放宽窗口，攒星和用星都由玩家决定', () => {
  const level = subjects[0].levels[10];
  const s = startSession(level, data.battle);
  respond(s, 'begin');
  respond(s, 'drop', 'goal', s.task.target.id);
  respond(s, 'answer', currentRound(s).answer);
  const first = pulseWindow(s);
  respond(s, 'finish');
  respond(s, 'catch-light', NaN);
  assert.equal(s.pulse.misses, 0);
  respond(s, 'catch-light', first.left - 0.01);
  assert.equal(s.phase, 'charge');
  assert.ok(pulseWindow(s).left < first.left && pulseWindow(s).duration > first.duration);
  assert.deepEqual([s.battle.charge, s.battle.blocks, s.stars], [0, 0, 0]);
  respond(s, 'catch-light', pulseWindow(s).right);
  respond(s, 'catch-light', 0.5);
  assert.deepEqual([s.battle.charge, s.stars], [1, 1]);
  respond(s, 'star-clue'); respond(s, 'star-clue');
  assert.deepEqual([s.battle.hinted, s.stars, s.highestHint], [true, 0, 1]);
  respond(s, 'answer', currentRound(s).answer);
  assert.notEqual(pulseWindow(s).left, first.left);
  respond(s, 'cast-steady');
  assert.equal(s.battle.hinted, false);
  respond(s, 'answer', currentRound(s).answer);
  respond(s, 'catch-light', s.pulse.center);
  assert.equal(s.phase, 'ready');
  respond(s, 'finish');
  assert.equal(s.stars, 1);
  assert.deepEqual(s.result, { tier: 'S', mastery: 'prompted' });
});

test('分装允许不同分法，空仓和提前检查不能过关，取回后可修正', () => {
  const level = subjects.find((s) => s.subject_id === 'math').levels[12];
  for (const left of [1, 2, 3]) {
    const s = startSession(level, data.battle);
    respond(s, 'begin');
    for (let i = 0; i < 4; i++) respond(s, 'drop', '左引擎', '晶石');
    respond(s, 'check');
    assert.equal(s.phase, 'act');
    for (let i = left; i < 4; i++) {
      respond(s, 'remove', '左引擎');
      respond(s, 'drop', '右引擎', '晶石');
    }
    respond(s, 'check');
    assert.equal(s.phase, 'fight');
  }
});

test('扩展课程的复用目标包含实际练习，篇章验收回顾多个前置关卡', () => {
  for (const { levels } of subjects) {
    const byId = new Map(levels.map((level) => [level.level_id, level]));
    for (const level of levels.slice(20)) {
      if (level.next_reuse_level) {
        const target = byId.get(level.next_reuse_level);
        assert.ok(target.success_condition.stages.some((stage) => stage.review_of === level.level_id), level.level_id);
      }
      if (Number(level.level_id.split('-')[1]) % 50 === 0) {
        const reviews = level.success_condition.stages.map((stage) => stage.review_of).filter(Boolean);
        assert.ok(new Set(reviews).size >= 3, level.level_id);
      }
    }
  }
});
