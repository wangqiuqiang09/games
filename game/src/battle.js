import { choiceLimit, face, shapeNames, shuffled } from './tasks.js';

const dice = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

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
    options = dice.map((icon, index) => ({ icon, word: String(index + 1) }));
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

export function strike(s, word) {
  const b = s.battle;
  const round = currentRound(s);
  if (s.phase !== 'fight' || !round?.options.some((o) => o.word === word))
    return;
  if (word === round.answer) {
    b.charge++;
    b.combo++;
    b.effect = 'beam';
    if (b.charge === b.rounds.length) s.phase = 'ready';
  } else {
    b.blocks++;
    b.combo = 0;
    b.effect = 'shield';
  }
}
