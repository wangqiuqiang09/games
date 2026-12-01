import { levelGoal, levelIntro } from './themes.js';
import { miniLines, miniStage } from './minigame.js';

export function miniVoice(s, event) {
  if (Object.hasOwn(miniLines, event ?? '')) return { text: miniLines[event] };
  if (s.mini.finished) return { text: s.mini.game.win };
  if (s.mini.preview) return { text: s.mini.game.preview.prompt };
  const stage = miniStage(s);
  return { text: stage.voice ?? stage.prompt, lang: stage.lang, intro: stage.voice ? stage.prompt : undefined };
}
import { spokenTarget, stoneLine } from './tasks.js';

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

export function homeLine(catalog, level) {
  return level.mini_game || level.scene_activity ? lessonSpeech(levelGoal(catalog, level)) : openingLine(catalog, level);
}

function spokenDialogue(line, track) {
  for (const name of [track.shortName, track.name, track.partner]) {
    if (name && line.startsWith(`${name}：`)) return line.slice(name.length+1);
  }
  return line;
}

export function sceneInstruction(catalog, s) {
  if (s.visualCue && s.scene.visual_cue) return catalog.text(s.scene.visual_cue);
  if (s.scene.kind === 'cargo' && !s.transfer) return spokenDialogue(catalog.theme.level_dialogue_overrides?.[s.level.level_id]?.intro ?? catalog.text(s.scene.prompt), catalog.subjects[s.level.subject]);
  if (s.scene.on_pick && s.selected) {
    const stone = s.task.objects.find(obj => obj.id === s.selected);
    if (stone) return catalog.text(stoneLine(s.scene, stone));
  }
  if (s.scene.discover && s.discovered) return catalog.text(s.scene.after_discover);
  if (s.stageIndex) return catalog.text(s.task.stages[s.stageIndex].prompt);
  if (s.scene.solo_prompt && s.coopMode === 'partner') return catalog.text(s.scene.solo_prompt);
  return catalog.text(s.scene.prompt);
}

export function sceneVoice(catalog, s) {
  if (s.phase === 'trace' && s.scene.trace_voice) return { text: catalog.text(s.scene.trace_voice) };
  if (s.phase === 'act' && s.scene.on_pick && s.message) return { text: catalog.text(s.message) };
  if (['greet', 'animals'].includes(s.scene.kind)) return { text: spokenTarget(s.task), lang: 'en-US' };
  if (s.scene.kind === 'slide') return s.scene.model_voice ? { text: catalog.text(s.scene.model_voice) } : practiceLine(catalog, s);
  const fallback = !s.transfer && ['signal', 'vowel', 'inscription'].includes(s.scene.kind) && !s.scene.discover
    ? openingLine(catalog, s.level) : undefined;
  return { text: sceneInstruction(catalog, s), fallback };
}

export function sceneCount(catalog, s, count) {
  const amount = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'][count] ?? String(count);
  if (s.task.kind === 'count') return `${amount}颗星亮了。`;
  const { unit, item } = s.transfer ? { unit: '节', item: '电池' } : catalog.style.cargo;
  return Number(count) === 0 ? `${item}都取出来了。` : `${amount}${unit}${item}。`;
}

export function sceneWin(catalog, s) {
  if (s.scene.kind === 'cargo' && !s.transfer) return spokenDialogue(catalog.theme.level_dialogue_overrides?.[s.level.level_id]?.clear ?? catalog.text(s.scene.win), catalog.subjects[s.level.subject]);
  return catalog.text(s.scene.win);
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
  const onset = text.match(/^哪个词的开头和 ([A-Za-z]+) 一样，都有 \/[^/]+\/ 音？$/);
  if (onset) return `听一听，${onset[1]}。哪个词和它的开头发音一样？`;
  if (/^■+[\s／■]*\s+\S/.test(text)) return text.replace(/^■+[\s／■]*\s+/, '看看图里的方块。');
  text = text.replace(/「(■+)」/g, (_, blocks) => `「${blocks.length}格」`);
  // Graphic-only arithmetic and color choices need words even without a screen reader.
  if (!/[\p{L}\p{N}]/u.test(text)) {
    if (/^■+$/.test(text.trim())) return '数一数，这一排有几块方砖？';
    if (/[+＋]/.test(text)) return '数一数图里的两组物品，加起来有几个？';
    if (/[-－−]/.test(text)) return '看图数一数，拿走一些以后，还剩几个？';
  }
  return text.replace(/[🔴🔵🟢🟡]+/gu, colorNames)
    .replace(/\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu, '')
    .replace(/\s+([，。！？、])/g, '$1').trim() || '数一数图里的物品，有几个呢？';
}

// A text-derived filename works offline, including LAN pages without Web Crypto.
export function gameRecordingName(lang, text, voice) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return `game-${voice ? voice + '-' : ''}${lang}-${hash.toString(16).padStart(16, '0')}.mp3`;
}

export function roleRecording(catalog, lang, text, voice) {
  return voice && catalog.recordings ? catalog.recordings[gameRecordingName(lang, text, voice)] : undefined;
}

export function gameClip(catalog, lang, text, voice) {
  const shared = gameRecordingName(lang, text);
  return roleRecording(catalog, lang, text, voice)
    ?? catalog.recordings?.[shared]
    ?? catalog.theme.voice_clips?.[lang]?.[text]
    ?? catalog.courseNarration?.[shared];
}
