import { face, shuffled } from './session.js';

// Each entry follows the demo's picture, recognition and transfer rounds.
// Keys absent from a round use the target of the level's hands-on activity.
const lessons = {
  'T-001': [
    '点出像山峰的字。',
    '找出刚学过的「山」。',
    '高高的山峰，叫作「高 □」。缺哪个字？',
  ],
  'T-002': [
    '哪个字像跳动的火苗？',
    '找出刚学过的「火」。',
    '露营要生一堆「篝 □」。缺哪个字？',
  ],
  'T-003': [
    '哪个字表示展翅飞翔？',
    '找出刚学过的「飞」。',
    '小鸟扇扇翅膀，「□」上天空。',
  ],
  'T-004': [
    '哪颗晶石写着「光」？',
    '找出刚学过的「光」。',
    '手电筒照出一束什么？',
  ],
  'T-005': [
    '大象和蚂蚁，哪个字形容大象？',
    '蚂蚁小小的，选哪个字？',
    '登山队要爬「高 □」。缺哪个字？',
  ],
  'Z-001': [
    '数数星星，选出它的数量。',
    '找出数字「三」。',
    '每个苹果配一个盘子，需要几个盘子？',
  ],
  'Z-002': [
    '数数晶石，一共有几块？',
    '找出数字「四」。',
    '每人领一瓶水，四个小朋友要几瓶？',
  ],
  'Z-003': [
    '哪组苹果更多？点它的数量。',
    '五个和三个，哪个数更大？',
    '两篮橘子，一篮两个，一篮四个。多的那篮有几个？',
  ],
  'Z-004': [
    '哪种窗片是圆形？',
    '四条边一样长、四个直角，是什么形状？',
    '小旗有三条边、三个角。该用哪块布？',
  ],
  'Z-005': [
    '数数圆形晶石，一共有几块？',
    '两块方形晶石，数量用哪个数字？',
    '三块圆石和两块方石，一共几块？',
  ],
  'TR-001': [
    '挥挥手，选出「你好」的英文。',
    '找出打招呼的 Hello。',
    '第一次见到新朋友，你会说什么？',
  ],
  'TR-002': [
    '树梢的小鸟是哪张卡？',
    '找出小鸟的英文。',
    '窝里孵出一只小鸟，给它挂哪张英文名牌？',
  ],
  'TR-003': [
    '选出蓝色的英文卡。',
    '找出蓝色的英文。',
    '想把海水涂成蓝色，拿哪支蜡笔？',
  ],
  'TR-004': [
    '哪张卡是太阳？',
    '找出太阳的英文。',
    '晴天的天气牌上画着太阳，该配哪个词？',
  ],
  'TR-005': [
    '苹果是哪张卡？',
    '小鸟的英文怎么拼？',
    '太阳出来了！给天气牌选个英文词。',
  ],
  'G-001': [
    '张大嘴巴，选出它的韵母。',
    '找出单韵母 a。',
    '医生请你张大嘴巴，你会发哪个音？',
  ],
  'G-002': [
    '公鸡喔喔叫，选出它的韵母。',
    '找出单韵母 o。',
    '清晨学公鸡叫，嘴唇拢圆，发哪个音？',
  ],
  'G-003': [
    '白鹅游呀游，选出它的韵母。',
    '找出单韵母 e。',
    '看见池塘里的白鹅，「鹅」的韵母是什么？',
  ],
  'G-004': [
    '韵母小队排队，先点张大嘴的那个。',
    'a、o、e 排队，第二个是谁？',
    '前两盏灯是 a 和 o，最后一盏填什么？',
  ],
  'G-005': [
    '张大嘴巴，和哪颗水晶配对？',
    '圆圆嘴巴喔喔叫，选哪个韵母？',
    '给湖里的白鹅找朋友，该配哪个韵母？',
  ],
};

const roundWords = {
  'T-005': ['大', '小', '山'],
  'TR-005': ['Apple', 'Bird', 'Sun'],
  'G-004': ['a', 'o', 'e'],
  'G-005': ['a', 'o', 'e'],
  'Z-004': ['圆形', '方形', '三角形'],
};
const dice = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const shapeWords = { circle: '圆形', square: '方形', triangle: '三角形' };

export function battleRounds(level, task, tier) {
  const id = level.level_id;
  let words = roundWords[id];
  let options = level.scene_objects.filter((o) => o.label).map(face);
  let pictures = [];
  if (level.subject === 'math' && task.kind !== 'shape') {
    let answers;
    switch (task.kind) {
      case 'count':
      case 'load':
        answers = Array(3).fill(task.goal);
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
        answers = [task.target.items, task.target.items, 4];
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
      word: shapeWords[o.shape],
    }));
  } else if (!words) {
    words = Array(3).fill(face(task.target).word);
  }
  return lessons[id].map((prompt, i) => {
    const answer = options.find((o) => o.word === words[i]);
    const pool =
      id === 'Z-003'
        ? options.filter((o) => o.word === (i === 2 ? '2' : '3'))
        : options.filter((o) => o !== answer);
    const others = shuffled(pool).slice(0, { S: 3, A: 2, B: 1 }[tier]);
    return {
      prompt,
      picture: pictures[i] || '',
      answer: answer.word,
      options: shuffled([answer, ...others]),
    };
  });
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

// These forms belong to the moves used by the currently open levels.
export function battleForm(session) {
  const charge = session.battle?.charge || 0;
  if (
    session.level.subject === 'chinese' &&
    session.level.skill_slot === 'ult_slot_02' &&
    charge === 3
  )
    return '强力型';
  if (session.level.subject === 'english') {
    if (charge === 1) return '强力型';
    if (charge === 2) return '空中型';
  }
  return '';
}
