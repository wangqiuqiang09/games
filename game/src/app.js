import { enableTracing } from './tracing.js';
import { currentStage } from './practice.js';
import { loadCatalog } from './catalog.js';
import { playable, nextPlayable } from './course.js';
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
import { baseView, chaptersView, mapView, levelsView, shortcutsView } from './map-view.js';
import { branchesView, parentView, collectionView } from './reports-view.js';
import { shelfView, readerView } from './books-view.js';
import { playView } from './play-view.js';
import { button, esc } from './ui.js';
import { spokenTarget } from './tasks.js';
import { connectInput } from './input.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('dialog');
const progress = await loadProgress();
let lockedUntil = 0;
let source, catalog, selected, session, gateAnswer;
let book, bookIndex = 0, bookLang = 'zh-CN';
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
      const track = catalog.subjects[owner.level.subject];
      arena = createArena(slot, {
        actor: track.actor,
        battle: owner.rules,
        enemy: track.enemy,
        backdrop: sceneForLevel(catalog, owner.level),
      });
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
  noticeTimer;
const clearDrag = connectInput({
  action,
  pauseHints: () => clearTimeout(hintTimer),
  resumeHints: scheduleHint,
});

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
  narrate(text, lang, catalog.theme.voice_clips?.[lang]?.[text],
    () => notice('本句暂时无法播放，可以看图继续。'));
}
function render() {
  const track = catalog.subjects[progress.track];
  document.body.dataset.page = page;
  if (page === 'map')
    app.innerHTML = mapView(
      catalog,
      progress,
      progress.track,
      chapter,
      selected,
    );
  if (page === 'books') app.innerHTML = shelfView(catalog, progress.bookmarks);
  if (page === 'reader') app.innerHTML = readerView(catalog, book, bookIndex, bookLang);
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
  if (page === 'play') {
    app.innerHTML = playView(catalog, track, session);
    if (session.phase === 'trace') {
      const policy = session.level.tracing_policy;
      const guide = policy.mode === 'guided_stroke' && !session.freeTrace ? catalog.strokes[policy.target_glyph] : null;
      enableTracing(app.querySelector('.trace-pad canvas'), guide);
    }
  }
  if (page === 'parent') app.innerHTML = parentView(catalog, progress.records);
  if (page === 'collection')
    app.innerHTML = collectionView(catalog, progress.records);
  syncArena();
}
function navigate(to) {
  clearTimeout(hintTimer);
  silence();
  clearDrag();
  page = to;
  if (to !== 'play') session = null;
  render();
  app.scrollTop = 0;
}
function chooseChapter(number) {
  const track = catalog.subjects[progress.track];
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
  selected = level;
  chapter = level.chapter;
  const tier = enterLevel(progress.records, subject.levels, level);
  lockedUntil = 0;
  session = startSession(level, catalog.battle, tier);
  navigate('play');
  persist();
  speak(levelIntro(catalog, level));
}
function listenRound(s) {
  const round = currentRound(s);
  speak(round.voice ?? catalog.text(round.prompt), round.lang ?? 'zh-CN');
}
function listen() {
  const s = session;
  if (s.phase === 'fight') {
    listenRound(s);
    return;
  }
  if (s.phase === 'act') {
    respond(s, 'listen');
    if (s.task.kind === 'practice') return listenTaskCue();
  }
  const term = spokenTarget(s.task);
  if (s.level.subject === 'english' && s.task.target) speak(term, 'en-US');
  else if (s.phase === 'teach' && s.task.target)
    speak(`${levelIntro(catalog, s.level)} ${term}`);
  else
    speak(
      s.phase === 'teach'
        ? levelIntro(catalog, s.level)
        : catalog.text(s.level.task_prompt),
    );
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
  const levels = catalog.subjects[s.level.subject].levels;
  selected = nextPlayable(levels, s.level) ?? s.level;
  chapter = selected.chapter;
  persist();
  if (progress.sound) combatTone('win');
  speak(clearLine(catalog, s.level));
}
function openGate() {
  clearTimeout(hintTimer);
  const a = 6 + Math.floor(Math.random() * 4),
    b = 6 + Math.floor(Math.random() * 4);
  gateAnswer = a * b;
  dialog.removeAttribute('aria-labelledby');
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
  if (page === 'reader') {
    navigate('books');
    return true;
  }
  if (page === 'play' && session.phase !== 'result') {
    clearTimeout(hintTimer);
    silence();
    dialog.removeAttribute('aria-labelledby');
    dialog.innerHTML = `<h2>要回到地图吗？</h2><p>这次挑战还没结束。</p><div class="actions">${button('cancel', '继续挑战')}${button('leave', '回到地图')}</div>`;
    dialog.showModal();
    arena?.setActive(false);
  } else navigate('map');
  return true;
}
connectControls({ back, activeChanged: setActive });

function readAloud({ replay = false } = {}) {
  if (!isActive || (!progress.sound && !replay)) {
    silence();
    return;
  }
  const spread = book.pages[bookIndex];
  narrate(spread.text[bookLang], bookLang, spread.audio[bookLang],
    () => notice('本页暂时无法朗读。'));
}
function bookmark(index) {
  progress.bookmarks = { ...progress.bookmarks, [book.id]: index };
  persist();
}
function action(name, value, objectId) {
  if (!catalog) return;
  switch (name) {
    case 'books':
      navigate('books');
      return;
    case 'read-book': {
      book = catalog.books.find((item) => item.id === value);
      if (!book) return;
      const saved = progress.bookmarks?.[book.id];
      bookIndex = Number.isInteger(saved) && saved >= 0 && saved < book.pages.length ? saved : 0;
      navigate('reader');
      readAloud();
      return;
    }
    case 'turn-book':
      if (page !== 'reader') return;
      bookIndex = Math.max(0, Math.min(book.pages.length - 1, bookIndex + Number(value)));
      bookmark(bookIndex);
      render();
      readAloud();
      return;
    case 'finish-book':
      if (page === 'reader') { bookmark(book.pages.length); navigate('books'); }
      return;
    case 'book-lang':
      bookLang = bookLang === 'zh-CN' ? 'en-US' : 'zh-CN';
      render();
      readAloud();
      return;
    case 'book-listen':
      readAloud({ replay: true });
      return;
    case 'animate-book':
      app.querySelector('.book-spread')?.classList.toggle('explored');
      return;
    case 'leave':
      dialog.close();
      navigate('map');
      return;
    case 'back':
      back();
      return;
    case 'menu':
      dialog.innerHTML = baseView(catalog, catalog.subjects[progress.track], chapter, progress.sound);
      dialog.setAttribute('aria-labelledby', 'panel-title');
      dialog.showModal();
      return;
    case 'chapters':
      dialog.innerHTML = chaptersView(catalog.subjects[progress.track], chapter);
      dialog.setAttribute('aria-labelledby', 'panel-title');
      dialog.showModal();
      dialog.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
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
      if (soundButton) {
        soundButton.setAttribute('aria-pressed', String(progress.sound));
        soundButton.querySelector('span').textContent = progress.sound ? '声音开' : '声音关';
      }
      return;
    }
    case 'theme':
      if (page !== 'parent') return;
      catalog = selectTheme(source, value);
      progress.theme = catalog.id;
      persist();
      render();
      return;
    case 'track':
      progress.track = value;
      chooseChapter(1);
      persist();
      render();
      return;
    case 'chap':
      if (dialog.open) dialog.close();
      chooseChapter(Number(value));
      render();
      app.querySelector('[data-action=chapters]')?.focus({ preventScroll: true });
      return;
    case 'locate':
      selected = catalog.subjects[progress.track].levels.find(
        (l) => l.level_id === value,
      );
      navigate('map');
      return;
    case 'select':
      selected = catalog.subjects[progress.track].levels.find(
        (l) => l.level_id === value,
      );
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
  const previousStep = s.step, previousStage = s.stageIndex;
  const previousPhase = s.phase;
  const previousCharge = s.battle?.charge;
  const previousBlocks = s.battle?.blocks;
  const feedback = respond(s, name, value, objectId);
  if (feedback) speak(catalog.text(feedback));
  if (s.phase === 'result' && previousPhase === 'ready') {
    finish();
    showAttack(s.rules.finish_ms);
    return;
  }
  if (
    previousPhase === 'fight' &&
    (s.battle.charge !== previousCharge || s.battle.blocks !== previousBlocks)
  ) {
    const blocked = s.battle.effect === 'shield';
    if (progress.sound) combatTone(blocked ? 'shield' : 'beam');
    if (blocked) speak(`光盾挡住了，试试发光的「${currentRound(s).answer}」。`);
    else if (s.phase === 'ready') speak(catalog.text(s.rules.ready_voice));
    else listenRound(s);
    showAttack(s.rules.attack_ms);
    return;
  }
  render();
  if (s.phase === 'act' && s.task.kind === 'practice' && (previousStep !== s.step || previousStage !== s.stageIndex)) listenTaskCue();
  if (previousPhase !== s.phase) {
    if (s.phase === 'act') listenTaskCue();
    if (s.phase === 'teach') listen();
    if (s.phase === 'fight') {
      if (progress.sound && ['act', 'model'].includes(previousPhase))
        combatTone('transform');
      listenRound(s);
    }
  }
  scheduleHint();
}
function listenTaskCue() {
  const s = session;
  if (s.task.kind === 'practice') {
    const stage = currentStage(s);
    if (stage.voice?.[s.step]) speak(stage.voice[s.step], stage.lang ?? 'zh-CN');
    else speak(catalog.text(stage.cues?.[s.step] ?? stage.prompt));
    return;
  }
  if (s.level.subject === 'english' && s.task.target)
    speak(spokenTarget(s.task), 'en-US');
  else speak(catalog.text(s.level.task_prompt));
}

try {
  source = await loadCatalog();
  catalog = selectTheme(source, progress.theme);
  if (!catalog.subjects[progress.track]) progress.track = Object.keys(catalog.subjects)[0];
  chooseChapter(1);
  render();
} catch (error) {
  console.error(error);
  app.innerHTML =
    '<p class="loading">关卡资料未能载入。请在仓库运行 <code>python3 tools/play.py</code> 后刷新页面。</p>';
}
