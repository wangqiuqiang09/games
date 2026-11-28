import { loadCatalog, playable } from './catalog.js';
import {
  loadProgress,
  saveProgress,
  narrate,
  silence,
  connectControls,
  combatTone,
} from './platform.js';
import { activateTheme, setting } from './themes.js';
import { startSession, resultFor } from './session.js';
import { battleRounds, currentRound, strike } from './battle.js';
import {
  mapView,
  levelsView,
  branchesView,
  shortcutsView,
  playView,
  parentView,
  collectionView,
  button,
  spokenTarget,
} from './views.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('dialog');
const progress = await loadProgress();
const masteryRank = ['seen_demo', 'prompted', 'independent', 'transfer'];
let catalog, track, selected, session, gateAnswer;
let arenaOwner, arenaHost, arena;
function syncArena() {
  const slot = app.querySelector('.arena-world');
  if (slot && arenaOwner === session) {
    slot.replaceWith(arenaHost);
    arena?.update(session);
    return;
  }
  arena?.dispose();
  arena = null;
  arenaOwner = null;
  arenaHost = slot;
  if (!slot) return;
  const owner = session;
  arenaOwner = owner;
  import('./arena.js')
    .then(({ createArena }) => {
      if (arenaOwner !== owner) return;
      arena = createArena(slot, slot.dataset);
      arena.update(owner);
      arena.setActive(isActive && !dialog.open);
    })
    .catch((error) => {
      console.warn('当前设备使用轻量战场', error.message);
    });
}
let chapter = 1,
  page = 'map',
  hintTimer,
  noticeTimer,
  dragging;

function notice(text) {
  const el = document.querySelector('#notice');
  el.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    el.textContent = '';
  }, 3000);
}
async function persist() {
  if (!(await saveProgress(progress)))
    notice('当前浏览器无法保存，进度仅在本次试玩中保留。');
}
function speak(text, lang = 'zh-CN') {
  if (!progress.sound || !text) return;
  if (!narrate(setting(catalog, text), lang))
    notice('此设备暂时无法朗读，可看图继续。');
}
function render() {
  document.body.dataset.page = page;
  if (page === 'map')
    app.innerHTML = mapView(
      catalog,
      progress,
      progress.track,
      chapter,
      selected,
    );
  if (page === 'levels')
    app.innerHTML = levelsView(catalog, progress, progress.track, chapter);
  if (page === 'branches')
    app.innerHTML = branchesView(catalog, track, progress.records);
  if (page === 'battle' || page === 'partners')
    app.innerHTML = shortcutsView(catalog, progress.track, page);
  if (page === 'map') {
    const route = app.querySelector('.map-route'),
      current = route.querySelector('.current');
    route.scrollLeft =
      current.offsetLeft - (route.clientWidth - current.offsetWidth) / 2;
  }
  if (page === 'play') app.innerHTML = playView(catalog, track, session);
  if (page === 'parent') app.innerHTML = parentView(catalog, progress.records);
  if (page === 'collection')
    app.innerHTML = collectionView(catalog, progress.records);
  syncArena();
}
function navigate(to) {
  clearTimeout(hintTimer);
  silence();
  dragging = null;
  page = to;
  if (to !== 'play') session = null;
  render();
  app.scrollTop = 0;
}
function chooseChapter(number) {
  chapter = number;
  const list = track.levels.filter((l) => l.chapter === chapter);
  selected =
    list.find((l) => playable(l) && !progress.records[l.level_id]?.cleared) ||
    list[0];
}
function openLevel(id) {
  const owner = Object.entries(catalog.subjects).find(([, t]) =>
    t.levels.some((l) => l.level_id === id),
  );
  if (!owner) return;
  const [trackId, subject] = owner;
  const level = subject.levels.find((l) => l.level_id === id);
  if (!playable(level)) return;
  progress.track = trackId;
  track = subject;
  selected = level;
  chapter = level.chapter;
  const previous = track.levels[track.levels.indexOf(level) - 1];
  const tier = progress.records[previous?.level_id]?.lastTier || 'A';
  session = startSession(level, tier);
  navigate('play');
  progress.records[id] ||= { best: 'seen_demo', cleared: false };
  persist();
  speak(level.task_prompt);
}
function listen() {
  const s = session;
  if (s.phase === 'fight') {
    speak(currentRound(s).prompt);
    return;
  }
  if (s.phase === 'act') s.highestHint = Math.max(1, s.highestHint);
  const term = spokenTarget(s.task);
  if (s.level.subject === 'english' && s.task.target) speak(term, 'en-US');
  else if (s.phase === 'teach' && s.task.target)
    speak(`${s.level.task_prompt} ${term}`);
  else speak(s.level.task_prompt);
}
function setHint(step) {
  const s = session;
  s.hint = Math.min(3, step);
  s.highestHint = Math.max(s.highestHint, s.hint);
  s.message =
    s.hint === 1
      ? setting(catalog, s.level.task_prompt)
      : s.hint === 2
        ? `一起找一找：${spokenTarget(s.task)}`
        : '可以和伙伴一起完成，也可以自己再试试。';
  speak(s.message);
  render();
}
function scheduleHint() {
  clearTimeout(hintTimer);
  const s = session;
  if (
    page !== 'play' ||
    s.phase !== 'act' ||
    s.hint >= 3 ||
    dialog.open ||
    !isActive
  )
    return;
  const delays = Object.values(s.level.hint_ladder).map(
    (h) => h.delay_sec_by_tier[s.tier],
  );
  const gap = delays[s.hint] - (s.hint ? delays[s.hint - 1] : 0);
  hintTimer = setTimeout(() => {
    setHint(s.hint + 1);
    scheduleHint();
  }, gap * 1000);
}
function beginFight() {
  clearTimeout(hintTimer);
  const s = session;
  s.battle = {
    rounds: battleRounds(s.level, s.task, s.tier),
    charge: 0,
    blocks: 0,
    combo: 0,
    effect: '',
    lockedUntil: 0,
  };
  s.phase = 'fight';
  s.selected = null;
  s.message = '';
  if (progress.sound) combatTone('transform');
  speak(currentRound(s).prompt);
}
function showAttack(duration) {
  session.battle.lockedUntil = performance.now() + duration;
  render();
  const buttons = app.querySelectorAll('.battle-controls button');
  buttons.forEach((button) => (button.disabled = true));
  setTimeout(
    () => buttons.forEach((button) => (button.disabled = false)),
    duration,
  );
}
function success(complete) {
  session.message = '做到了，继续！';
  if (complete) beginFight();
}
function retry(message = '护盾接住了，再试一次吧。') {
  session.errors++;
  session.message = message;
  speak(message);
}
function familyReady() {
  if (session.coopMode === 'family' && !session.shieldReady) {
    session.message = '请家长先点亮护盾，再由小英雄接力。';
    return false;
  }
  return true;
}
function drop(slot) {
  const s = session,
    task = s.task;
  if (!familyReady()) return;
  const o = task.objects.find((obj) => obj.id === s.selected);
  if (!o) {
    s.message = '先选一个物品。';
    return;
  }
  s.selected = null;
  switch (task.kind) {
    case 'place':
      if (o === task.target) success(true);
      else retry();
      break;
    case 'sequence':
      if (o.label === task.targets[s.step]) {
        s.used.add(o.id);
        s.step++;
        success(s.step === task.targets.length);
      } else retry();
      break;
    case 'shape':
      if (o.shape === slot) {
        s.used.add(o.id);
        success(s.used.size === task.goal);
      } else retry('看看窗片和窗口的形状。');
      break;
    case 'load':
      s.used.add(o.id);
      break;
  }
}
function chooseObject(id) {
  const s = session,
    t = s.task;
  const o = t.objects.find((obj) => obj.id === id);
  if (!o || !familyReady() || (s.used.has(id) && t.kind !== 'load')) return;
  switch (t.kind) {
    case 'pick':
      if (o === t.target) success(true);
      else retry();
      break;
    case 'count':
      s.used.add(id);
      speak(String(s.used.size));
      success(s.used.size === t.goal);
      break;
    case 'load':
      if (s.used.has(id)) s.used.delete(id);
      else s.used.add(id);
      break;
    case 'shield':
      s.counts[id] = Math.min(o.count_available, (s.counts[id] || 0) + 1);
      break;
    case 'memory': {
      if (s.open.length === 2) s.open = [];
      if (s.open.includes(id)) return;
      s.open.push(id);
      if (s.open.length === 2) {
        const first = t.objects.find((obj) => obj.id === s.open[0]);
        if (first.pair === o.pair) {
          s.open.forEach((card) => s.used.add(card));
          s.open = [];
          success(s.used.size === 2 * t.goal);
        } else retry('这两张还没有配成对，翻下一张再试。');
      }
      break;
    }
    default:
      s.selected = id;
      s.message = '现在点一下要放的位置。';
  }
}
function finish() {
  const s = session,
    r = progress.records[s.level.level_id],
    outcome = resultFor(s);
  s.result = outcome;
  r.cleared = true;
  r.lastTier = outcome.tier;
  r.lastMastery = outcome.mastery;
  r.lastBlocks = s.battle.blocks;
  if (masteryRank.indexOf(outcome.mastery) > masteryRank.indexOf(r.best))
    r.best = outcome.mastery;
  s.phase = 'result';
  const next = track.levels[track.levels.indexOf(s.level) + 1];
  s.next = next && playable(next) ? next : null;
  selected = s.next || s.level;
  persist();
  if (progress.sound) combatTone('win');
  speak(
    `${catalog.theme.skill_slots[s.level.skill_slot][s.level.subject]}！守护任务完成！`,
  );
}
function openGate() {
  clearTimeout(hintTimer);
  const a = 6 + Math.floor(Math.random() * 4),
    b = 6 + Math.floor(Math.random() * 4);
  gateAnswer = a * b;
  dialog.innerHTML = `<form method="dialog"><h2>请家长解锁</h2><label>${a} × ${b} 等于多少？<input name="answer" inputmode="numeric" required autocomplete="off" autofocus></label><p role="status"></p><div class="actions">${button('cancel', '返回')}<button class="primary">进入家长中心</button></div></form>`;
  dialog.showModal();
}
dialog.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = dialog.querySelector('input');
  if (Number(input.value) !== gateAnswer) {
    dialog.querySelector('[role=status]').textContent = '请再算一次。';
    input.select();
    return;
  }
  dialog.close();
  navigate('parent');
});
dialog.addEventListener('close', () => {
  arena?.setActive(isActive);
  scheduleHint();
});
let isActive = true;
function setActive(active) {
  isActive = active;
  arena?.setActive(active && !dialog.open);
  if (!active) {
    clearTimeout(hintTimer);
    clearDrag();
    silence();
    return;
  }
  scheduleHint();
}
function back() {
  if (dialog.open) {
    dialog.close();
    return true;
  }
  if (page === 'map') return false;
  if (page === 'play' && session.phase !== 'result') {
    clearTimeout(hintTimer);
    silence();
    dialog.innerHTML = `<h2>要回到地图吗？</h2><p>这次挑战还没结束。</p><div class="actions">${button('cancel', '继续挑战')}${button('leave', '回到地图')}</div>`;
    dialog.showModal();
    arena?.setActive(false);
  } else navigate('map');
  return true;
}
connectControls({ back, activeChanged: setActive });

function action(name, value) {
  switch (name) {
    case 'leave':
      dialog.close();
      navigate('map');
      return;
    case 'back':
      back();
      return;
    case 'menu':
      dialog.innerHTML = `<h2>守护基地</h2><div class="base-menu">${button('levels', '关卡手册')}${button('collection', '光之收藏柜')}${button('branches', '分支图鉴')}${button('parent', '家长中心')}${button('sound', progress.sound ? '关闭声音' : '开启声音')}${button('cancel', '回到冒险')}</div>`;
      dialog.showModal();
      return;
    case 'cancel':
      dialog.close();
      return;
    case 'map':
      navigate('map');
      return;
    case 'parent':
      if (dialog.open) dialog.close();
      if (page !== 'parent') openGate();
      return;
    case 'collection':
    case 'levels':
    case 'partners':
    case 'battle':
    case 'branches':
      if (dialog.open) dialog.close();
      navigate(name);
      return;
    case 'sound': {
      const soundButton = dialog.querySelector('[data-action="sound"]');
      progress.sound = !progress.sound;
      if (!progress.sound) silence();
      persist();
      if (soundButton)
        soundButton.textContent = progress.sound ? '关闭声音' : '开启声音';
      return;
    }
    case 'theme':
      if (page !== 'parent') return;
      activateTheme(catalog, value);
      progress.theme = value;
      persist();
      render();
      return;
    case 'track':
      progress.track = value;
      track = catalog.subjects[value];
      chooseChapter(1);
      persist();
      render();
      return;
    case 'chap':
      chooseChapter(Number(value));
      render();
      return;
    case 'locate':
      selected = track.levels.find((l) => l.level_id === value);
      navigate('map');
      return;
    case 'select':
      selected = track.levels.find((l) => l.level_id === value);
      render();
      app.querySelector('.node.current')?.focus({ preventScroll: true });
      return;
    case 'play':
      openLevel(value);
      return;
  }
  const s = session;
  if (!s || page !== 'play' || !isActive || dialog.open) return;
  if (s.battle && performance.now() < s.battle.lockedUntil) return;
  if (name === 'listen') {
    listen();
    scheduleHint();
    return;
  }
  if (name === 'trace' && ['teach', 'trace'].includes(s.phase)) {
    s.phase = 'trace';
    render();
    return;
  }
  if (name === 'begin' && ['teach', 'trace'].includes(s.phase)) {
    if (s.battle) {
      s.phase = 'fight';
      render();
      listen();
      return;
    }
    s.phase = 'act';
    render();
    listenTaskCue();
    scheduleHint();
    return;
  }
  if (name === 'fight' && s.phase === 'model') {
    beginFight();
    render();
    return;
  }
  if (name === 'finish' && s.phase === 'ready') {
    finish();
    showAttack(1400);
    return;
  }
  if (s.phase === 'fight') {
    if (name === 'review') {
      s.highestHint = Math.max(1, s.highestHint);
      s.phase = 'teach';
      render();
      listen();
    } else if (name === 'answer' && familyReady()) {
      strike(s, value);
      const blocked = s.battle.effect === 'shield';
      if (progress.sound) combatTone(blocked ? 'shield' : 'beam');
      if (blocked)
        speak(`光盾挡住了，试试发光的「${currentRound(s).answer}」。`);
      else if (s.phase === 'ready')
        speak('三层护盾全破了！点一下，释放必杀技！');
      else speak(currentRound(s).prompt);
      showAttack(850);
    } else if (name === 'support') {
      s.shieldReady = true;
      render();
    }
    return;
  }
  if (s.phase !== 'act') return;
  s.message = '';
  switch (name) {
    case 'object':
      chooseObject(value);
      break;
    case 'drop':
      drop(value);
      break;
    case 'check': {
      const okay =
        s.task.kind === 'load'
          ? s.used.size === s.task.goal
          : s.task.objects.every(
              (o) => s.counts[o.id] === s.task.needs[o.shape],
            );
      if (okay) success(true);
      else retry('再数一数，可以调整后再检查。');
      break;
    }
    case 'remove':
      s.counts[value] = Math.max(0, (s.counts[value] || 0) - 1);
      break;
    case 'coop':
      s.coopMode = s.coopMode === 'family' ? 'partner' : 'family';
      s.shieldReady = false;
      break;
    case 'support':
      s.shieldReady = true;
      break;
    case 'hint':
      setHint(s.hint + 1);
      scheduleHint();
      return;
    case 'assist':
      if (s.hint === 3) {
        s.assisted = true;
        s.phase = 'model';
      }
      break;
  }
  render();
  scheduleHint();
}
function listenTaskCue() {
  const s = session;
  if (s.level.subject === 'english' && s.task.target)
    speak(spokenTarget(s.task), 'en-US');
  else speak(s.level.task_prompt);
}
let handledTouch = false;
document.addEventListener('click', (e) => {
  if (
    handledTouch &&
    (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents)
  ) {
    handledTouch = false;
    e.preventDefault();
    return;
  }
  const el = e.target.closest('button[data-action]');
  if (!el || el.disabled || !catalog) return;
  e.preventDefault();
  action(el.dataset.action, el.dataset.value);
});
// Pointer events cover touch, pen and mouse. Click selection also works with a keyboard.
document.addEventListener('pointerdown', (e) => {
  if (e.isPrimary) handledTouch = false;
  if (!e.isPrimary || e.button !== 0) return;
  const el = e.target.closest(
    '[data-movable]:not(:disabled), .trace-pad canvas',
  );
  if (!el) return;
  el.setPointerCapture(e.pointerId);
  dragging = { el, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  if (el.tagName === 'CANVAS') {
    const ctx = el.getContext('2d'),
      pos = canvasPoint(e, el);
    ctx.beginPath();
    ctx.moveTo(...pos);
    ctx.strokeStyle = '#e76547';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }
});
function canvasPoint(e, el) {
  const r = el.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * el.width) / r.width,
    ((e.clientY - r.top) * el.height) / r.height,
  ];
}
document.addEventListener('pointermove', (e) => {
  if (dragging?.id !== e.pointerId) return;
  const { el, x, y } = dragging;
  if (el.tagName === 'CANVAS') {
    const ctx = el.getContext('2d');
    ctx.lineTo(...canvasPoint(e, el));
    ctx.stroke();
    return;
  }
  if (Math.hypot(e.clientX - x, e.clientY - y) > 8) {
    dragging.moved = true;
    clearTimeout(hintTimer);
    el.classList.add('moving');
    el.style.transform = `translate(${e.clientX - x}px,${e.clientY - y}px)`;
  }
});
function clearDrag() {
  if (dragging) {
    dragging.el.style.transform = '';
    dragging.el.classList.remove('moving');
    dragging = null;
  }
}
document.addEventListener('pointerup', (e) => {
  // After a drag, some WebViews skip the first synthesized click. Resolve the
  // attack on touch release and consume its compatibility click.
  if (
    e.pointerType === 'touch' &&
    e.isPrimary &&
    ['fight', 'ready'].includes(session?.phase)
  ) {
    const attackButton = e.target.closest(
      '[data-action="finish"]:enabled, [data-action="answer"]:enabled',
    );
    if (
      attackButton &&
      attackButton.contains(document.elementFromPoint(e.clientX, e.clientY))
    ) {
      e.preventDefault();
      handledTouch = true;
      action(attackButton.dataset.action, attackButton.dataset.value);
      return;
    }
  }
  if (dragging?.id !== e.pointerId) return;
  const { el, moved } = dragging;
  const slot = document
    .elementFromPoint(e.clientX, e.clientY)
    ?.closest('[data-slot]');
  clearDrag();
  if (!moved) return;
  if (!slot) {
    scheduleHint();
    return;
  }
  if (e.pointerType === 'touch') handledTouch = true;
  const activeSession = session;
  const applyDrop = () => {
    if (session !== activeSession || session?.phase !== 'act') return;
    session.selected = el.dataset.value;
    action('drop', slot.dataset.slot);
  };
  // Let the browser deliver touchend to the captured button before replacing the board.
  if (e.pointerType === 'touch') requestAnimationFrame(applyDrop);
  else applyDrop();
});
document.addEventListener('pointercancel', () => {
  clearDrag();
  scheduleHint();
});

try {
  catalog = await loadCatalog();
  activateTheme(catalog, progress.theme);
  if (!catalog.subjects[progress.track]) progress.track = 'chinese';
  track = catalog.subjects[progress.track];
  chooseChapter(1);
  render();
} catch (error) {
  console.error(error);
  app.innerHTML =
    '<p class="loading">关卡资料未能载入。请在仓库运行 <code>python3 tools/play.py</code> 后刷新页面。</p>';
}
