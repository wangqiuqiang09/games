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

export const outcomes = {
  S: ['闪耀之光', '连续击破三层敌盾，全程零次格挡。'],
  A: ['守护成功', '光盾格挡一次，继续充能完成守护。'],
  B: ['伙伴援手', '格挡两次或更多，跟随金光提示完成守护。'],
};
