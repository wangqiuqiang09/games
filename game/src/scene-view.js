import { nextPlayable } from './course.js';
import { canTrace, sceneFeedback } from './session.js';
import { poseImage, activityBackdrop, levelTitle } from './themes.js';
import { sceneInstruction, sceneWin } from './narration.js';
import { chargePanel, starVolley } from './charge-view.js';
import { face } from './tasks.js';
import { attr, button, esc, icon, illustration } from './ui.js';
import { miniBoard, miniSkin, miniSubmit } from './mini-view.js';
import { miniStage } from './minigame.js';
import { activeRecognition, choiceFeedback, showChoiceArt } from './recognition.js';

function hotspot(action, value, css, label, body, extra = '') {
  return `<button type="button" class="${css}" aria-label="${esc(label)}" ${attr(action, value)} ${extra}>${body}</button>`;
}
const guide = (s, okay) => (s.hint && okay ? ' data-guide' : '');
const lamps = (filled, total) =>
  `<span class="quest-lamps" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('')}</span>`;
const actorArt = (track) =>
  illustration(
    { ...track.actor, image: track.actor.reading_image || track.actor.image },
    'quest-actor',
    'quest-symbol',
  );
const enemyArt = (track, won) =>
  illustration(
    { ...track.enemy, image: poseImage(track.enemy, won ? 'recoil' : 'ready') },
    'quest-enemy',
    'quest-symbol',
  );

function cargoScene(c, s) {
  const cargo = c.style.cargo,
    n = s.used.size,
    goal = s.task.goal,
    won = s.phase === 'result';
  const item = s.transfer ? '电池' : cargo.item,
    name = s.transfer ? '救援站' : cargo.container;
  const unit = s.transfer ? '节' : cargo.unit,
    shape = s.transfer ? 'cell' : cargo.craft === 'balloon' ? 'acorn' : 'crystal';
  const glyph = `<i aria-hidden="true" class="material ${shape}"></i>`;
  const loaded = [...s.used];
  const pieces = s.task.objects
    .map((o, i) =>
      s.used.has(o.id)
        ? '<span class="empty-nest" aria-hidden="true"></span>'
        : hotspot(
            'object',
            o.id,
            `cargo-piece${s.selected === o.id ? ' picked' : ''}`,
            `${item} ${i + 1}`,
            glyph,
            `data-movable aria-pressed="${s.selected === o.id}"${guide(s, n < goal && (s.selected ? s.selected === o.id : s.task.objects.find((p) => !s.used.has(p.id)) === o))}`,
          ),
    )
    .join('');
  const slots = loaded
    .map((id, i) =>
      hotspot(
        'object',
        id,
        `stored${i >= goal ? ' excess' : ''}`,
        `取回${item} ${i + 1}`,
        glyph,
        `data-movable${guide(s, i === n - 1 && n > goal)}`,
      ),
    )
    .join('');
  const vehicle = s.transfer
    ? '<div class="power-house"><i></i><b>ϟ</b></div>'
    : cargo.craft === 'balloon'
      ? '<div class="air-balloon"><i></i><b></b></div>'
      : cargo.vehicleImage
        ? `<img class="cargo-glider" src="${esc(cargo.vehicleImage)}" alt="">`
        : `<span class="quest-large-symbol">${esc(cargo.icon)}</span>`;
  const check = s.transfer ? '合上电闸' : '拉杆起飞';
  return `<div class="ground-pile" data-slot="ground" ${n > goal && s.assisted ? 'data-demo-end' : ''}>${pieces}</div>
    <div class="cargo-dock ${won ? 'launched' : ''}" data-slot="goal">
      ${hotspot('drop', 'goal', `craft-target${s.selected ? ' awaiting' : ''}`, `装入${name}`, `${vehicle}<span class="landmark-tag">${esc(name)} ${lamps(n, goal)}</span>`, `data-slot="goal"${n < goal ? ' data-demo-end' : ''}`)}
      <div class="stored-rack" aria-label="已装入${n}${unit}">${slots}</div>
      ${won ? '' : hotspot('check', '', `launch-lever ${n === goal ? 'primed' : ''}`, check, `<i aria-hidden="true"></i>${check}`, `data-swipe-action${guide(s, n === goal)}`)}
    </div>`;
}
function starScene(s) {
  const active = s.used.size;
  const stars = s.task.objects
    .map((o, i) =>
      hotspot(
        'object',
        o.id,
        `energy-star star-${i} ${s.used.has(o.id) ? 'lit' : ''}`,
        `能量星 ${i + 1}`,
        '<i></i>',
        s.used.has(o.id) ? 'disabled' : guide(s, true),
      ),
    )
    .join('');
  return `<div class="signal-tower ${active === s.task.goal ? 'awake' : ''}"><i></i><b></b>${lamps(active, s.task.goal)}</div>${stars}`;
}
function stonePicture(scene, word, fallback) {
  const src = scene.pictures?.[word];
  if (src) return `<img class="stone-picture" src="${esc(src)}" alt="" draggable="false">`;
  return fallback ? `<span class="stone-icon" aria-hidden="true">${esc(fallback)}</span>` : '';
}
function placeScene(c, s) {
  const { scene, task } = s;
  const target = face(task.target).word;
  const targetPicture = stonePicture(scene, target);
  const finger = scene.touch_image ? `<img class="pointing-finger" src="${esc(scene.touch_image)}" alt="" draggable="false">` : '';
  if (!s.discovered) {
    return hotspot('discover', '', targetPicture ? 'mountain-discovery' : 'touch-mountains', '触摸山峰',
      targetPicture ? `${targetPicture}${finger}` : '<i></i><i></i><i></i><span>摸摸山峰</span>', guide(s, true));
  }
  const won = s.phase === 'result';
  const glyph = won ? target : scene.discover ? '' : scene.mark;
  const awaiting = !won && !!s.selected && (scene.pictures || s.selected === task.target.id);
  const slot = hotspot('drop', 'goal', `relic-socket${awaiting ? ' awaiting' : ''}`, c.text(scene.landmark),
    `<span class="inscription-glyph">${glyph ? `${targetPicture}<b>${esc(glyph)}</b>` : icon('gem')}</span>${awaiting ? finger : ''}<strong>${esc(c.text(scene.landmark))}</strong>`,
    'data-slot="goal" data-demo-end');
  const stones = task.objects.map(stone => {
    const word = face(stone).word;
    const selected = s.selected === stone.id;
    return hotspot('object', stone.id, `glyph-stone${selected ? ' picked' : ''}`, word,
      `${stonePicture(scene, word, stone.icon)}<b>${esc(word)}</b>`, `data-movable aria-pressed="${selected}"${guide(s, stone === task.target)}${choiceFeedback(s, stone.id, stone === task.target)}`);
  }).join('');
  return `<div class="relic-site">${slot}</div>${won ? '' : `<div class="stone-bed" data-count="${task.objects.length}" style="--choices:${task.objects.length}">${stones}</div>`}`;
}
function memoryScene(track, s) {
  const count = s.used.size / 2,
    won = s.phase === 'result';
  const balloons = Array.from(
    { length: count },
    (_, i) => `<i class="decoy-balloon" style="--i:${i}" aria-hidden="true"></i>`,
  ).join('');
  const first = s.task.objects.find((o) => o.id === s.open[0]);
  const guided = s.task.objects.find(
    (o) => !s.used.has(o.id) && (s.open.length !== 1 || (o !== first && o.pair === first?.pair)),
  );
  const cards = s.task.objects
    .map((o, i) => {
      const matched = s.used.has(o.id),
        shown = matched || s.open.includes(o.id);
      return hotspot(
        'object',
        o.id,
        `footprint-card ${shown ? 'turned' : ''} ${matched ? 'matched' : ''}`,
        shown ? o.value : `脚印 ${i + 1}`,
        shown ? esc(o.value) : '🐾',
        matched ? 'disabled' : guide(s, o === guided),
      );
    })
    .join('');
  return `<div class="decoy-bank">${enemyArt(track, won)}${balloons}</div><div class="footprint-ring">${cards}</div>`;
}
function practiceScene(track, s) {
  const stage = s.task.stages[s.stageIndex],
    kind = s.scene.kind;
  const choices = stage.trail ? stage.trail[Math.min(s.step, stage.trail.length - 1)] : stage.choices;
  const expected = stage.order?.[s.step];
  const correctSocket =
    stage.sockets &&
    Object.keys(stage.sockets).find(
      (slot) => !s.used.has(slot) && (!s.selected || stage.sockets[slot] === s.selected),
    );
  const picture = word => stonePicture(s.scene, word, s.task.icons[word]);
  const options = choices.map((word, i) => {
    const art = picture(word);
    const selected = s.selected === word;
    const drag = stage.sockets ? `data-movable aria-pressed="${selected}"` : '';
    return hotspot('object', word, `terrain-piece${art ? ' picture-piece' : ''}${selected ? ' picked' : ''}`, word,
      `${art}<b>${esc(word)}</b>`, `${drag} style="--i:${i}"${guide(s, stage.sockets ? word === stage.sockets[correctSocket] : word === expected)}`);
  }).join('');
  if (kind === 'armor') {
    const sockets = Object.entries(stage.sockets || {}).map(([slot, word]) => {
      const filled = s.used.has(slot);
      const check = filled ? '<span class="socket-check" aria-hidden="true">✓</span>' : '';
      return hotspot('drop', slot, `armor-slot${filled ? ' sealed' : ''}`, filled ? `${slot}，已放入${word}` : slot,
        `${picture(word)}<b>${esc(slot)}</b>${check}`, `data-slot="${esc(slot)}" ${filled ? 'disabled' : ''}${slot === correctSocket ? ' data-demo-end' : ''}`);
    }).join('');
    return `<div class="armor-board${sockets ? ' matching' : ''}"><div class="armored-foe">${enemyArt(track, false)}</div>
      ${sockets ? `<div class="armor-sockets">${sockets}</div>` : ''}<div class="armor-stones">${options}</div></div>`;
  }
  if (kind === 'relay' && s.coopMode === 'family' && !s.shieldReady)
    return `<div class="relay-bridge"></div>${hotspot('support', '', 'relay-hand', '大手点亮桥头', `${stonePicture(s.scene, expected, '✋')}大手点亮桥头`)}`;
  if (kind === 'slide')
    return `<div class="tone-route" data-tone-pad><span class="tone-wire"></span><i class="tone-capsule">${esc(expected || stage.order.at(-1))}</i><span class="tone-beacon">${icon('bolt')}</span></div><div class="tone-alternatives" aria-label="也可以点选声调">${options}</div>`;
  const progress =
    kind === 'relay'
      ? '<div class="relay-bridge glowing"></div>'
      : `<div class="trail-lights">${lamps(s.step, stage.order.length)}</div>`;
  return `${progress}<div class="terrain-lane">${options}</div>`;
}
function targetScene(s) {
  const kind = s.scene.kind,
    won = s.phase === 'result';
  const pieces = s.task.objects
    .map((o, i) => {
      const { word, icon: mark } = face(o);
      const label = o.items ? `${o.items}个苹果` : word;
      let body;
      if (kind === 'harvest')
        body = `<span class="apple-cluster" data-count="${o.items}">${'<i></i>'.repeat(o.items)}</span>`;
      else if (kind === 'animals') body = `<span class="animal-shape">${esc(mark)}</span>`;
      else if (kind === 'greet')
        body = `<span class="greeting-face">${word === 'Hello' ? '😊<i class="waving-hand" aria-hidden="true">👋</i>' : word === 'Bye' ? '🚶' : esc(mark)}</span><b lang="en">${esc(word)}</b>`;
      else body = `${showChoiceArt(s) && mark ? `<span class="signal-mark">${esc(mark)}</span>` : ''}<b>${esc(word)}</b>`;
      return hotspot(
        'object',
        o.id,
        `wild-piece ${won && o === s.task.target ? 'rescued' : ''}`,
        label,
        body,
        `style="--i:${i}" ${kind === 'harvest' ? 'data-swipe-action' : ''}${guide(s, o === s.task.target)}${choiceFeedback(s, o.id, o === s.task.target)}`,
      );
    })
    .join('');
  const cue =
    kind === 'vowel'
      ? '<div class="mouth-model" aria-label="张大嘴巴的口形"><i></i></div>'
      : kind === 'harvest'
        ? '<div class="harvest-basket" data-landing aria-hidden="true"></div>'
        : kind === 'animals'
          ? '<div class="bird-perch" data-landing aria-hidden="true"></div>'
          : '';
  return `${cue}<div class="wild-field" ${kind === 'harvest' ? 'data-swipe-field' : ''}>${pieces}</div>`;
}
function castScene(track, s) {
  if (s.phase === 'charge') return `<div class="casting-pair" aria-hidden="true"><div class="cast-hand">${actorArt(track)}</div><div class="cast-target">${enemyArt(track, false)}</div></div>`;
  return `<div class="casting-pair">${hotspot('arm', 'beam', `cast-hand ${s.castArmed ? 'armed' : ''}`, '瞄准', `${actorArt(track)}<span>${s.stars ? '★ 星光已就位' : '瞄准'}</span>`, 'data-movable data-hold-cast')}
    ${hotspot('finish', '', 'cast-target', '送出守护光', `${enemyArt(track, false)}<span>送出守护光</span>`, 'data-slot="foe"')}</div>`;
}
function sceneField(c, track, s) {
  if (s.phase === 'charge' || s.phase === 'scene-ready') return castScene(track, s);
  if (s.phase === 'mini') return miniBoard(c, s);
  if (s.phase === 'result' && s.level.rhythm_type === 'tokusatsu_climax')
    return `<div class="safe-bubble">${enemyArt(track, true)}</div>${starVolley(s.stars)}`;
  if (s.mini) return `<div class="mini-celebrate">${actorArt(track)}<span aria-hidden="true">✦</span></div>`;
  switch (s.scene.kind) {
    case 'cargo':
      return cargoScene(c, s);
    case 'stars':
      return starScene(s);
    case 'inscription':
      return placeScene(c, s);
    case 'pairs':
      return memoryScene(track, s);
    default:
      return s.task.kind === 'practice' ? practiceScene(track, s) : targetScene(s);
  }
}
export function sceneView(c, track, s) {
  const charging = s.phase === 'charge', won = s.phase === 'result',
    ready = s.phase === 'scene-ready';
  const next = won && nextPlayable(track.levels, s.level);
  const skin = s.mini && miniSkin(c, s.level);
  const backdrop = activityBackdrop(c, s.level, s.transfer);
  const line = won
    ? s.mini?.game.win ?? sceneWin(c, s)
    : ready
      ? c.text(s.castArmed ? sceneFeedback.arm : sceneFeedback.ready)
      : s.mini ? s.message || (s.mini.preview ? s.mini.game.preview.prompt : miniStage(s).prompt)
        : c.text(s.message && s.message !== '做到了，继续！' ? s.message : '') || sceneInstruction(c, s);
  const title = levelTitle(c, s.level);
  const context = s.transfer && s.scene.context ? c.text(s.scene.context) : skin?.name;
  const subtitle = context && context !== title ? context : track.subjectName;
  const avatar = track.actor.portrait ? `<img src="${esc(track.actor.portrait)}" alt="">` : actorArt(track);
  const controls = [];
  if (won) {
    if (['greet', 'animals'].includes(s.scene.kind)) {
      const word = esc(face(s.task.target).word);
      controls.push(button('hear-word', `${icon('sound')}跟读 <span lang="en">${word}</span>`, '', 'quest-tool'));
    }
    controls.push(button('map', icon('map') + '回到地图', '', 'quest-tool'));
    if (!s.transfer && s.scene.transfer && ['independent', 'transfer'].includes(s.result.mastery)) {
      controls.push(button('transfer', '换个场景试试', s.level.level_id, 'quest-tool'));
    }
    controls.push(
      next
        ? button('play', icon('play') + '进入下一关', next.level_id, 'quest-primary')
        : button('collection', '打开收藏柜', '', 'quest-primary'),
    );
  } else if (s.phase === 'mini') {
    if (!s.mini.preview) controls.push(button('hint', icon('team') + '伙伴提示', '', 'quest-tool'), miniSubmit(s));
  } else if (!ready && !charging) {
    if (s.scene.kind === 'relay')
      controls.push(button('coop', icon('team') + (s.coopMode === 'family' ? '回到单人' : '邀请家长'), '', 'quest-tool'));
    if (canTrace(s.level)) controls.push(button('trace', icon('pencil') + '描一描', '', 'quest-tool'));
    controls.push(button('hint', icon('team') + '伙伴提示', '', 'quest-tool'));
    if (s.hint) controls.push(button('assist', icon('play') + '看示范', '', 'quest-tool'));
  }
  const listenClass = 'quest-tool' + (won ? ' quest-listen-placeholder' : '');
  const recognition = activeRecognition(s);
  const waiting = recognition?.waiting;
  return `<section class="scene-quest${s.scene.on_pick ? ' picture-lesson' : ''}" data-kind="${esc(s.scene.kind)}" ${s.transfer ? 'data-transfer' : ''} ${recognition ? 'data-recognition' : ''} ${waiting ? 'data-choice-wait' : ''} data-phase="${s.phase}" data-effect="${esc(s.level.success_condition.trigger_effect || '')}" data-won="${won}" data-warning="${s.message === sceneFeedback.short ? 'short' : ''}" style="--backdrop:url('${esc(backdrop)}')">
    <header class="quest-bar">${button(won ? 'map' : 'back', icon('map') + '地图', '', 'quest-tool')}<div><small>${esc(s.level.level_id)} · ${esc(subtitle)}</small><h1>${esc(title)}</h1></div>${button('listen', icon('sound') + (s.audioUnavailable ? '重试朗读' : s.scene.on_pick ? '听提示' : '再听一次'), '', listenClass)}</header>
    <div class="quest-field" ${won ? 'inert' : ''}>${sceneField(c, track, s)}${waiting ? '<span class="choice-cooldown" role="status">等一下，再试试</span>' : ''}${s.assisted && s.phase === 'act' ? '<span class="demo-hand" aria-hidden="true">☝</span>' : ''}</div>
    <footer class="quest-footer">${charging ? chargePanel(s) : `<div class="quest-speech" role="status"><div class="quest-portrait">${avatar}</div><div><strong>${won ? (s.result.tier ? `${s.result.tier} 级 · 挑战完成` : '守护完成') : esc(track.shortName)}</strong><p>${esc(line)}</p></div></div><div class="quest-actions">${controls.join('')}</div>`}</footer></section>`;
}

export function positionSceneEffects(root) {
  const landing = root.querySelector('[data-landing]');
  const traveler = root.querySelector('.rescued .apple-cluster, .rescued .animal-shape');
  if (landing && traveler) {
    const end = landing.getBoundingClientRect(),
      start = traveler.getBoundingClientRect();
    traveler.style.setProperty('--travel-x', `${end.left + end.width / 2 - start.left - start.width / 2}px`);
    traveler.style.setProperty('--travel-y', `${end.top - start.top - start.height * 0.46}px`);
    traveler.classList.add('in-flight');
  }
  const hand = root.querySelector('.demo-hand');
  if (!hand) return;
  const field = hand.parentElement.getBoundingClientRect(),
    from = root.querySelector('[data-guide]')?.getBoundingClientRect();
  if (!from) {
    hand.hidden = true;
    return;
  }
  const end = root.querySelector('[data-demo-end]')?.getBoundingClientRect() || from;
  const center = (r, axis) => (axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2);
  hand.style.left = `${center(from, 'x') - field.left}px`;
  hand.style.top = `${center(from, 'y') - field.top}px`;
  hand.style.setProperty('--dx', `${center(end, 'x') - center(from, 'x')}px`);
  hand.style.setProperty('--dy', `${center(end, 'y') - center(from, 'y')}px`);
}
