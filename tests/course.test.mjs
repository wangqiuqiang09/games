import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { playable } from '../game/src/catalog.js';
import { startSession, resultFor } from '../game/src/session.js';
import { battleRounds, strike, currentRound } from '../game/src/battle.js';

const data = JSON.parse(await readFile(new URL('../ultraman_ch1_ch2_80levels_v3_1.json', import.meta.url)));
const subjects = Object.values(data.subjects);
const answers = {
  chinese: ['山', '火', '飞', '光', '大/小/山'],
  math: ['3', '4', '5/5/4', '圆形/方形/三角形', '3/2/5'],
  english: ['Hello', 'Bird', 'Blue', 'Sun', 'Apple/Bird/Sun'],
  pinyin: ['a', 'o', 'e', 'a/o/e', 'a/o/e'],
};
for (const { subject_id, levels } of subjects) {
  test(`${subject_id} 的开放范围、三档难度和三击答案`, () => {
    assert.equal(levels.length, 20);
    const open = levels.filter(playable);
    assert.deepEqual(open, levels.slice(0, 5));
    for (const [i, l] of open.entries()) for (const tier of ['S', 'A', 'B']) {
      const s = startSession(l, tier);
      const rounds = battleRounds(l, s.task, tier);
      const expected = answers[subject_id][i].split('/');
      assert.deepEqual(rounds.map(r => r.answer), expected.length === 1 ? Array(3).fill(expected[0]) : expected);
      s.battle = { rounds, charge: 0, blocks: 0, combo: 0 };
      s.phase = 'fight';
      for (const r of rounds) {
        assert.equal(currentRound(s), r);
        assert.equal(r.options.filter(o => o.word === r.answer).length, 1);
        assert.ok(r.options.length >= 2);
        strike(s, r.answer);
      }
      assert.equal(s.phase, 'ready');
      assert.deepEqual(resultFor(s), { tier: 'S', mastery: tier === 'B' ? 'prompted' : 'independent' });
    }
  });
}
