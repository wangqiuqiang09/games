// A released level has an authored and validated battle lesson.
export function playable(level) {
  return Boolean(level.battle_lesson);
}

export function nextPlayable(levels, level) {
  const next = levels[levels.indexOf(level) + 1];
  return next && playable(next) ? next : null;
}

export function levelNumber(level) {
  return Number(level.level_id.split('-')[1]);
}

// Preserve access to chapters reached in older saves, including non-sequential play.
export function unlockedChapter(levels, records) {
  let unlocked = 1;
  for (const [index, level] of levels.entries()) {
    if (!records[level.level_id]?.cleared) continue;
    const next = levels[index + 1];
    unlocked = Math.max(unlocked, next?.chapter ?? level.chapter);
  }
  return unlocked;
}

export function levelOpen(levels, level, records) {
  if (!playable(level)) return false;
  if (records[level.level_id]?.cleared) return true;
  const previous = levels[levels.indexOf(level) - 1];
  return !previous || records[previous.level_id]?.cleared ||
    (previous.chapter !== level.chapter && level.chapter <= unlockedChapter(levels, records));
}

export function levelStatus(levels, level, records) {
  if (records[level.level_id]?.cleared) return '已点亮';
  if (!playable(level)) return '待开放';
  return levelOpen(levels, level, records) ? '待点亮' : '未解锁';
}
