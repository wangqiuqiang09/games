export const collections = { adventures: '冒险故事', life: '生活本领' };
export const categories = {
  hero: '英雄机甲', nature: '恐龙自然', growth: '侦探成长',
  hygiene: '自理卫生', health: '饮食作息', safety: '出行安全', social: '情绪社交', chores: '家庭生活',
};
export const pageLabels = {
  cover: '故事封面', habit: '选一选', steps: '分三步', home: '回家试一试',
  word: '找汉字', number: '算一算', rotate: '转一转', charge: '点亮水晶', badge: '亲子聊一聊',
};
export const roles = ['hero', 'buddy'];
export const roleLabels = { hero: '主角', buddy: '伙伴' };

export function castFor(catalog, progress) {
  const actors = Object.fromEntries(Object.entries(catalog.subjects).map(([key, track]) => {
    const { actor, shortName } = track;
    return [key, { key, names: { 'zh-CN': shortName, 'en-US': actor.reading_english || shortName },
      image: actor.reading_image || actor.image, symbol: actor.symbol }];
  }));
  const presets = Object.keys(actors);
  const settings = progress.bookCast?.[catalog.id] || {};
  for (const role of roles) {
    const guest = settings.guests?.[role];
    if (!guest?.names?.['zh-CN'] || !guest.names['en-US']) continue;
    const base = actors[guest.base] || actors[presets[0]];
    const image = typeof guest.image === 'string' && /^data:image\/(?:webp|png|jpeg);base64,/.test(guest.image)
      ? guest.image : base.image;
    const key = `guest-${role}`;
    actors[key] = { key, names: guest.names, image, symbol: base.symbol };
  }
  const hero = actors[settings.hero] || actors[presets[0]];
  const buddy = actors[settings.buddy] || actors[presets.find(key => key !== hero.key)] || hero;
  return { actors, hero, buddy };
}

function withNames(line, names) {
  return line.replace(/\{\{(hero|buddy)\}\}/g, (_, role) => names[role]);
}
export function storyText(pair, lang, cast) {
  return withNames(pair[lang], { hero: cast.hero.names[lang], buddy: cast.buddy.names[lang] });
}
// System voices read custom names and also receive the scene's delivery when supported.
const deviceDelivery = {
  story: [0.96, 1], welcome: [1, 1.07], wonder: [0.98, 1.12], ask: [0.93, 1.08],
  guide: [0.93, 1], gentle: [0.9, 0.98], reflect: [0.9, 1], anticipation: [0.93, 1.04],
  encourage: [0.98, 1.06], celebrate: [1.01, 1.13],
};
function deliveryFor(text, mood) {
  if (/[？?][”’」"]*$/.test(text) && mood !== 'gentle' && mood !== 'reflect') mood = 'ask';
  if (/[！!][”’」"]*$/.test(text) && mood === 'story') mood = 'wonder';
  const [rate, pitch] = deviceDelivery[mood] || deviceDelivery.story;
  return { rate, pitch };
}
export function storyAudio(lines, lang, cast, narrator, mood = 'story') {
  const voices = narrator.voices[lang];
  const names = { hero: cast.hero.names[lang], buddy: cast.buddy.names[lang] };
  return lines.map(line => {
    const text = withNames(line, names);
    const neutral = narrator.roles[lang];
    const fallback = voices[withNames(line, { ...names, hero: neutral.hero })]
      || voices[withNames(line, { ...names, buddy: neutral.buddy })] || voices[withNames(line, neutral)];
    return { text, clip: voices[text], fallback: voices[text] ? undefined : fallback, ...deliveryFor(text, mood) };
  });
}

export function rotation(page, activity) {
  if (activity.rotate) return page.angle;
  return [0, 90, 180, 270].includes(activity.angle) ? activity.angle : page.angle === 0 ? 90 : 0;
}
export function bookStars(book, activity) {
  const earned = Number(activity.charge === 5);
  return book.collection === 'life'
    ? [earned + Number(!!activity.habit) + Number(activity.steps === 3), 3]
    : [earned + Number(!!activity.word) + Number(!!activity.number) + Number(!!activity.rotate), 4];
}

const choiceKinds = ['habit', 'word', 'number'];
export const isCrystalPage = page => page.kind === 'charge' || page.kind === 'home';

export function activityCue(page, activity) {
  const kind = page.kind;
  if (choiceKinds.includes(kind)) return activity[kind] ? `${kind}Win` : null;
  if (kind === 'steps') return activity.steps ? `step${activity.steps}` : null;
  if (kind === 'rotate') {
    if (activity.rotate) return 'turnWin';
    if (activity.angle === undefined) return null;
    return (rotation(page, activity) + 90) % 360 === page.angle ? 'turnLast' : 'turnMore';
  }
  if (isCrystalPage(page) && activity.charge) {
    if (activity.charge < 5) return `light${activity.charge}`;
    return kind === 'charge' ? 'rainbowWin' : 'homeWin';
  }
  return null;
}

function numberHint(expr) {
  if (/[<>]/.test(expr)) return 'compareHint';
  if (expr.includes(',')) return 'patternHint';
  if (/[×÷*/]/.test(expr)) return 'groupHint';
  if (expr.indexOf('?') < expr.indexOf('=')) return 'missingHint';
  return /[-−]/.test(expr) ? 'subtractHint' : 'addHint';
}
export function tryActivity(page, activity, choice) {
  const { kind } = page;
  if (choiceKinds.includes(kind)) {
    if (activity[kind] || !Number.isInteger(choice) || choice < 0 || choice >= page.options.length) return null;
    if (choice !== page.answer) return kind === 'number' ? numberHint(page.expression) : `${kind}Hint`;
    activity[kind] = true;
  } else if (kind === 'steps') {
    const done = activity.steps || 0;
    if (done >= 3 || choice < done) return null;
    if (choice !== done) return `stepHint${done + 1}`;
    activity.steps = done + 1;
  } else if (kind === 'rotate') {
    if (activity.rotate) return null;
    activity.angle = (rotation(page, activity) + 90) % 360;
    activity.rotate = activity.angle === page.angle;
  } else if (isCrystalPage(page)) {
    if (activity.charge >= 5) return null;
    activity.charge = (activity.charge || 0) + 1;
  }
  return activityCue(page, activity);
}

export function responseFor(key, page, lang, narrator) {
  if (!key) return null;
  const cue = narrator.feedback[key];
  const answer = page.options?.[page.answer];
  const values = { answer: typeof answer === 'object' ? answer[lang] : answer, prompt: page.prompt?.[lang] };
  const [title, detail] = cue[lang].map(line => line.replace(/\{(answer|prompt)\}/g, (_, field) => values[field]));
  const text = [title, detail].join(lang === 'zh-CN' ? '' : ' ');
  const mood = key === 'light4' || key === 'turnLast' ? 'anticipation'
    : { earned: 'celebrate', hint: 'gentle', progress: 'encourage' }[cue.tone];
  return { key, title, detail, tone: cue.tone, text, clip: narrator.voices[lang][text], ...deliveryFor(text, mood) };
}
