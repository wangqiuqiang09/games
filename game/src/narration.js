import { levelIntro } from './themes.js';
import { spokenTarget } from './tasks.js';

export function roundLine(catalog, round) {
  return { text: round.voice ?? catalog.text(round.prompt), lang: round.lang, fallback: round.fallback_voice };
}

export function practiceLine(catalog, session) {
  const { level, task, stageIndex, step } = session;
  if (task.kind === 'practice') {
    const stage = task.stages[stageIndex];
    if (stage.voice?.[step]) return { text: stage.voice[step], lang: stage.lang };
    return { text: catalog.text(stage.cues?.[step] ?? stage.prompt) };
  }
  if (level.subject === 'english' && task.target) return { text: spokenTarget(task), lang: 'en-US' };
  return { text: catalog.text(level.task_prompt) };
}

export function openingLine(catalog, level) {
  return levelIntro(catalog, level, lessonSpeech);
}

export function teachingLine(catalog, { level, task }) {
  const intro = openingLine(catalog, level);
  if (!task.target) return { text: intro };
  const term = spokenTarget(task);
  return level.subject === 'english' ? { text: term, lang: 'en-US' } : { text: `${intro} ${term}` };
}

export function hintLine(catalog, session) {
  if (session.hint === 0) return catalog.text(session.level.task_prompt);
  if (session.hint === 1) return `一起找一找：${spokenTarget(session.task)}`;
  return '可以和伙伴一起完成，也可以自己再试试。';
}

export function blockLine(answer) {
  return `光盾挡住了，试试发光的「${answer}」。`;
}

function missingPart(phrase, unit) {
  const [before, after] = phrase.split('□').map(part => part.trim());
  if (!before) return `看一看，哪个${unit}可以放在“${after}”的前面呢？`;
  if (!after) return `想一想，“${before}”的后面该接哪个${unit}呢？`;
  return `读一读，“${before}”和“${after}”中间少了哪个${unit}呢？`;
}

const colors = { '🔴': '红色', '🔵': '蓝色', '🟢': '绿色', '🟡': '黄色' };
const colorNames = balls => Array.from(balls).map(ball => colors[ball]).filter(Boolean).join('、');

function fillInQuestion(text) {
  // Repeated curriculum formats also appear in review stages, hints and introductions.
  const phrase = text.match(/(?:补全图牌[^「]*「|补全词语：|补上动作或状态：|补全生活图卡：|句首该放哪个词？「|补全中间的词：「)([^」。，？]*□[^」。，？]*)/u);
  if (phrase) return missingPart(phrase[1], /句首|中间的词/.test(text) ? '词' : '字');
  const ball = text.match(/球在盒子(上面|里面|下面)。The ball is □ the box\./);
  if (ball) return `球在盒子${ball[1]}。用英语说，哪个词能告诉我们球的位置呢？`;
  const mirror = text.match(/([🔴🔵🟢🟡]+)｜(.+)/u);
  if (mirror) {
    const lead = `看镜子左边，从左往右是${colorNames(mirror[1])}。`;
    if (text.includes('第一个')) return lead + '镜子右边，最靠近镜面的是什么颜色？';
    if (/[🔴🔵🟢🟡]/u.test(mirror[2])) return lead + '镜子右边的队伍，中间少了什么颜色？';
    return lead + '从镜面往外，右边的颜色应该怎么排呢？';
  }
  const between = text.match(/(\d+)、□、(\d+)/);
  if (between) return `从${between[1]}数到${between[2]}，中间是几呢？`;
  const down = text.match(/倒着数：(\d+)、(\d+)、□/);
  if (down) return `一起倒着数，${down[1]}，${down[2]}，接下来是几呢？`;
  const series = text.match(/^([\p{Script=Han}]+(?: [\p{Script=Han}]+)+) □$/u);
  if (series) return `听听这个规律，${series[1].split(' ').join('，')}。接下来是什么呢？`;
  return '看看题目留下的位置，选哪一项就能补完整呢？';
}

export function lessonSpeech(text, lang = 'zh-CN') {
  if (lang !== 'zh-CN') return text;
  if (text.includes('□')) {
    const question = fillInQuestion(text);
    return text.startsWith('伙伴交接任务：') ? `和伙伴一起试试。${question}` : question;
  }
  // Graphic-only arithmetic and color choices need words even without a screen reader.
  if (!/[\p{L}\p{N}]/u.test(text)) {
    if (/[+＋]/.test(text)) return '数一数图里的两组物品，加起来有几个？';
    if (/[-－−]/.test(text)) return '看图数一数，拿走一些以后，还剩几个？';
  }
  return text.replace(/[🔴🔵🟢🟡]+/gu, colorNames)
    .replace(/\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu, '')
    .replace(/\s+([，。！？、])/g, '$1').trim() || '数一数图里的物品，有几个呢？';
}

// A text-derived filename works offline, including LAN pages without Web Crypto.
export function gameRecordingName(lang, text) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return `game-${lang}-${hash.toString(16).padStart(16, '0')}.mp3`;
}

export function gameClip(catalog, lang, text) {
  return (catalog.recordings && catalog.recordings[gameRecordingName(lang, text)]) ?? catalog.theme.voice_clips?.[lang]?.[text];
}
