import { readFile, writeFile } from 'node:fs/promises';

const [report, output, archive, ...chapters] = process.argv.slice(2);
if (!report || !output || !/^[A-Z]+$/.test(archive ?? '') || !chapters.length)
  throw Error('usage: node tools/course_mini_recordings.mjs <transcript.json> <output.json> <archive> <chapter>...');

const [data, script] = await Promise.all([
  readFile(new URL('../game/assets/levels.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(report, 'utf8').then(JSON.parse),
]);
const target = new Set(chapters.map(Number));
const levels = new Set(Object.values(data.subjects).flatMap(track => track.levels)
  .filter(level => target.has(level.chapter) && level.mini_game).map(level => level.level_id));
const has = file => data.course_narration?.[file] || data.game_recordings?.[file];
const selected = new Map();
const slots = /^(小游戏|下一关预告|释放守护光|接光)/u;
for (const row of script.game) {
  if (slots.test(row.slot) && row.levelIds.some(id => levels.has(id)) && !has(row.file) && !has(row.sharedFile))
    selected.set(row.sharedFile, { ...row, source: `${archive}-${row.source}` });
}
await writeFile(output, JSON.stringify({ game: [...selected.values()] }));
console.log(`${selected.size} new offline clips for ${levels.size} minigames`);
