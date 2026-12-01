import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startSession, respond, canTrace } from '../game/src/session.js';
import { enterLevel, recordResult } from '../game/src/progress.js';
import { enableTracing } from '../game/src/tracing.js';
import { gameClip, gameRecordingName, roundLine } from '../game/src/narration.js';

const course = JSON.parse(await readFile(new URL('../game/assets/levels.json', import.meta.url)));
const levels = Object.values(course.subjects).flatMap((track) => track.levels);
const get = (id) => levels.find((level) => level.level_id === id);

test('装货可取回、重听与自行纠错仍能独立完成，换场景的结果保留历史战斗评级', () => {
  const level = get('Z-002');
  const records = { 'Z-002': { best: 'independent', lastTier: 'A', cleared: true } };
  for (const alternate of [false, true]) {
    const s = startSession(level, course.battle, 'B', alternate);
    respond(s, 'listen');
    for (const o of s.task.objects.slice(0, 5)) {
      respond(s, 'object', o.id);
      respond(s, 'drop', 'goal');
    }
    respond(s, 'drop', 'goal', 'stone_1');
    respond(s, 'check');
    assert.equal(s.phase, 'act');
    assert.equal(s.used.size, 5);
    respond(s, 'drop', 'ground', 'stone_5');
    respond(s, 'check');
    assert.equal(s.phase, 'result');
    assert.equal(s.battle, undefined);
    assert.equal(s.result.mastery, alternate ? 'transfer' : 'independent');
    recordResult(records, s);
    assert.equal(records['Z-002'].lastTier, 'A');
    assert.equal(records['Z-002'].lastObservation.removals, 1);
    assert.equal(records['Z-002'].lastObservation.replays, 1);
  }
  assert.equal(records['Z-002'].transferContext, '救援站送电');
  assert.equal(enterLevel(records, levels, get('Z-004')), 'A');
});

test('星星去重、亲子接力与真实提示证据', () => {
  const star = startSession(get('Z-001'), course.battle);
  for (let i = 0; i < 4; i++) respond(star, 'object', 'star_1');
  assert.equal(star.used.size, 1);
  assert.equal(star.phase, 'act');
  const solo = startSession(get('T-009'), course.battle);
  assert.equal(solo.coopMode, 'partner');
  respond(solo, 'object', '手');
  assert.equal(solo.result.mastery, 'independent');
  for (const [cue, expected] of [
    [null, 'independent'],
    ['hint', 'prompted'],
    ['assist', 'seen_demo'],
  ]) {
    const s = startSession(get('T-009'), course.battle);
    respond(s, 'coop');
    respond(s, 'object', '手');
    assert.equal(s.phase, 'act');
    respond(s, 'support');
    if (cue) respond(s, cue);
    respond(s, 'object', '手');
    assert.equal(s.result.mastery, expected);
  }
  assert.equal(canTrace(get('TR-002')), false);
  assert.equal(canTrace(get('T-001')), true);
  assert.equal(canTrace(get('G-001')), false);
  const oldRound = get('T-001').battle_lesson[2];
  assert.ok(oldRound.prompt.includes('□'));
  assert.ok(!roundLine({ text: (v) => v }, oldRound).text.includes('□'));
});

function canvasFor(glyph) {
  const events = {},
    status = { textContent: '' };
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  const canvas = {
    width: 100,
    height: 100,
    getContext: () => ctx,
    closest: () => ({ nextElementSibling: status }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture() {},
    addEventListener: (type, fn) => {
      events[type] = fn;
    },
  };
  enableTracing(canvas, course.strokes[glyph]);
  return (points, end = 'pointerup') => {
    const event = ([x, y]) => ({ clientX: x, clientY: y, pointerId: 3, isPrimary: true });
    events.pointerdown(event(points[0]));
    for (const p of points.slice(1)) events.pointermove(event(p));
    events[end](event(points.at(-1)));
    return status.textContent;
  };
}
test('按真实笔画轨迹验收半笔、回撤、漏拐角、取消、点画和正确落笔', () => {
  const fire = canvasFor('火');
  assert.match(
    fire([
      [25, 38],
      [27.5, 44.5],
    ]),
    /第 1/,
  );
  assert.match(
    fire([
      [25, 38],
      [30, 51],
    ]),
    /第 2/,
  );
  const mountain = canvasFor('山');
  assert.match(
    mountain([
      [50, 15],
      [50, 73],
      [50, 15],
    ]),
    /第 1/,
  );
  assert.match(
    mountain(
      [
        [50, 15],
        [50, 73],
      ],
      'pointercancel',
    ),
    /第 1/,
  );
  assert.match(
    mountain([
      [50, 15],
      [50, 73],
    ]),
    /第 2/,
  );
  assert.match(
    mountain([
      [22, 38],
      [78, 78],
    ]),
    /第 2/,
  );
  assert.match(
    mountain([
      [22, 38],
      [22, 78],
      [78, 78],
    ]),
    /第 3/,
  );
  assert.equal(
    mountain([
      [78, 37],
      [78, 82],
    ]),
    '描好了！',
  );
  const dot = canvasFor('i');
  const paths = course.strokes.i.map((s) => s.split(' ').map((p) => p.split(',').map(Number)));
  dot(paths[0]);
  assert.equal(dot([paths[1][0]]), '描好了！');
});


test('同一台词按角色和语言取音，旧表中的通用录音可继续导入', () => {
  const lang = 'zh-CN', text = '再试一下。';
  const shared = gameRecordingName(lang, text), first = gameRecordingName(lang, text, 'first');
  const catalog = { theme: { voice_clips: { [lang]: { [text]: 'stock' } } }, recordings: { [shared]: 'old-sheet', [first]: 'first-take' }, courseNarration: { [shared]: 'course' } };
  assert.equal(gameClip(catalog, lang, text, 'first'), 'first-take');
  assert.equal(gameClip(catalog, lang, text, 'second'), 'old-sheet');
  assert.equal(gameClip(catalog, lang, text), 'old-sheet');
  assert.equal(gameClip(catalog, 'en-US', text, 'first'), undefined);
  delete catalog.recordings[shared];
  assert.equal(gameClip(catalog, lang, text, 'second'), 'stock');
  delete catalog.theme.voice_clips[lang][text];
  assert.equal(gameClip(catalog, lang, text, 'second'), 'course');
});
