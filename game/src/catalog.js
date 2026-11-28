export const tracks = {
  chinese: { name: '语文', hero: 'tiga', skill: '汉字探索', color: 'coral' },
  math: { name: '数学', hero: 'zero', skill: '数感训练', color: 'blue' },
  english: { name: '英语', hero: 'trigger', skill: '英语听说', color: 'gold' },
  pinyin: { name: '拼音', hero: 'geed', skill: '拼音启航', color: 'mint' },
};

export async function loadCatalog() {
  async function load(file) {
    const response = await fetch(`./assets/${file}`);
    if (!response.ok) throw new Error(file);
    return response.json();
  }
  const [data, scenes, characters, objects] = await Promise.all([
    load('levels.json'),
    load('scenes/manifest.json'),
    load('characters/manifest.json'),
    load('monsters_collectibles_manifest.json'),
  ]);
  const theme = data.theme_packs.ultraman_bay_v1;
  const localPath = (item) =>
    `./assets/${item.path.split('/ultraman_bay_v1/')[1]}`;
  const subjects = Object.fromEntries(
    Object.values(data.subjects).map((subject) => {
      const id = subject.subject_id;
      return [
        id,
        {
          ...tracks[id],
          ...theme.heroes[subject.default_hero_slot],
          heroSlot: subject.default_hero_slot,
          subjectName: tracks[id].name,
          levels: subject.levels,
        },
      ];
    }),
  );
  return {
    subjects,
    theme,
    themes: data.theme_packs,
    scenes: Object.fromEntries(scenes.map((s) => [s.scene_id, localPath(s)])),
    heroes: Object.fromEntries(
      characters.map((c) => [`${c.hero_id}_${c.pose}`, localPath(c)]),
    ),
    items: Object.fromEntries(
      [...objects.monsters, ...objects.collectibles].map((o) => [
        o.id,
        localPath(o),
      ]),
    ),
  };
}

// Open the first five missions in each track as a continuous, tested slice.
export function playable(level) {
  return level.chapter === 1 && Number(level.level_id.split('-')[1]) <= 5;
}
export const rewards = [
  { need: 3, id: 'col_sparklence', name: '迪迦神光棒' },
  { need: 5, id: 'col_zero_slugger', name: '赛罗双头镖' },
  { need: 10, id: 'col_guts_sparklence', name: '胜利超越之匙' },
  { need: 20, id: 'col_guts_wing', name: '胜利飞燕号' },
];
