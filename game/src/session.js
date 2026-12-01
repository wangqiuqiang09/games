import { practiceAction } from './practice.js';
import { mission, stoneLine } from './tasks.js';
import { battleRounds, beginCharge, canUseStar, chargeLines, releaseCharge, strike } from './battle.js';
import { miniAction, newMini } from './minigame.js';
import { levelNumber } from './course.js';
import { activeRecognition, missedChoice, newRecognition, resetRecognition } from './recognition.js';

export function startSession(level, rules, tier = 'A', alternate = false, fading = true) {
  const game = level.mini_game;
  const base = game ? { kind: 'minigame' } : level.scene_activity;
  const transfer = !!(alternate && base?.transfer);
  const scene = transfer ? { ...base, ...base.transfer } : base;
  return {
    level,
    rules,
    tier,
    task: mission(level, tier),
    phase: game ? 'mini' : scene ? 'act' : 'teach',
    mini: game ? newMini(game) : null,
    recognition: newRecognition(level, fading),
    scene, transfer, discovered: !scene?.discover,
    replays: 0, removals: 0, castArmed: false, stars: 0,
    errors: 0,
    hint: 0,
    highestHint: 0,
    assisted: false,
    selected: null,
    used: new Set(),
    open: [],
    counts: {},
    step: 0,
    stageIndex: 0,
    shieldReady: false,
    coopMode: level.gameplay_mode.startsWith('coop_parent') && levelNumber(level) % 10 !== 9
      ? 'family'
      : 'partner',
    message: '',
  };
}

export function nextHintDelay(s) {
  if (s.scene || s.phase !== 'act' || activeRecognition(s) || s.hint >= 3) return null;
  const delays = Object.values(s.level.hint_ladder).map(
    (h) => h.delay_sec_by_tier[s.tier],
  );
  return 1000 * (delays[s.hint] - (s.hint ? delays[s.hint - 1] : 0));
}

export function resultFor(s) {
  if (s.scene && !s.battle) {
    const mastery = s.assisted ? 'seen_demo' : s.highestHint ? 'prompted' : s.transfer ? 'transfer' : 'independent';
    const result = { mastery };
    if (s.mini ? s.mini.game.charge : s.level.rhythm_type === 'tokusatsu_climax') result.tier = s.rules.grades.find(g => g.max_blocks === null || s.errors <= g.max_blocks).tier;
    return result;
  }
  const { blocks } = s.battle;
  return {
    tier: s.rules.grades.find((grade) => grade.max_blocks === null || blocks <= grade.max_blocks).tier,
    mastery: s.assisted
      ? 'seen_demo'
      : s.highestHint || blocks || s.tier === 'B'
        ? 'prompted'
        : 'independent',
  };
}

function beginFight(s) {
  s.battle = {
    rounds: battleRounds(s.level, s.task, s.tier),
    charge: 0,
    blocks: 0,
    combo: 0,
    effect: '',
  };
  s.phase = 'fight';
  s.selected = null;
  s.message = '';
}

function success(s, complete) {
  s.message = '做到了，继续！';
  if (!complete) return;
  if (!s.scene) return beginFight(s);
  if (s.level.rhythm_type === 'tokusatsu_climax') return beginCharge(s);
  s.result = resultFor(s);
  s.phase = 'result';
}
export const retryLines = {
  general: '护盾接住了，再试一次吧。',
  shape: '看看窗片和窗口的形状。',
  memory: '这两张还没有配成对，翻下一张再试。',
  check: '再数一数，可以调整后再检查。',
};
function retry(s, message = s.scene ? (s.scene.retry || sceneFeedback.retry) : retryLines.general) {
  s.errors++;
  s.message = message;
  return message;
}
function familyReady(s) {
  if (s.coopMode === 'family' && !s.shieldReady) {
    s.message = '请家长先点亮护盾，再由小英雄接力。';
    return false;
  }
  return true;
}
export const sceneFeedback = {
  retry: '再看一眼，试试另一个。',
  short: '还有空着的灯，再装一些试试。',
  remember: '我帮你记住这张。找找它的伙伴吧。',
  paired: '一对脚印找到了！一个分身变成了气球。',
  extra: '看看多出来的那一块，可以把它拿回来。',
  arm: '能量到了手心，点一下伙伴面前的怪兽吧。',
  ready: '能量齐了！从伙伴的手心划向怪兽，送出守护光。',
};
export function canTrace(level) {
  const policy = level.tracing_policy;
  if (!policy?.target_glyph || policy.mode === 'none') return false;
  if (level.scene_activity) return !!level.scene_activity.trace;
  if (level.subject === 'english' && ['audio_pic_listen_speak','letter_sounds'].includes(level.teach_mode)) return false;
  return !String(policy.age_5_6_behavior || '').startsWith('skip');
}
function drop(s, slot, objectId = s.selected) {
  const task = s.task;
  if (!familyReady(s)) return;
  const o = task.objects.find((obj) => obj.id === objectId);
  if (s.scene && ['place', 'load'].includes(task.kind) && slot !== 'goal') {
    if (task.kind === 'load' && slot === 'ground' && o && s.used.delete(o.id)) {
      s.removals++; s.selected = null; return String(s.used.size);
    }
    return;
  }
  if (!o) {
    if (s.scene?.on_pick) return s.scene.after_discover || s.scene.prompt;
    s.message = '先选一个物品。';
    return;
  }
  s.selected = null;
  switch (task.kind) {
    case 'place':
      if (o === task.target) success(s, true);
      else {
        missedChoice(s, o.id, task.objects.length);
        return retry(s);
      }
      break;
    case 'sequence':
      if (o.label === task.targets[s.step]) {
        s.used.add(o.id);
        s.step++;
        success(s, s.step === task.targets.length);
      } else return retry(s);
      break;
    case 'shape':
      if (o.shape === slot) {
        s.used.add(o.id);
        success(s, s.used.size === task.goal);
      } else return retry(s, retryLines.shape);
      break;
    case 'load': {
      const before = s.used.size;
      s.used.add(o.id);
      if (s.scene && before !== s.used.size) return String(s.used.size);
      break;
    }
  }
}
function chooseObject(s, id) {
  const t = s.task;
  const o = t.objects.find((obj) => obj.id === id);
  if (!o || !familyReady(s) || (s.used.has(id) && t.kind !== 'load')) return;
  switch (t.kind) {
    case 'pick':
      if (o === t.target) success(s, true);
      else {
        missedChoice(s, o.id, t.objects.length);
        return retry(s);
      }
      break;
    case 'count':
      s.used.add(id);
      success(s, s.used.size === t.goal);
      return String(s.used.size);
    case 'load':
      if (s.scene) {
        if (s.used.delete(id)) { s.selected = null; s.removals++; return String(s.used.size); }
        s.selected = s.selected === id ? null : id;
        return;
      }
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
      if (s.scene && s.open.length === 1) { s.message = sceneFeedback.remember; return s.message; }
      if (s.open.length === 2) {
        const first = t.objects.find((obj) => obj.id === s.open[0]);
        if (first.pair === o.pair) {
          s.open.forEach((card) => s.used.add(card));
          s.open = [];
          success(s, s.used.size === 2 * t.goal);
          if (s.scene && s.phase === 'act') { s.message = sceneFeedback.paired; return s.message; }
        } else return retry(s, retryLines.memory);
      }
      break;
    }
    default:
      s.selected = id;
      if (s.scene?.on_pick) {
        s.message = stoneLine(s.scene, o);
        return s.message;
      }
      s.message = '现在点一下要放的位置。';
  }
}
// A command changes only this session. Optional feedback is spoken by the host.
export function respond(s, name, value, objectId) {
  const recognition = activeRecognition(s);
  if (recognition && ['object', 'mini-object', 'drop'].includes(name) &&
      recognition.dimmed.has(name === 'drop' ? objectId ?? s.selected : value)) return;
  if (recognition && name === 'hint') {
    recognition.revealed = true;
    s.highestHint = Math.max(s.highestHint, 1);
  }
  if (s.phase === 'mini') {
    const event = miniAction(s, name, value, objectId);
    if (event === 'done') {
      if (s.mini.game.charge) beginCharge(s);
      else {
        s.result = resultFor(s);
        s.phase = 'result';
      }
    }
    return event;
  }
  if (s.phase === 'charge') return releaseCharge(s, name, value);
  if (name === 'trace-mode' && s.phase === 'trace') {
    s.freeTrace = !s.freeTrace;
    return;
  }
  if (name === 'trace' && canTrace(s.level) && (['teach', 'trace'].includes(s.phase) || (s.scene && s.phase === 'act'))) {
    s.phase = 'trace';
    return;
  }
  if (name === 'begin' && ['teach', 'trace'].includes(s.phase)) {
    s.phase = s.battle ? 'fight' : 'act';
    return;
  }
  if (name === 'fight' && s.phase === 'model') return beginFight(s);
  if (name === 'finish' && s.phase === 'ready') {
    s.result = resultFor(s);
    s.phase = 'result';
    return;
  }
  if (s.phase === 'scene-ready') {
    if (name === 'arm') { s.castArmed = true; return sceneFeedback.arm; }
    if ((name === 'finish' && s.castArmed) || (name === 'drop' && value === 'foe' && objectId === 'beam') || name === 'hold-cast') {
      s.result = resultFor(s); s.phase = 'result';
    }
    return;
  }
  if (s.phase === 'fight') {
    if (name === 'review') {
      s.highestHint = Math.max(1, s.highestHint);
      s.phase = 'teach';
    } else if (name === 'star-clue' && canUseStar(s)) {
      s.stars--;
      s.battle.hinted = true;
      s.highestHint = Math.max(1, s.highestHint);
      return chargeLines.clue;
    } else if (name === 'support') s.shieldReady = true;
    else if (name === 'answer' && familyReady(s)) strike(s, value);
    return;
  }
  if (s.phase !== 'act') return;
  if (name === 'listen') { s.replays++; return; }
  if (s.scene && name === 'discover' && !s.discovered) { s.discovered = true; s.message = ''; return s.scene.after_discover; }
  if (s.scene && (name === 'hint' || name === 'assist')) {
    s.hint = Math.min(3, s.hint + 1); s.highestHint = s.hint;
    if (name === 'assist') s.assisted = true;
    s.message = (s.stageIndex && s.scene.second_hint) || s.scene.hint;
    return s.message;
  }
  if (!s.discovered) return;
  s.message = '';
  if (s.task.kind === 'practice' && ['object', 'drop', 'check', 'remove', 'tone'].includes(name)) {
    if (!familyReady(s)) return;
    const feedback = practiceAction(s, name, value, objectId);
    if (feedback === 'retry') {
      if (recognition) missedChoice(s, value, s.task.stages[s.stageIndex].choices.length);
      return retry(s, recognition ? sceneFeedback.retry : undefined);
    }
    if (feedback === 'advance') success(s, false);
    if (feedback === 'complete') {
      if (s.stageIndex + 1 === s.task.stages.length) return success(s, true);
      s.stageIndex++;
      if (recognition) {
        resetRecognition(s);
        s.hint = 0;
      }
      s.step = 0;
      s.used.clear();
      s.counts = {};
      s.selected = null;
      success(s, false);
    }
    return;
  }
  switch (name) {
    case 'hint':
      s.hint = Math.min(3, s.hint + 1);
      if (s.hint >= 2) s.highestHint = Math.max(s.highestHint, s.hint);
      s.message = value;
      break;
    case 'object':
      return chooseObject(s, value);
    case 'drop':
      return drop(s, value, objectId);
    case 'check': {
      if (!['load', 'shield'].includes(s.task.kind)) return;
      const okay =
        s.task.kind === 'load'
          ? s.used.size === s.task.goal
          : s.task.objects.every(
              (o) => s.counts[o.id] === s.task.needs[o.shape],
            );
      if (okay) success(s, true);
      else if (s.scene && s.task.kind === 'load') return retry(s, s.used.size < s.task.goal ? sceneFeedback.short : sceneFeedback.extra);
      else return retry(s, retryLines.check);
      break;
    }
    case 'remove':
      s.counts[value] = Math.max(0, (s.counts[value] || 0) - 1);
      break;
    case 'coop':
      s.coopMode = s.coopMode === 'family' ? 'partner' : 'family';
      s.shieldReady = false;
      if (s.scene?.kind === 'relay') return s.coopMode === 'family' ? s.scene.prompt : s.scene.solo_prompt ?? s.scene.prompt;
      break;
    case 'support':
      s.shieldReady = true;
      if (s.scene?.kind === 'relay') return s.scene.hint;
      break;
    case 'assist':
      if (s.hint === 3) {
        s.assisted = true;
        s.phase = 'model';
      }
      break;
  }
}
