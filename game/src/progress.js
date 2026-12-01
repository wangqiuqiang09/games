const masteryRank = ['seen_demo', 'prompted', 'independent', 'transfer'];

export function newProgress() {
  return { version: 1, sound: true, track: 'chinese', records: {} };
}

export function dailyEnergy(progress, now = new Date()) {
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
  const today = progress.daily?.date === date ? progress.daily : {};
  const count = Number.isSafeInteger(today.count) && today.count >= 0 ? today.count : 0;
  const extra = Number.isSafeInteger(today.extra) && today.extra >= 0 ? today.extra : 0;
  const cap = progress.dailyCap === 0 || progress.dailyCap === 5 ? progress.dailyCap : 3;
  const limit = cap ? cap + extra : 0;
  return { date, count, extra, cap, limit, full: limit > 0 && count >= limit };
}

export function markDailyCompletion(progress) {
  const { date, count, extra } = dailyEnergy(progress);
  progress.daily = { date, count: count + 1, extra };
}

export function allowOneMore(progress) {
  const { date, count, cap } = dailyEnergy(progress);
  if (cap) progress.daily = { date, count, extra: Math.max(0, count + 1 - cap) };
}

export function levelStars(record) {
  if (!record?.cleared) return 0;
  const mastery = record.best ?? record.lastMastery;
  if (mastery === 'independent' || mastery === 'transfer') return 3;
  if (mastery === 'prompted') return 2;
  if (mastery === 'seen_demo') return 1;
  return record.lastTier === 'S' ? 3 : record.lastTier === 'A' ? 2 : 1;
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
