import { practiceAction } from './practice.js';
import { mission } from './tasks.js';
import { battleRounds, strike } from './battle.js';

export function startSession(level, rules, tier = 'A') {
  return {
    level,
    rules,
    tier,
    task: mission(level, tier),
    phase: 'teach',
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
    coopMode: level.gameplay_mode.startsWith('coop_parent')
      ? 'family'
      : 'partner',
    message: '',
  };
}

export function nextHintDelay(s) {
  if (s.phase !== 'act' || s.hint >= 3) return null;
  const delays = Object.values(s.level.hint_ladder).map(
    (h) => h.delay_sec_by_tier[s.tier],
  );
  return 1000 * (delays[s.hint] - (s.hint ? delays[s.hint - 1] : 0));
}

export function resultFor(s) {
  const { blocks } = s.battle;
  return {
    tier: s.rules.grades.find((grade) => grade.max_blocks === null || blocks <= grade.max_blocks).tier,
    mastery: s.assisted
      ? 'seen_demo'
      : s.highestHint || s.errors || blocks || s.tier === 'B'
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
  if (complete) beginFight(s);
}
export const retryLines = {
  general: '护盾接住了，再试一次吧。',
  shape: '看看窗片和窗口的形状。',
  memory: '这两张还没有配成对，翻下一张再试。',
  check: '再数一数，可以调整后再检查。',
};
function retry(s, message = retryLines.general) {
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
function drop(s, slot, objectId = s.selected) {
  const task = s.task;
  if (!familyReady(s)) return;
  const o = task.objects.find((obj) => obj.id === objectId);
  if (!o) {
    s.message = '先选一个物品。';
    return;
  }
  s.selected = null;
  switch (task.kind) {
    case 'place':
      if (o === task.target) success(s, true);
      else return retry(s);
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
    case 'load':
      s.used.add(o.id);
      break;
  }
}
function chooseObject(s, id) {
  const t = s.task;
  const o = t.objects.find((obj) => obj.id === id);
  if (!o || !familyReady(s) || (s.used.has(id) && t.kind !== 'load')) return;
  switch (t.kind) {
    case 'pick':
      if (o === t.target) success(s, true);
      else return retry(s);
      break;
    case 'count':
      s.used.add(id);
      success(s, s.used.size === t.goal);
      return String(s.used.size);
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
          success(s, s.used.size === 2 * t.goal);
        } else return retry(s, retryLines.memory);
      }
      break;
    }
    default:
      s.selected = id;
      s.message = '现在点一下要放的位置。';
  }
}
// A command changes only this session. Optional feedback is spoken by the host.
export function respond(s, name, value, objectId) {
  if (name === 'trace-mode' && s.phase === 'trace') {
    s.freeTrace = !s.freeTrace;
    return;
  }
  if (name === 'trace' && ['teach', 'trace'].includes(s.phase)) {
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
  if (s.phase === 'fight') {
    if (name === 'review') {
      s.highestHint = Math.max(1, s.highestHint);
      s.phase = 'teach';
    } else if (name === 'support') s.shieldReady = true;
    else if (name === 'answer' && familyReady(s)) strike(s, value);
    return;
  }
  if (s.phase !== 'act') return;
  if (name !== 'listen') s.message = '';
  if (s.task.kind === 'practice' && ['object', 'drop', 'check', 'remove', 'tone'].includes(name)) {
    if (!familyReady(s)) return;
    const feedback = practiceAction(s, name, value, objectId);
    if (feedback === 'retry') return retry(s);
    if (feedback === 'advance') success(s, false);
    if (feedback === 'complete') {
      if (s.stageIndex + 1 === s.task.stages.length) return success(s, true);
      s.stageIndex++;
      s.step = 0;
      s.used.clear();
      s.counts = {};
      s.selected = null;
      success(s, false);
    }
    return;
  }
  switch (name) {
    case 'listen':
      s.highestHint = Math.max(1, s.highestHint);
      break;
    case 'hint':
      s.hint = Math.min(3, s.hint + 1);
      s.highestHint = Math.max(s.highestHint, s.hint);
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
      else return retry(s, retryLines.check);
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
    case 'assist':
      if (s.hint === 3) {
        s.assisted = true;
        s.phase = 'model';
      }
      break;
  }
}
