import { sceneView } from './scene-view.js';
import { activeRecognition } from './recognition.js';
import { canTrace } from './session.js';
import { practiceBoard } from './practice-board.js';
import { levelNumber, nextPlayable } from './course.js';
import {
  levelIntro,
  levelTitle,
  clearLine,
  sceneForLevel,
  poseImage,
  battleForm,
} from './themes.js';
import { canUseStar, currentRound } from './battle.js';
import { chargePanel, starVolley } from './charge-view.js';
import { beamFX } from './beam.js';
import { face, shapeNames, targetText } from './tasks.js';
import { icon, esc, attr, button, illustration, heroImg } from './ui.js';

const shapeIcons = { circle: '🔵', square: '🟦', triangle: '🔺' };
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
function board(s, catalog) {
  const { task: t } = s;
  if (t.kind === 'practice') return practiceBoard(s, catalog);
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
      `${esc(catalog.style.cargo.container)} · ${s.used.size} ${esc(catalog.style.cargo.unit)}`,
    );
    extra = button('check', esc(catalog.style.cargo.check), '', 'primary small');
    prompt = catalog.style.cargo.prompt;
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
        content = `<em>${esc(catalog.style.cargo.icon)}</em>${used ? '已装入' : esc(catalog.style.cargo.item)}`;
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
  return `<p class="instructions">${esc(catalog.text(prompt))}</p><div class="choices">${choices}</div>${slots ? `<div class="slots">${slots}</div>` : ''}${extra}`;
}

function monster(track, pose) {
  const enemy = track.enemy;
  return [
    illustration(
      { ...enemy, image: pose ? poseImage(enemy, pose) : enemy.image },
      '',
      'enemy-symbol',
    ),
    enemy.name,
  ];
}
const arenaWorld = '<div class="arena-world" aria-hidden="true"></div>';
function combatPortrait(track, pose) {
  return illustration(
    { ...track.actor, image: poseImage(track.actor, pose) },
    '',
    'actor-symbol',
  );
}
function combatView(catalog, track, s) {
  const b = s.battle,
    l = s.level,
    round = currentRound(s);
  const ready = s.phase === 'ready',
    won = s.phase === 'result';
  const blocked = b.effect === 'shield';
  const [enemyArt, guardName] = monster(
    track,
    blocked ? 'counter' : b.effect === 'beam' ? 'recoil' : 'ready',
  );
  const boss = track.arcBattles[levelNumber(l)]?.boss;
  const enemyName = boss ? `${boss} · 护盾` : guardName;
  const skill = catalog.theme.skill_slots[l.skill_slot][l.subject];
  const hero = track.shortName;
  const form = battleForm(track.actor, s);
  const showRay = b.effect === 'beam';
  const meter = (filled) =>
    `<span class="segments" aria-hidden="true">${b.rounds.map((_, i) => `<i class="${i < filled ? 'lit' : ''}"></i>`).join('')}</span>`;
  let controls;
  if (won) {
    const next = nextPlayable(track.levels, l);
    controls = `<div class="stage-label ribbon dark">${s.result.tier} 级 · 格挡 ${b.blocks} 次</div>
      <h2>${esc(catalog.text(s.rules.grades.find((g) => g.tier === s.result.tier).title))}</h2><p>${esc(levelTitle(catalog, l))} · 已通关</p><p>${esc(clearLine(catalog, l))}</p>
      <div class="actions">${button('map', '回到地图')}${next ? button('play', '进入下一关', next.level_id, 'primary') : button('collection', '打开收藏柜', '', 'primary')}</div>`;
  } else if (s.phase === 'charge') {
    controls = chargePanel(s);
  } else if (ready) {
    controls = `<div class="stage-label">必杀时刻</div><h2>${esc(catalog.text(s.rules.ready))}</h2>
      ${button('finish', `释放必杀技<strong>${esc(skill)}</strong>${s.stars ? `<small>★ 星光追击 ×${s.stars}</small>` : ''}`, '', 'ultimate')}`;
  } else {
    const hint = s.tier === 'B' || blocked || b.hinted;
    const choices = round.options
      .map((o) => {
        const highlight = hint && o.word === round.answer;
        const mark =
          (b.charge === 0 || highlight) && (o.icon || o.pips)
            ? o.pips ? `<span class="pip-face pips-${o.pips}" aria-hidden="true">${'<i></i>'.repeat(o.pips)}</span>` : `<span aria-hidden="true">${esc(o.icon)}</span>`
            : '';
        return button(
          'answer',
          `${mark}${esc(o.word)}`,
          o.word,
          `attack-card${highlight ? ' guided' : ''}`,
        );
      })
      .join('');
    const clue = canUseStar(s) ? button('star-clue', '★ 用 1 星提示', '', 'battle-tool star-clue') : '';
    controls = `<div class="round-line"><span class="stage-label">第 ${b.charge + 1} 击 · ${esc(catalog.text(s.rules.round_labels[b.charge]))}</span><h2>${esc(catalog.text(round.prompt))}</h2><div class="round-tools">${clue}${button('review', icon('book') + '复习', '', 'battle-tool')}</div></div>${round.picture ? `<div class="question-picture">${esc(s.task.kind === 'load' ? round.picture.replaceAll(s.task.objects[0].icon, catalog.style.cargo.icon) : round.picture)}</div>` : ''}
      ${s.coopMode === 'family' && !s.shieldReady ? button('support', '请家长点亮护盾', '', 'primary') : `<div class="attack-grid" data-count="${round.options.length}" style="--choices:${round.options.length}">${choices}</div>`}`;
  }
  let feedback = showRay && b.starHit ? '★ +1，留到最后能追击' : b.combo > 0 ? `${b.combo} 连击` : '';
  if (blocked) feedback = '光盾格挡 · 试试发光的答案';
  if (s.phase === 'fight' && b.hinted && !blocked) feedback = '星星点亮了答案';
  if (won) feedback = s.stars ? `${skill} · ${s.stars} 星追击` : skill;
  return `<section class="stage fight-screen" data-effect="${won ? 'ultimate' : b.effect}" style="--scene:url('${sceneForLevel(catalog, l)}');--attack-time:${s.rules.attack_ms}ms;--finish-time:${s.rules.finish_ms}ms">
    ${arenaWorld}<div class="stage-top">${button(won ? 'map' : 'back', icon('map') + '地图', '', 'arena-back')}<strong>${esc(levelTitle(catalog, l))}</strong>
      <div class="battle-hud"><div class="hero-meter"><span>${esc(hero)}${form ? ` · ${esc(form.name)}` : ''}</span><b><i class="timer-lamp"></i>能量 ${b.charge}/${b.rounds.length}${s.stars ? `<small class="hud-stars" aria-label="已攒 ${s.stars} 星">★ ${s.stars}</small>` : ''}</b>${meter(b.charge)}</div><div class="enemy-meter"><span>${esc(enemyName)}</span><b>敌盾 ${b.rounds.length - b.charge}/${b.rounds.length}</b>${meter(b.rounds.length - b.charge)}</div></div>
      ${s.phase === 'fight' || s.phase === 'charge' ? button('listen', icon('sound') + (s.phase === 'charge' ? '听玩法' : '听题'), '', 'arena-back listen-round') : ''}</div>
    <div class="arena">
      <div class="duel"><figure class="fighter player${form?.tint ? ' tinted' : ''}"${form?.tint ? ` style="--form-tint:${form.tint}"` : ''}>${combatPortrait(track, blocked ? 'guard' : showRay || s.pulse ? 'cast' : 'ready')}<figcaption>${esc(hero)}</figcaption></figure>
        ${showRay ? `<div class="ray-path">${beamFX(track.actor.effect, b.charge, won)}</div>` : ''}
        <figure class="fighter enemy">${enemyArt}<figcaption>${esc(enemyName)}</figcaption></figure></div>
      ${won ? starVolley(s.stars) : ''}<div class="impact-caption" role="status">${esc(catalog.text(feedback))}</div>
    </div>
    <div class="stage-panel battle-controls">${controls}</div></section>`;
}

export function playView(catalog, track, s) {
  if (s.scene && s.phase !== 'trace') return sceneView(catalog, track, s);
  if (['fight', 'charge', 'ready', 'result'].includes(s.phase))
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
  const beginText = s.scene ? '回到场景' : s.battle ? '回到战斗' : '动手练习';
  let content = '';
  if (s.phase === 'teach') {
    const intro = levelIntro(catalog, l);
    content = `<h2>${esc(levelTitle(catalog, l))}</h2><p>${esc(intro)}</p><div class="teach-target">${esc(s.task.kind === 'load' ? catalog.style.cargo.icon.repeat(s.task.goal) : teachingExample(s.task))}</div><div class="actions">
      ${button('listen', icon('sound') + '听一听')}${canTrace(l) ? button('trace', '描一描') : ''}${button('begin', beginText, '', 'primary')}</div>`;
  } else if (s.phase === 'trace') {
    const glyph = l.tracing_policy.target_glyph;
    const hasGuide = l.tracing_policy.mode === 'guided_stroke' && catalog.strokes?.[glyph];
    const guided = hasGuide && !s.freeTrace;
    content = `<h2>${guided ? '跟着笔顺描一描' : '跟着轮廓描一描'}</h2><div class="trace-pad">${guided ? '' : `<span>${esc(glyph)}</span>`}<canvas width="256" height="256" aria-label="${guided ? '笔顺描画区' : '自由描画区'}"></canvas></div><p role="status"></p><div class="actions">${s.scene?.trace_voice ? button('listen', icon('sound') + '听提示') : ''}${button('trace', '重画')}${hasGuide ? button('trace-mode', guided ? '自由描画' : '笔顺引导') : ''}${button('begin', (s.scene?.trace_voice ? icon('play') : '') + beginText, '', 'primary')}</div>`;
  } else if (s.phase === 'model') {
    content = `<h2>和伙伴一起做</h2><p>${esc(catalog.text(l.task_prompt))}</p><div class="teach-target">${esc(s.task.kind === 'load' ? catalog.style.cargo.icon.repeat(s.task.goal) : teachingExample(s.task))}</div>${button('fight', '变身出战', '', 'primary')}`;
  } else if (s.phase === 'act') {
    const partner = coop
      ? `<div class="coop"><strong>${esc(track.partner)}</strong>${button('coop', s.coopMode === 'partner' ? '亲子接力' : '伙伴协作')}${s.coopMode === 'family' && !s.shieldReady ? button('support', '家长点亮护盾') : '<span>护盾已就绪 ✓</span>'}</div>`
      : '';
    content = `<h2>${esc(catalog.text(l.task_prompt))}</h2>${partner}${board(s, catalog)}<p class="feedback" role="status">${esc(catalog.text(s.message))}</p><div class="actions">${button('listen', icon('sound') + '再听一次')}${button('hint', '伙伴提示')}${s.hint >= 3 ? button('assist', '和伙伴一起完成') : ''}</div>`;
  }
  const [enemyArt, enemyName] = monster(track);
  return `<section class="stage" ${activeRecognition(s)?.waiting ? 'data-choice-wait' : ''} data-phase="${s.phase}" style="--scene:url('${scene}')">${arenaWorld}<div class="stage-top">${button('back', icon('map') + '返回地图')}<span>${l.level_id} · ${track.subjectName}</span></div>
    <div class="stage-art">${heroImg(track, 'stage-hero')}${s.phase === 'teach' ? `<figure class="opponent intro-enemy">${enemyArt}<figcaption>${esc(enemyName)}</figcaption></figure>` : ''}</div>
    <div class="stage-panel"><div class="stage-label">${esc(track.name)}　/　${phaseNames[s.phase]}</div>${content}</div></section>`;
}
