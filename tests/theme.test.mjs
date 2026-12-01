import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import test from 'node:test';
import {
  selectTheme,
  sceneForLevel,
  poseImage,
  levelIntro,
  clearLine,
} from '../game/src/themes.js';
import { parentView, collectionView } from '../game/src/reports-view.js';
import { mapView } from '../game/src/map-view.js';
import { playView } from '../game/src/play-view.js';
import { respond, startSession } from '../game/src/session.js';
const game = new URL('../game/', import.meta.url);
const read = async (file) => JSON.parse(await readFile(new URL(file, game)));
const source = {
  data: await read('assets/levels.json'),
  art: await read('assets/art-index.json'),
};

test('全部主题、关卡场景、角色姿态和收藏图均可从离线包解析', async () => {
  const urls = new Set();
  for (const id of Object.keys(source.data.theme_packs)) {
    const catalog = selectTheme(source, id);
    assert.ok(catalog.rewards.length > 0);
    assert.deepEqual(
      catalog.rewards.map((r) => r.need),
      source.data.reward_thresholds,
    );
    for (const r of [...catalog.rewards, catalog.style.boss])
      if (!r.symbol) urls.add(r.image);
    for (const track of Object.values(catalog.subjects)) {
      for (const l of track.levels) {
        urls.add(sceneForLevel(catalog, l));
        assert.ok(catalog.theme.skill_slots[l.skill_slot][l.subject]);
      }
      urls.add(track.map.image);
      if (track.actor.portrait) urls.add(track.actor.portrait);
      for (const [actor, moves] of [
        [track.actor, ['ready', 'cast', 'guard']],
        [track.enemy, ['ready', 'recoil', 'counter']],
      ]) {
        if (actor.symbol) continue;
        urls.add(actor.image);
        for (const move of moves) urls.add(poseImage(actor, move));
      }
    }
  }
  for (const url of urls) {
    assert.match(url, /^\.\/(art|assets)\//);
    await access(new URL(url, game));
  }
});

test('只添加第三个剧情包就能选择、进关、出招、结算和收集，切换期间不修改其他主题', () => {
  const scenario = structuredClone(source);
  const base = selectTheme(scenario, 'no-such-theme');
  const pack = structuredClone(scenario.data.theme_packs.forest_squad_v1);
  pack.presentation.label = '星星队';
  pack.heroes.hero_math.name = '星星船长';
  pack.presentation.tracks.math.actor.symbol = '🚀';
  pack.level_dialogue_overrides['Z-002'] = {
    intro: '出发吧！',
    clear: '抵达空间站！',
  };
  pack.skill_slots.ult_slot_01.math = '流星雨';
  scenario.data.theme_packs.stars = pack;
  const catalog = selectTheme(scenario, 'stars');
  assert.match(parentView(catalog, { records: {} }), /data-value="stars">星星队/);
  const track = catalog.subjects.math,
    l = track.levels[1];
  assert.equal(base.subjects.math.name, '赛罗奥特曼');
  assert.equal(track.levels, base.subjects.math.levels);
  assert.match(mapView(catalog, { records: {} }, 'math', 1, l), /星星船长/);
  const s = startSession(l, catalog.battle);
  assert.match(playView(catalog, track, s), /出发吧！/);
  assert.equal(levelIntro(catalog, l), '出发吧！');
  respond(s, 'begin');
  for (const o of s.task.objects.slice(0, s.task.goal)) respond(s, 'drop', 'goal', o.id);
  respond(s, 'check');
  assert.equal(s.phase, 'result');
  assert.match(playView(catalog, track, s), /抵达空间站！/);
  const {scene_activity, ...legacy} = l;
  const duel = startSession(legacy,catalog.battle); respond(duel,'begin');
  for (const o of duel.task.objects.slice(0,duel.task.goal)) respond(duel,'object',o.id);
  respond(duel,'check');
  assert.match(playView(catalog,track,duel), /🚀/);
  for (const r of duel.battle.rounds) { respond(duel,'answer',r.answer); respond(duel,'cast-steady'); }
  assert.match(playView(catalog,track,duel), /流星雨/);
  assert.equal(clearLine(catalog, l), '抵达空间站！');
  assert.match(collectionView(catalog, {}), /魔法树叶手杖/);
});

test('未知招式在解析主题时指明主题与学科', () => {
  const scenario = structuredClone(source);
  scenario.data.theme_packs.forest_squad_v1.presentation.tracks.math.actor.effect =
    'missing';
  assert.throws(
    () => selectTheme(scenario, 'forest_squad_v1'),
    /forest_squad_v1\/math.*missing/,
  );
});
