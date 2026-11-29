import { choiceLimit, face, shapeNames, shuffled } from './tasks.js';
import { levelNumber } from './course.js';


export function battleRounds(level, task, tier) {
  let words = [];
  let options = level.scene_objects.filter((o) => o.label).map(face);
  let pictures = [];
  if (level.subject === 'math' && !['shape', 'practice'].includes(task.kind)) {
    let answers;
    switch (task.kind) {
      case 'count':
      case 'load':
        answers = Array(level.battle_lesson.length).fill(task.goal);
        pictures = [task.objects[0].icon.repeat(task.goal)];
        if (task.kind === 'count') pictures[2] = '🍎'.repeat(task.goal);
        break;
      case 'shield': {
        const { circle, square } = task.needs;
        answers = [circle, square, circle + square];
        pictures = ['🔵'.repeat(circle)];
        break;
      }
      case 'pick':
        answers = Array(level.battle_lesson.length).fill(task.target.items);
        pictures = [
          level.scene_objects.map((o) => o.icon.repeat(o.items)).join('　/　'),
        ];
        break;
    }
    words = answers.map(String);
    options = Array.from({ length: 6 }, (_, index) => ({ pips: index + 1, word: String(index + 1) }));
  } else if (task.kind === 'shape') {
    options = task.objects.map((o) => ({
      icon: o.icon,
      word: shapeNames[o.shape],
    }));
  } else if (task.target) {
    words = Array(level.battle_lesson.length).fill(face(task.target).word);
  }
  return level.battle_lesson.map(
    ({ prompt, answer: authored, distractors, choices, picture, voice, fallback_voice, lang }, i) => {
      const word = authored ?? words[i];
      const cards = choices ? choices.map((word) => options.find((o) => o.word === word) ?? { word }) : options;
      const answer = cards.find((o) => o.word === word);
      if (!answer)
        throw new Error(`${level.level_id} 第 ${i + 1} 击缺少选项 ${word}`);
      const pool = cards.filter(
        (o) => o !== answer && (!distractors || distractors.includes(o.word)),
      );
      const others = shuffled(pool).slice(0, choiceLimit[tier] - 1);
      return {
        prompt, voice, fallback_voice, lang,
        picture: picture ?? pictures[i] ?? '',
        answer: answer.word,
        options: shuffled([answer, ...others]),
      };
    },
  );
}

export function currentRound(s) {
  return s.battle.rounds[s.battle.charge];
}

export const chargeLines = {
  start: '光点进金圈时，点接光。也可以直接出招。',
  retry: '再试一次，等光点进金圈。',
  clue: '星星点亮了答案，找找发光的那张牌。',
};

export function beginCharge(s) {
  const centers = [0.37, 0.64, 0.46, 0.70];
  const round = s.battle?.charge ?? 0;
  s.pulse = { center: centers[(levelNumber(s.level) - 1 + round) % centers.length], misses: 0 };
  s.phase = 'charge';
  if (s.battle) s.battle.effect = 'focus';
}

export function pulseWindow(s) {
  const radius = (s.tier === 'B' ? 0.21 : 0.16) + Math.min(s.pulse.misses, 2) * 0.05;
  return { left: Math.max(0, s.pulse.center - radius), right: Math.min(1, s.pulse.center + radius),
    duration: 1850 - Math.min(s.battle?.charge ?? 0, 3) * 140 + Math.min(s.pulse.misses, 2) * 220 };
}

export function releaseCharge(s, action, position) {
  if (s.phase !== 'charge' || !['catch-light', 'cast-steady'].includes(action)) return;
  const caught = action === 'catch-light';
  if (caught) {
    if (!Number.isFinite(position) || position < 0 || position > 1) return;
    const { left, right } = pulseWindow(s);
    if (position < left || position > right) {
      s.pulse.misses++;
      return chargeLines.retry;
    }
    s.stars++;
  }
  s.pulse = null;
  if (!s.battle) {
    s.phase = 'scene-ready';
    return;
  }
  const b = s.battle;
  b.charge++;
  b.combo++;
  b.effect = 'beam';
  b.starHit = caught;
  b.hinted = false;
  s.phase = b.charge === b.rounds.length ? 'ready' : 'fight';
}

export function canUseStar(s) {
  return s.phase === 'fight' && s.stars > 0 && s.tier !== 'B' && !s.battle.hinted && s.battle.effect !== 'shield';
}

export function strike(s, word) {
  const b = s.battle;
  const round = currentRound(s);
  if (s.phase !== 'fight' || !round?.options.some((o) => o.word === word))
    return;
  if (word === round.answer) {
    beginCharge(s);
  } else {
    b.blocks++;
    b.combo = 0;
    b.effect = 'shield';
  }
}
