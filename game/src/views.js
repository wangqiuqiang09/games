import { playable, rewards } from './catalog.js';
import { forest, setting } from './themes.js';
import { battleForm, currentRound } from './battle.js';
import { beamFX } from './beam.js';
import { face } from './session.js';

const paths = {
  book: '<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zM12 6v14"/>',
  bolt: '<path d="m14 2-10 12h7l-1 8 10-13h-7z"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5"/>',
  branch:
    '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10m12-10c0 6-6 7-12 7"/>',

  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  box: '<path d="m3 8 9-5 9 5v10l-9 4-9-4zM3 8l9 5 9-5m-9 5v9M8 5.2l9 5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zm13 0 5 6m0-6-5 6"/>',
  play: '<path d="m8 4 12 8-12 8z" fill="currentColor" stroke-linejoin="round"/>',
  flag: '<path d="M5 21V4m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0"/>',
  star: '<path d="m12 2 2.9 6 6.6.9-4.8 4.7 1.2 6.6-5.9-3.1-5.9 3.1 1.2-6.6L2.5 8.9l6.6-.9z"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
};
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${paths[name]}</svg>`;
export const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const attr = (action, value = '') =>
  `data-action="${action}" data-value="${esc(value)}"`;
export const button = (action, text, value = '', css = 'secondary') =>
  `<button type="button" class="${css}" ${attr(action, value)}>${text}</button>`;
const heroImg = (catalog, track, pose, cls = '') =>
  catalog.isForest
    ? `<span aria-hidden="true" class="forest-hero ${cls}">${forest.heroes[track.hero]}</span>`
    : `<img alt="" class="${cls}" src="${catalog.heroes[`${track.hero}_${pose}`]}">`;
const pad = (number) => String(number).padStart(2, '0');
const chapterName = (chapter) => (chapter === 1 ? '第一章' : '第二章');
const masteryLabel = {
  seen_demo: '看过伙伴示范',
  prompted: '在提示下完成',
  independent: '独立完成',
  transfer: '换情境完成',
};
export const learned = (records) =>
  Object.values(records).filter((r) =>
    ['independent', 'transfer'].includes(r.best),
  ).length;

const mapScenes = {
  chinese: ['./art/map/bgTiga.jpg', '超古代金字塔'],
  math: ['./art/map/bgZero.jpg', '等离子火花塔'],
  english: ['scene_19', '火星遗迹温室'],
  pinyin: ['scene_03', '星云庄秘密基地'],
};
function mapPortrait(catalog, track) {
  if (catalog.isForest)
    return track.hero === 'tiga'
      ? '<img alt="" src="./art/map/fox.jpg">'
      : heroImg(catalog, track, 'idle');
  if (['tiga', 'zero'].includes(track.hero))
    return `<img alt="" src="./art/map/${track.hero}.jpg">`;
  return heroImg(catalog, track, 'idle');
}
function trackBar(catalog, trackId) {
  return `<div class="track-switch" aria-label="选择剧集">${Object.entries(
    catalog.subjects,
  )
    .map(
      ([id, t]) =>
        `<button ${attr('track', id)} aria-pressed="${id === trackId}">${esc(t.name.replace('奥特曼', ''))}${id === 'chinese' ? '汉字' : t.subjectName}</button>`,
    )
    .join('')}</div>`;
}
function chapterBar(chapter) {
  return `<div class="switch" aria-label="选择章节">${[1, 2].map((n) => `<button ${attr('chap', n)} aria-pressed="${n === chapter}" class="${n === chapter ? 'selected' : ''}">${chapterName(n)}</button>`).join('')}</div>`;
}
function missionType(l) {
  if (l.rhythm_type === 'tokusatsu_climax')
    return Number(l.level_id.split('-')[1]) % 10 === 0 ? '章末决战' : '守护战';
  if (l.gameplay_mode.startsWith('coop_parent')) return '亲子接力';
  if (l.gameplay_mode.startsWith('coop_')) return '伙伴合作';
  return '日常守护';
}
function sceneForLevel(catalog, level) {
  return catalog.scenes[
    catalog.isForest
      ? forest.chapters[level.subject]
      : level.scene_slot.match(/^scene_\d+/)[0]
  ];
}
function statusOf(l, records) {
  return records[l.level_id]?.cleared
    ? '已通关'
    : playable(l)
      ? '可试玩'
      : '待开放';
}
function mapNode(catalog, track, l, current, records) {
  const record = records[l.level_id];
  const n = Number(l.level_id.split('-')[1]);
  const boss = n % 10 === 0,
    selected = l === current;
  const state = record?.cleared ? 'done' : playable(l) ? 'open' : 'future';
  const mark = boss
    ? catalog.isForest
      ? '🐻'
      : '<img class="boss-face" alt="" src="./art/map/monster.jpg">'
    : pad(n);
  const type = l.gameplay_mode.startsWith('coop')
    ? 'cooperative'
    : l.rhythm_type === 'tokusatsu_climax'
      ? 'climax'
      : '';
  return `<button type="button" class="node ${state} ${type} ${selected ? 'current' : ''}" ${attr('select', l.level_id)} aria-pressed="${selected}" aria-label="第${n}关 ${esc(setting(catalog, l.title))}，${statusOf(l, records)}">
    <span class="node-tile">${selected ? `<span class="node-hero">${mapPortrait(catalog, track)}</span>` : ''}<strong>${mark}</strong>${record?.cleared ? `<i>${esc(record.lastTier || '✓')}</i>` : state === 'future' ? `<i>${icon('lock')}</i>` : ''}</span><span class="node-title">${esc(setting(catalog, l.title))}</span></button>`;
}
function mapShortcuts() {
  return `<div class="map-shortcuts" aria-label="冒险快捷入口">${button('battle', icon('bolt') + '战斗充能', '', 'shortcut')}${button('partners', icon('team') + '携手合作', '', 'shortcut')}${button('branches', icon('branch') + '分支图鉴', '', 'shortcut')}</div>`;
}
export function mapView(catalog, progress, trackId, chapter, level) {
  const track = catalog.subjects[trackId];
  const levels = track.levels.filter((l) => l.chapter === chapter);
  const completed = levels.filter(
    (l) => progress.records[l.level_id]?.cleared,
  ).length;
  const [scene, place] = catalog.isForest
    ? ['./art/map/bgCosmos.jpg', '彩虹森林']
    : mapScenes[trackId];
  const photo = catalog.scenes[scene] || scene;
  const hero = track.name.replace('奥特曼', '');
  const title = esc(setting(catalog, level.title));
  const index = Number(level.level_id.split('-')[1]);
  return `<section class="adventure-map" aria-label="${place}冒险地图" style="--scene:url('${photo}')">
    <div class="map-hud">${trackBar(catalog, trackId)}${button('menu', icon('map') + '基地', '', 'map-parent')}</div>
    <div class="chapter-hud">${chapterBar(chapter)}</div>
    <div class="field"><div class="field-hero">${heroImg(catalog, track, 'idle')}</div>
      <div class="story-bubble"><div><small>${hero} · 第 ${index} 关 · ${missionType(level)}</small><h2>${title}</h2></div>
      ${playable(level) ? button('play', icon('play') + (progress.records[level.level_id]?.cleared ? '再玩一次' : '出发'), level.level_id, 'launch') : '<span class="preview-only">待开放</span>'}</div>
    </div>
    <div class="route-hud"><div class="route-caption"><span>${icon('pin')} ${place}</span><span>${chapterName(chapter)} · 已通关 ${completed}/${levels.length}</span></div>
      <div class="map-route" tabindex="0" aria-label="本章十关路线，可横向滑动">${levels.map((l) => mapNode(catalog, track, l, level, progress.records)).join('')}</div>
      <div class="map-dock"><span class="identity">${mapPortrait(catalog, track)}${catalog.isForest ? '森林探险队' : '光之国守护队'}</span>${mapShortcuts()}</div>
    </div></section>`;
}
export function levelsView(catalog, progress, trackId, chapter) {
  const track = catalog.subjects[trackId];
  return `<section class="handbook"><div class="map-heading"><h1>关卡手册</h1>${button('map', '返回地图')}</div><div class="handbook-bar">${trackBar(catalog, trackId)}${chapterBar(chapter)}</div>
    <div class="mission-grid">${track.levels
      .filter((l) => l.chapter === chapter)
      .map(
        (l) =>
          `<article class="mission-entry"><img loading="lazy" alt="" src="${sceneForLevel(catalog, l)}"><div><small>${l.level_id} · ${missionType(l)} · ${statusOf(l, progress.records)}</small><h2>${esc(setting(catalog, l.title))}</h2><p>${esc(setting(catalog, l.task_prompt))}</p>${playable(l) ? button('play', '出战试玩', l.level_id, 'launch') : button('locate', '在地图上查看', l.level_id, 'file-link')}</div></article>`,
      )
      .join('')}</div></section>`;
}
const outcomes = {
  S: ['闪耀之光', '连续击破三层敌盾，全程零次格挡。'],
  A: ['守护成功', '光盾格挡一次，继续充能完成守护。'],
  B: ['伙伴援手', '格挡两次或更多，跟随金光提示完成守护。'],
};
export function branchesView(catalog, track, records) {
  return `<section class="sheet"><div class="section-head"><h1>分支图鉴</h1>${button('map', '返回地图')}</div><p>${track.name} · 每一条故事路线都能继续前进。</p><div class="branch-list">${Object.entries(
    outcomes,
  )
    .map(([tier, [title, desc]]) => {
      const matches = track.levels.filter(
        (l) =>
          records[l.level_id]?.cleared && records[l.level_id].lastTier === tier,
      );
      return `<article><b>${tier}</b><div><h2>${title}</h2><p>${desc}</p><small>${matches.length ? '本路线的通关记录：' + matches.map((l) => esc(setting(catalog, l.title))).join('、') : '尚无此结局记录'}</small></div></article>`;
    })
    .join('')}</div></section>`;
}
export function shortcutsView(catalog, trackId, kind) {
  const isPartner = kind === 'partners';
  const title = isPartner ? '携手合作' : '战斗充能';
  const tracks = Object.entries(catalog.subjects).sort(
    ([a], [b]) => Number(b === trackId) - Number(a === trackId),
  );
  return `<section class="sheet"><div class="section-head"><h1>${title}</h1>${button('map', '返回地图')}</div><div class="mission-grid shortcuts-list">${tracks.flatMap(([, t]) => t.levels.filter((l) => playable(l) && (isPartner ? l.gameplay_mode.startsWith('coop_') : l.rhythm_type === 'tokusatsu_climax')).map((l) => `<article class="mission-entry"><img alt="" src="${sceneForLevel(catalog, l)}"><div><small>${t.name} · ${l.level_id}</small><h2>${esc(setting(catalog, l.title))}</h2>${button('play', title, l.level_id, 'launch')}</div></article>`)).join('')}</div></section>`;
}

const shapeNames = { circle: '圆形', square: '方形', triangle: '三角形' };
const shapeIcons = { circle: '🔵', square: '🟦', triangle: '🔺' };
function targetText(task) {
  if (task.target)
    return task.target.items
      ? `${task.target.items} 个苹果`
      : face(task.target).word;
  if (task.kind === 'sequence') return task.targets.join('、');
  if (task.kind === 'memory') return '把图和字配成对';
  if (task.kind === 'shape') return '圆形、方形、三角形';
  if (task.kind === 'shield')
    return Object.entries(task.needs)
      .map(([shape, n]) => `${n} 个${shapeNames[shape]}`)
      .join('和');
  return `${task.goal}`;
}
function teachingExample(task) {
  if (task.target)
    return task.target.items
      ? task.target.icon.repeat(task.target.items)
      : `${face(task.target).icon}　${face(task.target).word}`;
  if (task.kind === 'count' || task.kind === 'load')
    return task.objects[0].icon.repeat(task.goal);
  if (task.kind === 'shape')
    return task.slots.map((shape) => shapeIcons[shape]).join('　');
  if (task.kind === 'shield')
    return Object.entries(task.needs)
      .map(([shape, n]) => shapeIcons[shape].repeat(n))
      .join('　');
  if (task.kind === 'memory')
    return task.objects
      .filter((o) => o.id.endsWith('_word'))
      .map(
        (o) =>
          task.objects.find((p) => p.pair === o.pair && p !== o).value +
          ' ' +
          o.value,
      )
      .join('　');
  return targetText(task);
}
export const spokenTarget = (task) =>
  targetText(task).replace(/[^\p{L}\p{N} 、]/gu, '');

export function board(s, catalog) {
  const { task: t } = s;
  let slots = '',
    extra = '',
    prompt = '';
  const isDrop = ['place', 'shape', 'sequence', 'load'].includes(t.kind);
  const target = (name, text) =>
    `<button class="slot" data-slot="${name}" ${attr('drop', name)}>${text}</button>`;
  if (t.kind === 'place') slots = target('goal', '◎　放到这里');
  if (t.kind === 'sequence')
    slots = target('goal', `◎　放入 ${esc(t.targets[s.step])}`);
  if (t.kind === 'shape')
    slots = t.slots
      .map((shape) =>
        target(
          shape,
          shapeIcons[shape] +
            ' ' +
            shapeNames[shape] +
            (s.used.has(t.objects.find((o) => o.shape === shape).id)
              ? ' ✓'
              : ''),
        ),
      )
      .join('');
  if (t.kind === 'load') {
    slots = target(
      'goal',
      `${catalog.isForest ? '热气球吊篮' : '飞船货舱'} · ${s.used.size} ${catalog.isForest ? '颗' : '块'}`,
    );
    extra = button('check', '检查货舱', '', 'primary small');
    prompt = '点能量石装入或取出，装好后检查货舱。';
  }
  if (t.kind === 'shield') {
    prompt = '点晶石装入护盾，可以取出再试。';
    extra =
      `<div class="choices">${t.objects.map((o) => button('remove', `取出一块${shapeNames[o.shape]}`, o.id)).join('')}</div>` +
      button('check', '检查护盾', '', 'primary small');
  }
  if (t.kind === 'count') prompt = `已经点亮 ${s.used.size} / ${t.goal} 颗星。`;
  if (isDrop && !prompt) prompt = '拖到对应位置，也可以先点物品，再点位置。';
  if (t.kind === 'memory')
    prompt = `翻开一张图卡和一张字卡，已配对 ${s.used.size / 2} / ${t.goal} 组。`;
  const choices = t.objects
    .map((o, i) => {
      const { icon: mark, word } = face(o);
      const used = s.used.has(o.id),
        chosen = s.selected === o.id || s.open.includes(o.id);
      let content = `${mark ? `<em>${mark}</em>` : ''}${esc(word)}`;
      if (o.items)
        content = `<span class="fruit">${o.icon.repeat(o.items)}</span>`;
      if (t.kind === 'count')
        content = `<em>${used ? '🌟' : '⭐'}</em>${used ? '已点亮' : ''}`;
      if (t.kind === 'load')
        content = `<em>${catalog.isForest ? '🌰' : '💎'}</em>${used ? '已装入' : setting(catalog, '能量石')}`;
      if (t.kind === 'shield')
        content = `<em>${shapeIcons[o.shape]}</em>${shapeNames[o.shape]} × ${s.counts[o.id] || 0}`;
      if (t.kind === 'memory')
        content =
          used || chosen
            ? esc(o.value)
            : `<span class="cardback">✦</span> ${i + 1}`;
      const highlight =
        s.hint >= 2 &&
        (o === t.target ||
          (t.kind === 'sequence' && o.label === t.targets[s.step]) ||
          (t.kind === 'count' && !used));
      return `<button class="choice ${chosen ? 'picked' : ''} ${used ? 'used' : ''} ${highlight ? 'highlight' : ''}" ${attr('object', o.id)} ${isDrop ? 'data-movable' : ''} ${used && t.kind !== 'load' ? 'disabled' : ''}>${content}</button>`;
    })
    .join('');
  return `<p class="instructions">${esc(setting(catalog, prompt))}</p><div class="choices">${choices}</div>${slots ? `<div class="slots">${slots}</div>` : ''}${extra}`;
}

const enemies = {
  chinese: ['mon_golza_shield', '哥尔赞'],
  math: ['mon_darklops_clone', '黑暗洛普斯'],
  english: ['mon_eleking_friendly', '艾雷王'],
  pinyin: ['mon_gazort_sound', '加佐特'],
};
function monster(catalog, subject, pose) {
  const [id, name] = enemies[subject];
  return catalog.isForest
    ? ['<span class="forest-fighter">🐻</span>', '调皮的小熊']
    : [
        `<img src="${pose ? `./art/combat/${id.split('_')[1]}-${pose}.webp` : catalog.items[id]}" alt="">`,
        name,
      ];
}
function arenaWorld(catalog, track, level) {
  const [enemyId] = enemies[level.subject];
  return `<div class="arena-world" aria-hidden="true" data-hero="${track.hero}" data-emblem="${catalog.isForest ? forest.heroes[track.hero] : ''}" data-enemy="${enemyId.split('_')[1]}" data-backdrop="${sceneForLevel(catalog, level)}"></div>`;
}
function combatPortrait(catalog, track, pose) {
  return catalog.isForest
    ? heroImg(catalog, track, 'idle')
    : `<img src="./art/combat/${track.hero}-${pose}.webp" alt="">`;
}
const roundLabels = ['看图出招', '独立辨认', '情境运用'];
function combatView(catalog, track, s) {
  const b = s.battle,
    l = s.level,
    round = currentRound(s);
  const ready = s.phase === 'ready',
    won = s.phase === 'result';
  const blocked = b.effect === 'shield';
  const [enemyArt, enemyName] = monster(
    catalog,
    l.subject,
    blocked ? 'counter' : b.effect === 'beam' ? 'recoil' : 'ready',
  );
  const skill = catalog.theme.skill_slots[l.skill_slot][l.subject];
  const hero = track.name.replace('奥特曼', '');
  const form = catalog.isForest ? '' : battleForm(s);
  const showRay = b.effect === 'beam';
  const meter = (filled) =>
    `<span class="segments" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= filled ? 'lit' : ''}"></i>`).join('')}</span>`;
  let controls;
  if (won) {
    controls = `<div class="stage-label ribbon dark">${s.result.tier} 级 · 格挡 ${b.blocks} 次</div>
      <h2>${outcomes[s.result.tier][0]}</h2><p>${esc(setting(catalog, l.title))} · 已通关</p>
      <div class="actions">${button('map', '回到地图')}${s.next ? button('play', '进入下一关', s.next.level_id, 'primary') : button('collection', '打开收藏柜', '', 'primary')}</div>`;
  } else if (ready) {
    controls = `<div class="stage-label">必杀时刻</div><h2>三层护盾全破了！</h2>
      ${button('finish', `释放必杀技<strong>${esc(skill)}</strong>`, '', 'ultimate')}`;
  } else {
    const hint = s.tier === 'B' || blocked;
    const choices = round.options
      .map((o) => {
        const highlight = hint && o.word === round.answer;
        const mark =
          (b.charge === 0 || highlight) && o.icon
            ? `<span aria-hidden="true">${esc(o.icon)}</span>`
            : '';
        return button(
          'answer',
          `${mark}${esc(o.word)}`,
          o.word,
          `attack-card${highlight ? ' guided' : ''}`,
        );
      })
      .join('');
    controls = `<div class="round-line"><span class="stage-label">第 ${b.charge + 1} 击 · ${roundLabels[b.charge]}</span>${button('listen', icon('sound') + '听题', '', 'battle-tool')}</div>
      <h2>${esc(setting(catalog, round.prompt))}</h2>${round.picture ? `<div class="question-picture">${esc(catalog.isForest ? round.picture.replaceAll('💎', '🌰') : round.picture)}</div>` : ''}
      ${s.coopMode === 'family' && !s.shieldReady ? button('support', '请家长点亮护盾', '', 'primary') : `<div class="attack-grid" data-count="${round.options.length}" style="--choices:${round.options.length}">${choices}</div>`}
      ${button('review', icon('book') + '回去学一学', '', 'battle-tool')}`;
  }
  let feedback = b.combo > 0 ? `${b.combo} 连击` : '';
  if (blocked) feedback = '光盾格挡 · 试试发光的答案';
  if (won) feedback = skill;
  return `<section class="stage fight-screen" data-effect="${won ? 'ultimate' : b.effect}" style="--scene:url('${sceneForLevel(catalog, l)}')">
    ${arenaWorld(catalog, track, l)}<div class="stage-top">${button(won ? 'map' : 'back', icon('map') + '地图', '', 'arena-back')}<strong>${esc(setting(catalog, l.title))}</strong></div>
    <div class="arena">
      <div class="battle-hud"><div class="hero-meter"><span>${esc(hero)}${form ? ` · ${form}` : ''}</span><b><i class="timer-lamp"></i>能量 ${b.charge}/3</b>${meter(b.charge)}</div><div class="enemy-meter"><span>${esc(enemyName)}</span><b>敌盾 ${3 - b.charge}/3</b>${meter(3 - b.charge)}</div></div>
      <div class="duel"><figure class="fighter player">${combatPortrait(catalog, track, blocked ? 'guard' : showRay ? 'cast' : 'ready')}<figcaption>${esc(hero)}</figcaption></figure>
        ${showRay ? `<div class="ray-path">${beamFX(track.hero, b.charge, won, catalog.isForest)}</div>` : ''}
        <figure class="fighter enemy">${enemyArt}<figcaption>${esc(enemyName)}</figcaption></figure></div>
      <div class="impact-caption" role="status">${esc(feedback)}</div>
    </div>
    <div class="stage-panel battle-controls">${controls}</div></section>`;
}

export function playView(catalog, track, s) {
  if (['fight', 'ready', 'result'].includes(s.phase))
    return combatView(catalog, track, s);
  const l = s.level,
    coop = l.gameplay_mode.startsWith('coop_');
  const scene = sceneForLevel(catalog, l);
  const phaseNames = {
    teach: s.battle ? '战中复习' : '战前学一学',
    trace: '描一描',
    act: '战前练习',
    model: '伙伴示范',
  };
  const beginText = s.battle ? '回到战斗' : '动手练习';
  let content = '';
  if (s.phase === 'teach') {
    const intro =
      catalog.theme.level_dialogue_overrides[l.level_id]?.intro ||
      setting(catalog, l.task_prompt);
    content = `<h2>${esc(setting(catalog, l.title))}</h2><p>${esc(intro)}</p><div class="teach-target">${esc(catalog.isForest && s.task.kind === 'load' ? '🌰'.repeat(s.task.goal) : teachingExample(s.task))}</div><div class="actions">
      ${button('listen', icon('sound') + '听一听')}${l.tracing_policy.target_glyph ? button('trace', '描一描') : ''}${button('begin', beginText, '', 'primary')}</div>`;
  } else if (s.phase === 'trace') {
    content = `<h2>跟着轮廓描一描</h2><div class="trace-pad"><span>${esc(l.tracing_policy.target_glyph)}</span><canvas width="256" height="256" aria-label="自由描画区"></canvas></div><div class="actions">${button('trace', '重画')}${button('begin', beginText, '', 'primary')}</div>`;
  } else if (s.phase === 'model') {
    content = `<h2>和伙伴一起做</h2><p>${esc(setting(catalog, l.task_prompt))}</p><div class="teach-target">${esc(catalog.isForest && s.task.kind === 'load' ? '🌰'.repeat(s.task.goal) : teachingExample(s.task))}</div>${button('fight', '变身出战', '', 'primary')}`;
  } else if (s.phase === 'act') {
    const partner = coop
      ? `<div class="coop"><strong>${track.partner} · 携手合作</strong>${button('coop', s.coopMode === 'partner' ? '切换亲子接力' : '切换伙伴协作')}${s.coopMode === 'family' && !s.shieldReady ? button('support', '家长点亮护盾') : '<span>护盾已就绪 ✓</span>'}</div>`
      : '';
    content = `<h2>${esc(setting(catalog, l.task_prompt))}</h2>${partner}${board(s, catalog)}<p class="feedback" role="status">${esc(s.message)}</p><div class="actions">${button('listen', icon('sound') + '再听一次')}${button('hint', '伙伴提示')}${s.hint >= 3 ? button('assist', '和伙伴一起完成') : ''}</div>`;
  }
  const [enemyArt, enemyName] = monster(catalog, l.subject);
  return `<section class="stage" style="--scene:url('${scene}')">${arenaWorld(catalog, track, l)}<div class="stage-top">${button('back', icon('map') + '返回地图')}<span>${l.level_id} · ${track.subjectName}</span></div>
    <div class="stage-art">${heroImg(catalog, track, 'idle', 'stage-hero')}${s.phase === 'teach' ? `<figure class="opponent intro-enemy">${enemyArt}<figcaption>${esc(enemyName)}</figcaption></figure>` : ''}</div>
    <div class="stage-panel"><div class="stage-label">${track.name}　/　${phaseNames[s.phase]}</div>${content}</div></section>`;
}

export function collectionView(catalog, records) {
  const count = learned(records);
  return `<section class="sheet"><div class="section-head"><h1>光之收藏柜</h1>${button('map', '返回地图')}</div><p>已独立完成 ${count} 个关卡，收集了 ${rewards.filter((r) => count >= r.need).length} / ${rewards.length} 件藏品。</p><div class="rewards">${rewards.map((r, i) => `<article class="reward ${count >= r.need ? '' : 'locked'}">${catalog.isForest ? `<span class="forest-item">${forest.items[i]}</span>` : `<img src="${catalog.items[r.id]}" alt="">`}<h2>${catalog.isForest ? forest.names[i] : r.name}</h2><span>${count >= r.need ? '已收藏' : `独立完成 ${r.need} 关解锁`}</span></article>`).join('')}</div></section>`;
}
export function parentView(catalog, records) {
  const all = Object.values(catalog.subjects).flatMap((t) => t.levels);
  const entries = all.filter((l) => records[l.level_id]);
  return `<section class="sheet"><div class="section-head"><h1>家长中心</h1>${button('map', '返回地图')}</div><div class="theme-control"><strong>故事主题</strong><div class="switch">${button('theme', '奥特曼海湾', 'ultraman_bay_v1', catalog.isForest ? '' : 'selected')}${button('theme', '森林探险队', forest.id, catalog.isForest ? 'selected' : '')}</div></div><p>剧情已通关 ${entries.filter((l) => records[l.level_id].cleared).length} 关，独立完成 ${learned(records)} 关。</p>
    ${
      entries.length
        ? `<div class="report">${entries
            .map((l) => {
              const r = records[l.level_id];
              return `<article><b>${l.level_id} · ${esc(setting(catalog, l.title))}</b><span>${masteryLabel[r.best]} · ${r.cleared ? '剧情已通关' : '已开始学习'}</span></article>`;
            })
            .join('')}</div>`
        : '<p>孩子开始第一个任务后，这里会显示学习记录。</p>'
    }</section>`;
}
