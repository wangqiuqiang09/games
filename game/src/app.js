import { loadCatalog, playable } from './catalog.js';
import {
  loadProgress,
  saveProgress,
  narrate,
  silence,
  connectControls,
  combatTone,
} from './platform.js';
import { selectTheme, levelIntro, clearLine, sceneForLevel } from './themes.js';
import { startSession, respond, nextHintDelay } from './session.js';
import { enterLevel, recordResult } from './progress.js';
import { currentRound } from './battle.js';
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
let lockedUntil = 0;
let source, catalog, track, selected, session, gateAnswer;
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
      arena = createArena(slot, { actor: track.actor, enemy: track.enemy, backdrop: sceneForLevel(catalog, owner.level) });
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
  if (!narrate(text, lang))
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
  const tier = enterLevel(progress.records, track.levels, level);
  lockedUntil = 0;
  session = startSession(level, tier);
  navigate('play');
  persist();
  speak(levelIntro(catalog, level));
}
function listen() {
  const s = session;
  if (s.phase === 'fight') {
    speak(catalog.text(currentRound(s).prompt));
    return;
  }
  if (s.phase === 'act') respond(s, 'listen');
  const term = spokenTarget(s.task);
  if (s.level.subject === 'english' && s.task.target) speak(term, 'en-US');
  else if (s.phase === 'teach' && s.task.target)
    speak(`${levelIntro(catalog, s.level)} ${term}`);
  else speak(s.phase === 'teach' ? levelIntro(catalog, s.level) : catalog.text(s.level.task_prompt));
}
function setHint() {
  const s = session;
  const text =
    s.hint === 0
      ? catalog.text(s.level.task_prompt)
      : s.hint === 1
        ? `一起找一找：${spokenTarget(s.task)}`
        : '可以和伙伴一起完成，也可以自己再试试。';
  respond(s, 'hint', text);
  speak(text);
  render();
}
function scheduleHint() {
  clearTimeout(hintTimer);
  const s = session;
  if (page !== 'play' || dialog.open || !isActive) return;
  const delay = nextHintDelay(s);
  if (delay === null) return;
  hintTimer = setTimeout(() => {
    setHint();
    scheduleHint();
  }, delay);
}
function showAttack(duration) {
  lockedUntil = performance.now() + duration;
  render();
  const buttons = app.querySelectorAll('.battle-controls button');
  buttons.forEach((button) => (button.disabled = true));
  setTimeout(
    () => buttons.forEach((button) => (button.disabled = false)),
    duration,
  );
}
function finish() {
  const s = session;
  recordResult(progress.records, s);
  const next = track.levels[track.levels.indexOf(s.level) + 1];
  s.next = next && playable(next) ? next : null;
  selected = s.next || s.level;
  persist();
  if (progress.sound) combatTone('win');
  speak(clearLine(catalog, s.level));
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

function action(name, value, objectId) {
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
      catalog = selectTheme(source, value);
      track = catalog.subjects[progress.track];
      progress.theme = catalog.id;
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
  if (performance.now() < lockedUntil) return;
  if (name === 'listen') {
    listen();
    scheduleHint();
    return;
  }
  if (name === 'hint' && s.phase === 'act') {
    setHint();
    scheduleHint();
    return;
  }
  const previousPhase = s.phase;
  const previousCharge = s.battle?.charge;
  const previousBlocks = s.battle?.blocks;
  const feedback = respond(s, name, value, objectId);
  if (feedback) speak(feedback);
  if (s.phase === 'result' && previousPhase === 'ready') {
    finish();
    showAttack(1400);
    return;
  }
  if (previousPhase === 'fight' &&
      (s.battle.charge !== previousCharge || s.battle.blocks !== previousBlocks)) {
    const blocked = s.battle.effect === 'shield';
    if (progress.sound) combatTone(blocked ? 'shield' : 'beam');
    if (blocked) speak(`光盾挡住了，试试发光的「${currentRound(s).answer}」。`);
    else if (s.phase === 'ready') speak('三层护盾全破了！点一下，释放必杀技！');
    else speak(catalog.text(currentRound(s).prompt));
    showAttack(850);
    return;
  }
  render();
  if (previousPhase !== s.phase) {
    if (s.phase === 'act') listenTaskCue();
    if (s.phase === 'teach') listen();
    if (s.phase === 'fight') {
      if (progress.sound && ['act', 'model'].includes(previousPhase)) combatTone('transform');
      speak(catalog.text(currentRound(s).prompt));
    }
  }
  scheduleHint();
}
function listenTaskCue() {
  const s = session;
  if (s.level.subject === 'english' && s.task.target)
    speak(spokenTarget(s.task), 'en-US');
  else speak(s.phase === 'teach' ? levelIntro(catalog, s.level) : catalog.text(s.level.task_prompt));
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
    action('drop', slot.dataset.slot, el.dataset.value);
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
  source = await loadCatalog();
  catalog = selectTheme(source, progress.theme);
  if (!catalog.subjects[progress.track]) progress.track = 'chinese';
  track = catalog.subjects[progress.track];
  chooseChapter(1);
  render();
} catch (error) {
  console.error(error);
  app.innerHTML =
    '<p class="loading">关卡资料未能载入。请在仓库运行 <code>python3 tools/play.py</code> 后刷新页面。</p>';
}
