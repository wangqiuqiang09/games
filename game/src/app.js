import { enableTracing } from './tracing.js';
import { loadCatalog } from './catalog.js';
import { levelNumber, levelOpen, nextPlayable, unlockedChapter } from './course.js';
import {
  loadProgress,
  saveProgress,
  narrate,
  silence,
  connectControls,
  combatTone,
} from './platform.js';
import { selectTheme, clearLine, sceneForLevel, activityBackdrop } from './themes.js';
import { startSession, respond, nextHintDelay, sceneFeedback } from './session.js';
import { dailyEnergy, enterLevel, eyeBreakMinutes, eyeBreakOptions, markDailyCompletion, recordResult } from './progress.js';
import { chargeLines, currentRound } from './battle.js';
import { baseCards, baseView, chaptersView, energyView, eyeBreakView, mapView, shortcutsView } from './map-view.js';
import { parentView, collectionView } from './reports-view.js';
import { createBookLibrary } from './book-library.js';
import { positionSceneEffects } from './scene-view.js';
import { playView } from './play-view.js';
import { button, esc, icon } from './ui.js';
import { blockLine, gameClip, hintLine, homeLine, lessonSpeech, miniVoice, openingLine, practiceLine, roundLine, teachingLine, sceneCount, sceneVoice, sceneWin } from './narration.js';
import { connectInput } from './input.js';
import { activeRecognition } from './recognition.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('dialog');
const progress = await loadProgress();
let lockedUntil = 0;
let source, catalog, selected, session, gateAnswer;
let baseTab = 'collection', handbook = null;
let eyeBreakElapsed = 0, eyeBreakStarted, eyeBreakTimer, eyeBreakOpen = false, eyeBreakNext;
const library = createBookLibrary({ app, dialog, progress, persist, navigate, active: () => isActive, notice });
let arenaOwner, arenaHost, arena;
let sceneArt = new Map(), collectionArt = new Map(), openingLevel;
function preloadImages(previous, sources) {
  const images = new Map();
  for (const src of new Set(sources.filter(Boolean))) {
    if (previous.has(src)) {
      images.set(src, previous.get(src));
      continue;
    }
    const img = new Image();
    img.src = src;
    images.set(src, { img, ready: img.decode().catch(() => {}) });
  }
  return images;
}
function warmLevel(level, transfer = false) {
  const { actor } = catalog.subjects[level.subject];
  const scene = level.scene_activity;
  const mini = level.mini_game;
  const skin = mini && catalog.miniGames[mini.game].themes[catalog.id];
  sceneArt = preloadImages(sceneArt, [
    activityBackdrop(catalog, level, transfer),
    actor.portrait ?? actor.reading_image ?? actor.image,
    ...Object.values(scene?.pictures ?? {}),
    scene?.touch_image, skin?.target, skin?.piece,
    ...(mini?.stages.flatMap(stage => (stage.cards ?? []).map(card => card.picture)) ?? []),
  ]);
  return Promise.all([...sceneArt.values()].map(entry => entry.ready));
}
function warmCollection() {
  collectionArt = preloadImages(collectionArt, [
    ...catalog.rewards.map(reward => reward.image),
    ...Object.values(catalog.subjects).map(({ actor }) => actor.home_portrait ?? actor.image),
  ]);
}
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
  choiceTimer,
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
function currentLine(lang, text) {
  const voice = catalog.subjects[session.level.subject].actor.voice_id;
  return { text, clip: gameClip(catalog, lang, text, voice), recordedOnly: !!(session.scene && voice) };
}
function speak(text, lang = 'zh-CN', fallbackText, requested = false) {
  if ((!progress.sound && !requested) || !text) return;
  const words = lessonSpeech(text, lang);
  const line = currentLine(lang, words);
  if (fallbackText) line.fallback = currentLine(lang, fallbackText).clip ?? catalog.defaultClips?.[lang]?.[fallbackText];
  narrate(words, lang, [line], voiceUnavailable);
}
function voiceUnavailable() {
  if (!session?.scene) { notice('本句暂时无法播放，可以看图继续。'); return; }
  session.audioUnavailable = true;
  const retry = app.querySelector('.quest-bar [data-action="listen"]');
  if (retry) retry.innerHTML = icon('sound') + '重试朗读';
  const cue = session.scene.visual_cue;
  if (session.phase === 'act' && cue) {
    session.visualCue = true;
    const caption = app.querySelector('.quest-speech p');
    if (caption) caption.textContent = catalog.text(cue);
  }
}
function speakLine({ text, lang, fallback }, requested = false) {
  speak(text, lang, fallback, requested);
}
function speakMini(event, requested = false) {
  if (!progress.sound && !requested) return;
  const { text, lang = 'zh-CN', intro } = miniVoice(session, event);
  const line = currentLine(lang, lessonSpeech(text, lang));
  const lines = intro ? [currentLine('zh-CN', lessonSpeech(intro)), line] : [line];
  narrate(text, lang, lines, voiceUnavailable);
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
  if (page === 'books' || page === 'reader') library.render(catalog, page);
  if (page === 'battle' || page === 'partners')
    app.innerHTML = shortcutsView(catalog, progress.track, page, progress.records);
  if (page === 'map' && selected) warmLevel(selected);
  if (page === 'play') {
    app.innerHTML = playView(catalog, track, session);
    if (session.scene && (session.assisted || session.phase === 'result')) positionSceneEffects(app);
    if (session.phase === 'trace') {
      const policy = session.level.tracing_policy;
      const guide = policy.mode === 'guided_stroke' && !session.freeTrace ? catalog.strokes[policy.target_glyph] : null;
      enableTracing(app.querySelector('.trace-pad canvas'), guide);
    }
  }
  if (page === 'parent') app.innerHTML = parentView(catalog, progress, handbook);
  if (page === 'collection')
    app.innerHTML = collectionView(catalog, progress.records);
  syncArena();
}
function navigate(to) {
  clearTimeout(hintTimer);
  clearTimeout(choiceTimer);
  openingLevel = null;
  library.stopVoice();
  clearDrag();
  page = to;
  if (to !== 'parent') handbook = null;
  if (to !== 'play') session = null;
  render();
  app.scrollTop = 0;
  updateEyeBreak();
}
function chooseChapter(number) {
  const track = catalog.subjects[progress.track];
  const unlocked = unlockedChapter(track.levels, progress.records);
  number ??= unlocked;
  if (number > unlocked) return;
  const available = track.levels.filter((l) => l.chapter === number);
  if (!available.length) return;
  chapter = number;
  selected =
    available.find((l) => !progress.records[l.level_id]?.cleared && levelOpen(track.levels, l, progress.records)) ||
    available.find((l) => levelOpen(track.levels, l, progress.records)) ||
    available[0];
}
async function openLevel(id, alternate = false) {
  const owner = Object.entries(catalog.subjects).find(([, t]) =>
    t.levels.some((l) => l.level_id === id),
  );
  if (!owner) return;
  const [trackId, subject] = owner;
  const level = subject.levels.find((l) => l.level_id === id);
  if (!levelOpen(subject.levels, level, progress.records)) {
    notice('先完成前面的守护任务，再来解锁这一关。');
    return;
  }
  updateEyeBreak({ id, alternate });
  if (openingLevel || dialog.open) return;
  const request = { page, selected };
  openingLevel = request;
  const transfer = alternate && ['independent', 'transfer'].includes(progress.records[id]?.best);
  await warmLevel(level, transfer);
  if (openingLevel !== request) return;
  openingLevel = null;
  updateEyeBreak({ id, alternate });
  if (page !== request.page || selected !== request.selected || dialog.open) return;
  progress.track = trackId;
  selected = level;
  chapter = level.chapter;
  const tier = enterLevel(progress.records, subject.levels, level);
  lockedUntil = 0;
  session = startSession(level, catalog.battle, tier, transfer, progress.fadingEnabled !== false);
  if (!progress.sound && session.scene?.visual_cue) session.visualCue = true;
  navigate('play');
  persist();
  if (session.mini) speakMini();
  else if (session.scene) speakLine(sceneVoice(catalog, session));
  else speak(openingLine(catalog, level));
}
function listenRound(s, requested = false) {
  speakLine(roundLine(catalog, currentRound(s)), requested);
}
function listen(requested = false) {
  const s = session;
  if (requested && s.audioUnavailable) { s.audioUnavailable = false; render(); }
  if (s.phase === 'mini') {
    respond(s, 'listen');
    speakMini(undefined, requested);
    return;
  }
  if (s.phase === 'charge') return speak(catalog.text(s.pulse.misses ? chargeLines.retry : chargeLines.start), 'zh-CN', undefined, requested);
  if (s.phase === 'fight') return listenRound(s, requested);
  if (s.phase === 'act') respond(s, 'listen');
  if (s.scene) {
    if (s.phase === 'scene-ready') speakLine({ text: catalog.text(s.castArmed ? sceneFeedback.arm : sceneFeedback.ready) }, requested);
    else speakLine(sceneVoice(catalog, s), requested);
  } else speakLine(s.phase === 'teach' ? teachingLine(catalog, s) : practiceLine(catalog, s), requested);
}
function setHint() {
  const s = session;
  const text = activeRecognition(s) ? practiceLine(catalog, s).text : hintLine(catalog, s);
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
function finish(count) {
  const s = session;
  const wasCleared = progress.records[s.level.level_id]?.cleared;
  recordResult(progress.records, s);
  const earnedBadge = markDailyCompletion(progress);
  const levels = catalog.subjects[s.level.subject].levels;
  selected = nextPlayable(levels, s.level) ?? s.level;
  chapter = selected.chapter;
  persist();
  const rewards = [];
  if (earnedBadge) rewards.push('太棒啦，今日守护勋章已点亮！');
  if (!wasCleared && levelNumber(s.level) % 10 === 5) rewards.push('能量宝箱已开启！到守护基地看看新徽章。');
  if (!wasCleared && levelNumber(s.level) % 10 === 0) rewards.push('章末闪卡已点亮！到守护基地看看吧。');
  if (rewards.length) notice(rewards.join(' '));
  if (progress.sound) combatTone('win');
  if (!s.scene) { speak(clearLine(catalog, s.level)); return; }
  if (!progress.sound) return;
  const words = s.mini?.game.win ?? sceneWin(catalog, s);
  const lines = count ? [count, words] : [words];
  narrate(words, 'zh-CN', lines.map(text => currentLine('zh-CN', text)), voiceUnavailable);
}
function openPanel(content) {
  dialog.innerHTML = content;
  dialog.setAttribute('aria-labelledby', 'panel-title');
  dialog.showModal();
}
function openEnergy() {
  silence();
  openPanel(energyView(catalog.subjects[progress.track], dailyEnergy(progress)));
  arena?.setActive(false);
}
function parentCheck(heading, label, cancel = '') {
  const a = 6 + Math.floor(Math.random() * 4),
    b = 6 + Math.floor(Math.random() * 4);
  gateAnswer = a * b;
  return `<form method="dialog">${heading}<label>${a} × ${b} 等于多少？<input name="answer" inputmode="numeric" required autocomplete="off"${cancel ? ' autofocus' : ''}></label><p role="status"></p><div class="actions">${cancel}<button class="primary">${label}</button></div></form>`;
}
function updateEyeBreak(nextLevel) {
  clearTimeout(eyeBreakTimer);
  const now = performance.now();
  if (eyeBreakStarted !== undefined) {
    eyeBreakElapsed += now - eyeBreakStarted;
    eyeBreakStarted = undefined;
  }
  const minutes = eyeBreakMinutes(progress);
  if (!catalog || !isActive || page === 'parent' || eyeBreakOpen || !minutes) return;

  const locked = progress.eyeBreakLocked === true;
  const pending = locked && progress.eyeBreakPending === true;
  const remaining = minutes * 60_000 - eyeBreakElapsed;
  if (!pending && remaining > 0) {
    eyeBreakStarted = now;
    eyeBreakTimer = setTimeout(updateEyeBreak, remaining);
    return;
  }
  // Let the child see their result before reminding them at the next navigation.
  if (dialog.open || (page === 'play' && !nextLevel)) return;
  eyeBreakOpen = true;
  eyeBreakNext = nextLevel;
  if (locked && !pending) {
    progress.eyeBreakPending = true;
    persist();
  }
  library.stopVoice();
  const check = locked ? parentCheck('', '请家长验证后继续') : '';
  openPanel(eyeBreakView(catalog.subjects[progress.track], check));
  arena?.setActive(false);
}
dialog.addEventListener('submit', (e) => {
  const input = dialog.querySelector('[name=answer]');
  if (!input) return;
  e.preventDefault();
  if (Number(input.value) !== gateAnswer) {
    dialog.querySelector('[role=status]').textContent = '请再算一次。';
    input.select();
    return;
  }
  if (eyeBreakOpen) {
    delete progress.eyeBreakPending;
    persist();
    dialog.close();
  } else {
    dialog.close();
    navigate('parent');
  }
});
dialog.addEventListener('cancel', (event) => {
  if (eyeBreakOpen && progress.eyeBreakLocked === true) event.preventDefault();
});
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  const nextLevel = eyeBreakNext;
  if (eyeBreakOpen) {
    eyeBreakOpen = false;
    eyeBreakNext = undefined;
    eyeBreakElapsed = 0;
  }
  updateEyeBreak();
  if (dialog.open) return;
  arena?.setActive(isActive);
  scheduleHint();
  if (nextLevel && isActive) openLevel(nextLevel.id, nextLevel.alternate);
});
let isActive = true;
function setActive(active) {
  isActive = active;
  document.body.toggleAttribute('data-inactive', !active);
  updateEyeBreak();
  arena?.setActive(active && !dialog.open);
  if (!active) {
    clearTimeout(hintTimer);
    clearDrag();
    library.stopVoice();
    return;
  }
  if (page === 'map' && catalog && !dialog.open) render();
  scheduleHint();
}
function back() {
  if (dialog.open) {
    if (!eyeBreakOpen || progress.eyeBreakLocked !== true) dialog.close();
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
    dialog.innerHTML = `<h2>要回到地图吗？</h2><p>这次挑战还没结束。</p><div class="actions">${button('cancel', icon('play') + '继续挑战')}${button('leave', icon('map') + '回到地图')}</div>`;
    dialog.showModal();
    arena?.setActive(false);
  } else navigate('map');
  return true;
}
connectControls({ back, activeChanged: setActive });

app.addEventListener('change', ({ target }) => {
  if (page !== 'parent' || !handbook || !target.matches('[data-handbook]')) return;
  const { handbook: field } = target.dataset;
  if (field === 'track' && catalog.subjects[target.value]) {
    handbook.track = target.value;
    handbook.chapter = catalog.subjects[target.value].levels[0].chapter;
  } else if (field === 'chapter') {
    handbook.chapter = Number(target.value);
  }
  render();
  app.querySelector(`[data-handbook="${field}"]`)?.focus();
});

function action(name, value, objectId) {
  if (!catalog) return;
  if ((page === 'books' || page === 'reader') && library.handle(name, value)) return;
  switch (name) {
    case 'books':
      if (dialog.open) dialog.close();
      navigate('books');
      return;
    case 'leave':
      dialog.close();
      navigate('map');
      return;
    case 'back':
      back();
      return;
    case 'menu':
      openPanel(baseView(catalog, progress.records, progress.sound, baseTab));
      return;
    case 'base-tab': {
      const cards = dialog.querySelector('.base-cards');
      if (!dialog.open || !cards || value === baseTab) return;
      baseTab = value;
      for (const tab of dialog.querySelectorAll('[data-action=base-tab]')) {
        tab.setAttribute('aria-pressed', String(tab.dataset.value === baseTab));
      }
      cards.innerHTML = baseCards(catalog, progress.records, baseTab);
      cards.scrollTop = 0;
      return;
    }
    case 'parent-tab':
      if (page !== 'parent') return;
      handbook = value === 'handbook' ? { track: progress.track, chapter } : null;
      render();
      app.querySelector('[data-action=parent-tab][aria-pressed=true]')?.focus({ preventScroll: true });
      return;
    case 'chapters':
      openPanel(chaptersView(catalog.subjects[progress.track], chapter, progress.records));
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
      if (page !== 'parent') openPanel(parentCheck('<h2 id="panel-title">请家长解锁</h2>', '进入家长中心', button('cancel', '返回')));
      return;
    case 'energy':
      openEnergy();
      return;
    case 'home-listen': {
      const text = homeLine(catalog, selected);
      const voice = catalog.subjects[progress.track].actor.voice_id;
      narrate(text, 'zh-CN', [{ text, clip: gameClip(catalog, 'zh-CN', text, voice) }], voiceUnavailable);
      return;
    }
    case 'eye-break-minutes': {
      const minutes = Number(value);
      if (page !== 'parent' || !eyeBreakOptions.includes(minutes) || minutes === eyeBreakMinutes(progress)) return;
      progress.eyeBreakMinutes = minutes;
      eyeBreakElapsed = 0;
      persist();
      render();
      app.querySelector('[data-action=eye-break-minutes][aria-pressed=true]')?.focus({ preventScroll: true });
      return;
    }
    case 'eye-break-lock':
      if (page !== 'parent' || !eyeBreakMinutes(progress)) return;
      progress.eyeBreakLocked = progress.eyeBreakLocked !== true;
      persist();
      render();
      app.querySelector('[data-action=eye-break-lock]')?.focus({ preventScroll: true });
      return;
    case 'fading':
      if (page !== 'parent') return;
      progress.fadingEnabled = progress.fadingEnabled === false;
      persist();
      render();
      app.querySelector('[data-action=fading]')?.focus({ preventScroll: true });
      return;
    case 'collection':
    case 'partners':
    case 'battle':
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
      }
      return;
    }
    case 'theme':
      if (page !== 'parent') return;
      catalog = selectTheme(source, value);
      warmCollection();
      progress.theme = catalog.id;
      persist();
      render();
      return;
    case 'track':
      if (!catalog.subjects[value]) return;
      progress.track = value;
      chooseChapter();
      persist();
      render();
      app.querySelector('[data-action=track][aria-pressed=true]')?.focus({ preventScroll: true });
      return;
    case 'chap':
      if (dialog.open) dialog.close();
      chooseChapter(Number(value));
      render();
      app.querySelector('[data-action=chapters]')?.focus({ preventScroll: true });
      return;
    case 'select': {
      const { levels } = catalog.subjects[progress.track];
      const level = levels.find((l) => l.level_id === value && l.chapter === chapter);
      if (!level || !levelOpen(levels, level, progress.records)) {
        notice('先完成前面的守护任务，再来解锁这一关。');
        return;
      }
      const keyboard = document.activeElement?.matches(':focus-visible');
      selected = level;
      render();
      if (keyboard) app.querySelector('.home-node.current')?.focus();
      return;
    }
    case 'transfer':
      if (session?.phase === 'result' && session.level.level_id === value && session.scene?.transfer) openLevel(value, true);
      return;
    case 'play':
      openLevel(value);
      return;
  }
  const s = session;
  if (!s || page !== 'play' || !isActive || dialog.open) return;
  const recognition = activeRecognition(s);
  if (recognition?.waiting) return;
  if (name === 'hear-word' && s.phase === 'result' && ['greet','animals'].includes(s.scene?.kind)) {
    speakLine(sceneVoice(catalog, s), true);
    return;
  }
  if (name === 'listen') {
    listen(true);
    scheduleHint();
    return;
  }
  if (performance.now() < lockedUntil) return;
  if (!s.scene && name === 'hint' && s.phase === 'act') {
    setHint();
    scheduleHint();
    return;
  }
  const previousStep = s.step, previousStage = s.stageIndex;
  const previousPhase = s.phase;
  const previousCharge = s.battle?.charge;
  const previousBlocks = s.battle?.blocks;
  if (name === 'catch-light' && s.phase === 'charge') {
    const track = app.querySelector('.light-track').getBoundingClientRect();
    const orb = app.querySelector('.light-orb').getBoundingClientRect();
    value = (orb.left + orb.width / 2 - track.left) / track.width;
  }
  const keyboardCharge = document.activeElement?.matches('button:focus-visible');
  const response = respond(s, name, value, objectId);
  if (recognition?.waiting) {
    clearDrag();
    choiceTimer = setTimeout(() => {
      recognition.waiting = false;
      if (s === session && page === 'play') render();
    }, 1200);
  }
  if (s.phase === 'mini' && previousPhase === 'mini') {
    s.message = response && !['next', 'preview'].includes(response) ? miniVoice(s, response).text : '';
    render();
    if (response) speakMini(response);
    return;
  }
  const feedback = previousPhase === 'mini' ? undefined : s.scene && ['count', 'load'].includes(s.task.kind) && /^\d+$/.test(response)
    ? sceneCount(catalog, s, response) : response;
  if (s.phase === 'result' && previousPhase !== 'result') {
    finish(!s.mini && s.scene && s.task.kind === 'count' ? feedback : null);
    if (s.scene) render();
    else showAttack(s.rules.finish_ms);
    return;
  }
  if (feedback) speak(catalog.text(feedback));
  if (s.phase === 'charge') {
    if (previousPhase !== 'charge') speak(catalog.text(chargeLines.start));
    render();
    if (keyboardCharge) app.querySelector('[data-action="catch-light"]').focus({ preventScroll: true });
    scheduleHint();
    return;
  }
  if (
    s.battle && (previousPhase === 'fight' || previousPhase === 'charge') &&
    (s.battle.charge !== previousCharge || s.battle.blocks !== previousBlocks)
  ) {
    const blocked = s.battle.effect === 'shield';
    if (progress.sound) combatTone(blocked ? 'shield' : s.battle.starHit ? 'star' : 'beam');
    if (blocked) speak(blockLine(currentRound(s).answer));
    else if (s.phase === 'ready') speak(catalog.text(s.rules.ready_voice));
    else listenRound(s);
    showAttack(s.rules.attack_ms);
    return;
  }
  render();
  if (s.scene) {
    if (s.phase === 'trace' && s.scene.trace_voice && previousPhase !== 'trace') speakLine(sceneVoice(catalog, s));
    else if (s.phase === 'scene-ready' && previousPhase !== s.phase) {
      if (progress.sound) combatTone(s.stars ? 'star' : 'beam');
      speak(catalog.text(sceneFeedback.ready));
    }
    else if (s.phase === 'act' && (previousStage !== s.stageIndex || previousPhase === 'trace')) speakLine(sceneVoice(catalog, s));
    return;
  }
  if (s.phase === 'act' && s.task.kind === 'practice' && (previousStep !== s.step || previousStage !== s.stageIndex)) speakLine(practiceLine(catalog, s));
  if (previousPhase !== s.phase) {
    if (s.phase === 'act') speakLine(practiceLine(catalog, s));
    if (s.phase === 'teach') listen();
    if (s.phase === 'fight') {
      if (progress.sound && ['act', 'model'].includes(previousPhase))
        combatTone('transform');
      listenRound(s);
    }
  }
  scheduleHint();
}

try {
  const [loaded, styles] = await Promise.all([loadCatalog(), window.welcomeStyles]);
  if (styles?.some(ok => !ok)) throw new Error('Game stylesheet could not load');
  source = loaded;
  catalog = selectTheme(source, progress.theme);
  warmCollection();
  if (!catalog.subjects[progress.track]) progress.track = Object.keys(catalog.subjects)[0];
  chooseChapter();
  render();
  updateEyeBreak();
} catch (error) {
  console.error(error);
  window.showWelcomeError();
}
