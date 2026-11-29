const masteryRank = ['seen_demo', 'prompted', 'independent', 'transfer'];

export function newProgress() {
  return { version: 1, sound: true, track: 'chinese', records: {} };
}

export function restoreProgress(data) {
  const defaults = newProgress();
  if (
    data?.version !== defaults.version ||
    !data.records ||
    typeof data.records !== 'object' ||
    Array.isArray(data.records)
  )
    return defaults;
  // Keep legacy fields and valid sibling records if one entry was damaged.
  const records = Object.fromEntries(
    Object.entries(data.records).filter(
      ([, r]) => r && typeof r === 'object' && !Array.isArray(r),
    ),
  );
  return { ...defaults, ...data, records };
}

export function enterLevel(records, levels, level) {
  records[level.level_id] ||= { cleared: false };
  for (let i = levels.indexOf(level) - 1; i >= 0; i--) {
    const tier = records[levels[i].level_id]?.lastTier;
    if (['S', 'A', 'B'].includes(tier)) return tier;
  }
  return 'A';
}

export function recordResult(records, session) {
  const r = records[session.level.level_id];
  const outcome = session.result;
  r.cleared = true;
  if (outcome.tier) r.lastTier = outcome.tier;
  if (session.scene) {
    r.lastObservation = { context: session.scene.context || session.scene.landmark, replays: session.replays,
      removals: session.removals, hints: session.highestHint, demo: session.assisted, visualCue: !!session.visualCue };
    if (outcome.mastery === 'transfer') r.transferContext = r.lastObservation.context;
  }
  r.lastMastery = outcome.mastery;
  if (outcome.tier) r.lastBlocks = session.battle?.blocks ?? session.errors;
  if (masteryRank.indexOf(outcome.mastery) > masteryRank.indexOf(r.best))
    r.best = outcome.mastery;
}

export const learned = (records) =>
  Object.values(records).filter((r) =>
    ['independent', 'transfer'].includes(r.best),
  ).length;
