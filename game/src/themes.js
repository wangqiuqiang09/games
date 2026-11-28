const palettes = {
  plasma: ['#89edff', '#ba94ff'],
  blades: ['#51ffcf', '#92eaff'],
  rings: ['#ffe082', '#c38bff'],
  cross: ['#ff6683', '#70ccff'],
  rainbow: ['#9dffc3', '#ffcb73'],
};

// Selecting a pack builds a new presentation. All packs share the same levels.
export function selectTheme(source, requested) {
  const { data, art } = source;
  const id = Object.hasOwn(data.theme_packs, requested)
    ? requested
    : data.default_theme;
  const theme = data.theme_packs[id];
  const style = theme.presentation;
  const subjects = {};
  const subjectNames = {
    chinese: '语文',
    math: '数学',
    english: '英语',
    pinyin: '拼音',
  };
  for (const subject of Object.values(data.subjects)) {
    const key = subject.subject_id;
    const appearance = style.tracks[key];
    const actor = appearance.actor;
    if (!Object.hasOwn(palettes, actor.effect))
      throw new Error(`${id}/${key} 未知招式 ${actor.effect}`);
    const enemy = appearance.enemy ?? style.enemy;
    const map = appearance.map ?? style.map;
    const hero = theme.heroes[subject.default_hero_slot];
    subjects[key] = {
      ...hero,
      shortName: actor.short_name ?? hero.name,
      subjectName: subjectNames[key],
      levels: subject.levels,
      scene: appearance.scene,
      actor: {
        ...actor,
        colors: palettes[actor.effect],
        image: art.heroes[actor.idle] ?? actor.image,
      },
      enemy: { ...enemy, image: art.items[enemy.item] ?? enemy.image },
      map: { ...map, image: art.scenes[map.image] ?? map.image },
    };
  }
  const rewards = style.rewards.map((r, i) => ({
    ...r,
    image: art.items[r.item] ?? r.image,
    need: data.reward_thresholds[i],
  }));
  const words = style.vocabulary;
  const keys = Object.keys(words);
  const pattern = keys.length
    ? new RegExp(keys.map(escapePattern).join('|'), 'gu')
    : null;
  return {
    id,
    theme,
    subjects,
    style,
    rewards,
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

export function levelIntro(catalog, level) {
  return (
    catalog.theme.level_dialogue_overrides?.[level.level_id]?.intro ??
    catalog.text(level.task_prompt)
  );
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
    level.scene_slot.match(/^scene_\d+/)[0];
  return catalog.scenes[scene] ?? scene;
}

export function poseImage(actor, pose) {
  return actor.combat ? `${actor.combat}-${pose}.webp` : actor.image;
}

export function battleForm(actor, session) {
  return (
    actor.forms?.find(
      (form) =>
        form.charge === (session.battle?.charge ?? 0) &&
        (!form.slot || form.slot === session.level.skill_slot),
    )?.name ?? ''
  );
}
