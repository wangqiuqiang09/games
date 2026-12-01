import { levelNumber } from './course.js';

// Selecting a pack builds a new presentation. All packs share the same levels.
export function selectTheme(source, requested) {
  const { data, art } = source;
  const id = Object.hasOwn(data.theme_packs, requested)
    ? requested
    : data.default_theme;
  const theme = data.theme_packs[id];
  const style = theme.presentation;
  const subjects = {};
  const image = (group, key, fallback) => art[group][key] ?? (key?.startsWith('./') ? key : fallback);
  const subjectNames = {
    chinese: '汉字',
    math: '数学',
    english: '英语',
    pinyin: '拼音',
  };
  for (const subject of Object.values(data.subjects)) {
    const key = subject.subject_id;
    const appearance = style.tracks[key];
    const actor = appearance.actor;
    if (!Object.hasOwn(data.effects, actor.effect))
      throw new Error(`${id}/${key} 未知招式 ${actor.effect}`);
    const enemy = appearance.enemy ?? style.enemy;
    const map = appearance.map ?? style.map;
    const hero = theme.heroes[subject.default_hero_slot];
    subjects[key] = {
      ...hero,
      shortName: actor.short_name ?? hero.name,
      subjectName: subjectNames[key],
      levels: subject.levels,
      arcBattles: appearance.arc_battles ?? {},
      scene: appearance.scene,
      actor: {
        ...actor,
        effect: data.effects[actor.effect],
        image: image('heroes', actor.idle, actor.image),
      },
      enemy: { ...enemy, image: image('items', enemy.item, enemy.image) },
      map: { ...map, image: art.scenes[map.image] ?? map.image },
    };
  }
  const rewards = style.rewards.map((r, i) => ({
    ...r,
    image: image('items', r.item, r.image),
    need: data.reward_thresholds[i],
  }));
  const words = style.vocabulary ?? {};
  const keys = Object.keys(words).sort((a, b) => b.length - a.length);
  const pattern = keys.length
    ? new RegExp(keys.map(escapePattern).join('|'), 'gu')
    : null;
  return {
    id,
    theme,
    subjects,
    style: {
      ...style,
      boss: { ...style.boss, image: image('items', style.boss.item, style.boss.image) },
      cargo: {
        item: words['能量石'] ?? '能量石',
        check: `检查${style.cargo.container}`,
        prompt: `点物品装入或取出，装好后检查${style.cargo.container}。`,
        ...style.cargo,
        vehicleImage: style.cargo.vehicle_item ? art.items[style.cargo.vehicle_item] : null,
      },
    },
    brand: { ...data.brand, ...style.brand },
    battle: data.battle,
    recordings: data.game_recordings,
    courseNarration: data.course_narration,
    miniGames: data.minigames ?? {},
    defaultClips: data.theme_packs[data.default_theme].voice_clips,
    strokes: data.strokes,
    rewards,
    books: data.books ?? [],
    bookScenes: data.book_scenes ?? {},
    bookNarrator: data.book_narrator,
    scenes: art.scenes,
    text: (value) =>
      pattern ? value.replace(pattern, (word) => words[word]) : value,
    choices: Object.entries(data.theme_packs).map(([id, pack]) => ({
      id,
      label: pack.presentation.label,
    })),
  };
}

function escapePattern(key) {
  return key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function levelTitle(catalog, level) {
  return catalog.style.level_names?.[level.level_id] ?? catalog.text(level.title);
}

export function levelGoal(catalog, level) {
  return catalog.text(level.mini_game?.stages[0].prompt ?? level.scene_activity?.solo_prompt ??
    level.scene_activity?.prompt ?? level.task_prompt);
}

export function levelIntro(catalog, level, formatLine) {
  const battle = catalog.subjects[level.subject].arcBattles[levelNumber(level)];
  const intro = (
    level.scene_activity?.solo_prompt ?? catalog.theme.level_dialogue_overrides?.[level.level_id]?.intro ??
    catalog.text(level.task_prompt)
  );
  const line = formatLine ? formatLine(intro) : intro;
  return battle ? `${battle.title}。${battle.boss}发起挑战！${line}` : line;
}

export function clearLine(catalog, level) {
  return (
    catalog.theme.level_dialogue_overrides?.[level.level_id]?.clear ??
    `${catalog.theme.skill_slots[level.skill_slot][level.subject]}！守护任务完成！`
  );
}

export function sceneForLevel(catalog, level) {
  const scene =
    catalog.subjects[level.subject].scene ??
    level.scene_slot;
  return catalog.scenes[scene] ?? scene;
}

export function activityBackdrop(catalog, level, alternate = false) {
  const mini = level.mini_game;
  if (mini?.backdrop) return mini.backdrop;
  const miniScene = mini && catalog.miniGames[mini.game].themes[catalog.id]?.scene;
  if (miniScene && catalog.scenes[miniScene]) return catalog.scenes[miniScene];
  const scene = level.scene_activity;
  const override = alternate ? scene?.transfer?.backdrop : !catalog.subjects[level.subject].scene && scene?.backdrop;
  return catalog.scenes[override] || sceneForLevel(catalog, level);
}

export function poseImage(actor, pose) {
  return actor.combat ? `${actor.combat}-${pose}.webp` : actor.image;
}

export function battleForm(actor, session) {
  return actor.forms?.find(
    (form) => form.charge === (session.battle?.charge ?? 0) &&
      (!form.slot || form.slot === session.level.skill_slot),
  );
}
