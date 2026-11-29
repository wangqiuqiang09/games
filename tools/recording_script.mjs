// Export the finite recording script from the same prepared release the child plays.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { startSession, retryLines } from '../game/src/session.js';
import { battleRounds } from '../game/src/battle.js';
import { selectTheme, levelIntro, clearLine } from '../game/src/themes.js';
import { blockLine, gameRecordingName, hintLine, lessonSpeech, openingLine, practiceLine, roundLine, teachingLine } from '../game/src/narration.js';
import { castFor, pageLabels, responseFor, tryActivity } from '../game/src/books.js';

const output = process.argv[2];
if (!output) throw Error('用法：node tools/recording_script.mjs <输出.json>');
const asset = name => readFile(new URL(`../game/assets/${name}.json`, import.meta.url), 'utf8').then(JSON.parse);
const [data, art] = await Promise.all([asset('levels'), asset('art-index')]);
const catalogs = Object.keys(data.theme_packs).map(key => selectTheme({ data, art }, key));
const languages = ['zh-CN', 'en-US'];
const game = new Map(), books = new Map(), templates = new Map();
const themes = catalogs.map(c => c.style.label);
const bookName = (lang, words) => `${lang}-${createHash('sha256').update(words).digest('hex').slice(0, 16)}.mp3`;
const titles = {};
const stock = new Map();
for (const catalog of catalogs) {
  for (const [lang, lines] of Object.entries(catalog.theme.voice_clips || {})) {
    for (const [text, file] of Object.entries(lines)) {
      const key = gameRecordingName(lang, text);
      if (!stock.has(key)) stock.set(key, []);
      stock.get(key).push([catalog.style.label, file.split('/').pop()]);
    }
  }
}

function add(bank, file, lang, text, mood, role, context) {
  if (!bank.has(file)) bank.set(file, { file, lang, text, mood, first: context, roles: new Set(), themes: new Set(), uses: new Map() });
  const entry = bank.get(file);
  if (text !== entry.text || lang !== entry.lang) throw Error(`录音文件名冲突 ${file}`);
  entry.roles.add(role);
  const themeList = context.theme ? [context.theme] : themes;
  for (const theme of themeList) entry.themes.add(theme);
  const key = JSON.stringify([context.id, context.area, context.slot, context.screen || '']);
  if (!entry.uses.has(key)) entry.uses.set(key, { ...context, themes: new Set() });
  for (const theme of themeList) entry.uses.get(key).themes.add(theme);
}

for (const c of catalogs) for (const track of Object.values(c.subjects)) for (const l of track.levels) {
  const s = startSession(l, c.battle), t = s.task;
  const id = l.level_id, area = track.subjectName, theme = c.style.label;
  const emit = (slot, cue, mood, screen) => {
    const { text, lang = 'zh-CN' } = typeof cue === 'string' ? { text: cue } : cue;
    const words = lessonSpeech(text, lang);
    if (!words || /□|空格|\{\{/.test(words) || words === '看看题目留下的位置，选哪一项就能补完整呢？') throw Error(`${id} 缺少口头问法：${text}`);
    add(game, gameRecordingName(lang, words), lang, words, mood, area, { area, theme, id, slot, screen: screen ?? text });
  };
  emit('开场', openingLine(c, l), 'welcome', levelIntro(c, l));
  emit('教学页听一听、战中复习', teachingLine(c, s), l.subject === 'english' && t.target ? 'model' : 'guide', levelIntro(c, l));
  if (t.kind === 'practice') {
    for (const [i, stage] of t.stages.entries()) {
      s.stageIndex = i;
      for (let step = 0; step < (stage.order?.length || 1); step++) {
        s.step = step;
        const label = stage.review_of ? `复习 ${stage.review_of}` : '练习';
        emit(`${label} · 环节${i+1} 第${step+1}步`, practiceLine(c, s), stage.voice?.[step] ? 'model' : 'guide', c.text(stage.cues?.[step] ?? stage.prompt));
      }
    }
  } else emit('动手练习、练习重听', practiceLine(c, s), l.subject === 'english' && t.target ? 'model' : 'guide', c.text(l.task_prompt));
  for (let i = 0; i < 3; i++) { s.hint = i; emit(`伙伴提示 ${i+1}`, hintLine(c, s), i === 2 ? 'encourage' : 'guide'); }
  const retry = { shape: 'shape', memory: 'memory', load: 'check', shield: 'check' }[t.kind];
  if (retry || t.kind !== 'count') emit('练习答错后', c.text(retryLines[retry || 'general']), 'gentle');
  if (t.kind === 'count') for (let n = 1; n <= t.goal; n++) emit('逐个点数', String(n), 'count');
  for (const [i, r] of battleRounds(l, t, 'A').entries()) {
    emit(`战斗第${i+1}击、听题重播`, roundLine(c, r), r.lang === 'en-US' ? 'model' : 'ask', c.text(r.prompt));
    emit(`第${i+1}击答错后`, blockLine(r.answer), 'gentle');
    if (r.fallback_voice) emit(`第${i+1}击备用录音`, r.fallback_voice, 'ask', c.text(r.prompt));
  }
  emit('必杀准备', c.text(c.battle.ready_voice), 'anticipation', c.text(c.battle.ready));
  emit('通关结算', clearLine(c, l), 'celebrate');
}

const narrator = data.book_narrator;
const roleLabels = { hero: '主角', buddy: '伙伴' };
const casts = catalogs.map(c => ({ theme: c.style.label, actors: Object.values(castFor(c, {}).actors) }));
const namedRoles = tmpl => Object.keys(roleLabels).filter(role => tmpl.includes(`{{${role}}}`));
const fillNames = (tmpl, names) => tmpl.replace(/\{\{(hero|buddy)\}\}/g, (_, role) => names[role]);
function storyPart(tmpl, lang, mood, context) {
  const roles = namedRoles(tmpl), neutral = narrator.roles[lang];
  if (!roles.length) { add(books, bookName(lang, tmpl), lang, tmpl, mood, '旁白', context); return; }
  const generic = fillNames(tmpl, neutral);
  add(templates, `${lang}/${tmpl}`, lang, tmpl, mood, roles.map(r => roleLabels[r]).join('、'), context);
  const emit = (names, theme) => {
    const words = fillNames(tmpl, names);
    add(books, bookName(lang, words), lang, words, mood, roles.map(r => `${roleLabels[r]}·${names[r]}`).join('，'), { ...context, theme });
  };
  for (const { theme, actors } of casts) {
    const names = actors.map(a => a.names[lang]);
    const heroes = roles.includes('hero') ? [...names, neutral.hero] : [neutral.hero];
    const buddies = roles.includes('buddy') ? [...names, neutral.buddy] : [neutral.buddy];
    for (const hero of heroes) for (const buddy of buddies) if (hero !== buddy) emit({ hero, buddy }, theme);
  }
  const template = templates.get(`${lang}/${tmpl}`);
  template.neutral = generic;
  template.offline = bookName(lang, generic);
}

function activityKeys(page) {
  if (['word','number','habit'].includes(page.kind)) return [tryActivity(page, {}, (page.answer + 1) % page.options.length), tryActivity(page, {}, page.answer)];
  if (page.kind === 'steps') return ['step1','step2','step3','stepHint1','stepHint2'];
  if (page.kind === 'rotate') return ['turnMore','turnLast','turnWin'];
  if (['charge','home'].includes(page.kind)) return ['light1','light2','light3','light4',page.kind === 'home' ? 'homeWin' : 'rainbowWin'];
  return [];
}
function feedbackMood(key, tone) {
  if (key === 'light4' || key === 'turnLast') return 'anticipation';
  return { earned: 'celebrate', hint: 'gentle', progress: 'encourage' }[tone];
}
for (const lang of languages) {
  for (const role of Object.keys(roleLabels)) storyPart(narrator.greeting[lang].replace('{{hero}}', `{{${role}}}`), lang, 'welcome', { area: '角色问候', id: '全部绘本', slot: `点${roleLabels[role]}打招呼` });
  for (const book of data.books) {
    const id = book.id, area = book.collection === 'life' ? '生活本领' : '冒险故事';
    titles[id] = book.title['zh-CN'];
    for (const [i, page] of book.pages.entries()) {
      const slot = `第${i+1}页 ${pageLabels[page.kind]}`;
      for (const [j, line] of page.narration[lang].entries()) storyPart(line, lang, page.delivery, { area, id, slot: `${slot} · 第${j+1}段` });
      if (page.kind === 'home') storyPart(page.text[lang], lang, page.delivery, { area, id, slot: `${slot} · 点亮后重听家庭活动` });
      for (const key of activityKeys(page)) {
        const cue = responseFor(key, page, lang, narrator);
        add(books, bookName(lang, cue.text), lang, cue.text, feedbackMood(key, cue.tone), '互动旁白', { area, id, slot: `${slot} · ${cue.title}` });
      }
    }
  }
  for (const [key, cue] of Object.entries(narrator.feedback)) {
    const raw = cue[lang].join(lang === 'zh-CN' ? '' : ' ');
    if (!raw.includes('{') && !books.has(bookName(lang, raw))) add(books, bookName(lang, raw), lang, raw, feedbackMood(key, cue.tone), '互动旁白', { area: '素材包预留', id: '互动素材', slot: key });
  }
  for (const text of Object.keys(narrator.voices[lang])) if (!books.has(bookName(lang, text))) throw Error(`绘本台词未定位 ${lang}: ${text}`);
}
for (const [file, pack] of stock) if (!game.has(file)) throw Error(`游戏台词未定位 ${pack}`);

function compactIds(ids) {
  const sorted = [...ids].sort(), ranges = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i], first = start.match(/^(.+-)(\d{3})$/);
    if (!first) { ranges.push(start); continue; }
    let n = +first[2];
    while (sorted[i+1] === `${first[1]}${String(n+1).padStart(3,'0')}`) { i++; n++; }
    ranges.push(sorted[i] === start ? start : `${start} 至 ${sorted[i]}`);
  }
  return ranges.join('、');
}
const locations = [];
function records(bank, isBook) {
  return [...bank.values()].map(row => {
    const groups = new Map();
    for (const use of row.uses.values()) {
      const themes = [...use.themes].sort().join('、');
      const parts = [use.area, themes, use.slot, use.screen || ''];
      const key = JSON.stringify(parts);
      if (!groups.has(key)) groups.set(key, { parts, ids: new Set() });
      groups.get(key).ids.add(use.id);
    }
    for (const {parts, ids} of groups.values()) locations.push([row.file, row.lang, compactIds(ids), parts[2], parts[0], parts[1], parts[3]]);
    const source = row.first.id, existing = stock.get(row.file) || [];
    const status = isBook ? (narrator.voices[row.lang][row.text] ? '已有录音' : '设备朗读') : data.game_recordings?.[row.file] ? '已导入录音' : existing.length ? (existing.length === row.themes.size && existing.every(([label]) => row.themes.has(label)) ? '已有录音' : `${existing.map(([label])=>label).join('、')}有录音`) : '设备朗读';
    return { file:row.file, lang:row.lang, text:row.text, mood:row.mood, role:[...row.roles].join(' / '), theme:[...row.themes].join('、'), source, title:titles[source] || '', slot:row.first.slot, area:row.first.area, screen:row.first.screen || '', status, existing:existing.map(([,name])=>name).join('、') };
  });
}
const gameRows = records(game, false), bookRows = records(books,true);
const templateRows = [...templates.values()].map(r => ({ lang:r.lang, text:r.text, role:[...r.roles].join('、'), neutral:r.neutral, offline:r.offline, ids:compactIds(new Set([...r.uses.values()].map(u=>u.id))) }));
const counts = { levels: Object.values(data.subjects).reduce((n,t)=>n+t.levels.length,0), books:data.books.length, pages:data.books.reduce((n,b)=>n+b.pages.length,0) };
await writeFile(output, JSON.stringify({ game:gameRows, books:bookRows, templates:templateRows, locations, counts }));
console.log({ ...counts, gameLines:game.size, bookLines:books.size, templates:templateRows.length, locations:locations.length });
