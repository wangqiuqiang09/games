const masteryRank = ['seen_demo', 'prompted', 'independent', 'transfer'];
const dailyGoal = 5;

export const eyeBreakOptions = [10, 15, 20, 0];

export function eyeBreakMinutes(progress) {
  return eyeBreakOptions.includes(progress.eyeBreakMinutes) ? progress.eyeBreakMinutes : 15;
}

export function newProgress() {
  return { version: 1, sound: true, track: 'chinese', records: {} };
}

export function dailyEnergy(progress, now = new Date()) {
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
  const today = progress.daily?.date === date ? progress.daily : {};
  const count = Number.isSafeInteger(today.count) && today.count >= 0 ? today.count : 0;
  return { date, count, goal: dailyGoal, achieved: count >= dailyGoal };
}

export function markDailyCompletion(progress) {
  const { date, count } = dailyEnergy(progress);
  progress.daily = { date, count: count + 1 };
  return count + 1 === dailyGoal;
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
