import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { playable } from '../game/src/course.js';
import { startSession, resultFor } from '../game/src/session.js';
import { battleRounds, strike, currentRound } from '../game/src/battle.js';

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

test('所有开放关从真实练习进入战斗、复习再结算，旧最佳记录永久保留', () => {
  for (const { levels } of subjects)
    for (const level of levels.filter(playable)) {
      const records = { [level.level_id]: { best: 'transfer', cleared: true } };
      const s = startSession(level, data.battle, enterLevel(records, levels, level));
      const act = (name, value, objectId) => respond(s, name, value, objectId);
      const t = s.task;
      act('begin');
      assert.ok(nextHintDelay(s) > 0);
      if (s.coopMode === 'family') act('support');
      switch (t.kind) {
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
          for (const o of t.objects.slice(0, t.goal)) act('object', o.id);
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
      assert.equal(s.phase, 'fight', level.level_id);
      act('review');
      act('begin');
      for (const r of s.battle.rounds) act('answer', r.answer);
      act('finish');
      recordResult(records, s);
      assert.equal(s.phase, 'result');
      assert.equal(s.result.mastery, 'prompted');
      assert.equal(records[level.level_id].best, 'transfer');
      assert.equal(learned(records), 1);
    }
});

test('亲子护盾、三级提示和示范可推进剧情并保留援助记录', () => {
  const s = startSession(subjects[0].levels[2], data.battle);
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
  for (const r of s.battle.rounds) respond(s, 'answer', r.answer);
  respond(s, 'finish');
  assert.deepEqual(s.result, { tier: 'B', mastery: 'seen_demo' });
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
