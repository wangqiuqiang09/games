// A released level has an authored and validated three-round lesson.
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
