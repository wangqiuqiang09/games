const masteryRank = ['seen_demo', 'prompted', 'independent', 'transfer'];

export function newProgress() {
  return { version: 1, sound: true, track: 'chinese', records: {} };
}

export function enterLevel(records, levels, level) {
  const previous = levels[levels.indexOf(level) - 1];
  records[level.level_id] ||= { best: 'seen_demo', cleared: false };
  return records[previous?.level_id]?.lastTier || 'A';
}

export function recordResult(records, session) {
  const r = records[session.level.level_id];
  const outcome = session.result;
  r.cleared = true;
  r.lastTier = outcome.tier;
  r.lastMastery = outcome.mastery;
  r.lastBlocks = session.battle.blocks;
  if (masteryRank.indexOf(outcome.mastery) > masteryRank.indexOf(r.best))
    r.best = outcome.mastery;
}

export const learned = (records) =>
  Object.values(records).filter((r) =>
    ['independent', 'transfer'].includes(r.best),
  ).length;
