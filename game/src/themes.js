// The second theme in the source pack supplies dialogue, heroes and skills but no artwork.
// Use the forest locations from the supplied scene pack and illustrated symbol stand-ins.
export const forest = {
  id: 'forest_squad_v1',
  title: '森林守护日',
  landmark: '蘑菇森林与树屋',
  heroes: { tiga: '🦊', zero: '🐿️', trigger: '🐦', geed: '🦔' },
  chapters: {
    chinese: 'scene_15',
    math: 'scene_11',
    english: 'scene_27',
    pinyin: 'scene_12',
  },
  items: ['🌿', '🪈', '🍄', '🍃'],
  names: ['魔法树叶手杖', '森林探险铜哨', '七彩发光蘑菇', '树叶滑翔翼'],
};
export function activateTheme(catalog, id) {
  const isForest = id === forest.id;
  catalog.isForest = isForest;
  catalog.theme = catalog.themes[isForest ? forest.id : 'ultraman_bay_v1'];
  for (const track of Object.values(catalog.subjects))
    Object.assign(track, catalog.theme.heroes[track.heroSlot]);
}
export function setting(catalog, text) {
  if (!catalog.isForest) return text;
  const nouns = {
    海湾: '森林',
    灯塔: '树屋',
    星云庄: '林间小屋',
    佩嘉: '萤火虫闪闪',
    精英胜利队: '小兔绵绵',
    飞船: '热气球',
    舰桥: '树屋',
    金字塔: '守护树',
    机甲: '大风',
    能量石: '橡果',
    晶石: '彩石',
    火花塔: '树屋',
    胶囊: '树屋',
    水晶: '音符石',
  };
  return text.replace(
    /海湾|灯塔|星云庄|佩嘉|精英胜利队|飞船|舰桥|金字塔|机甲|能量石|晶石|火花塔|胶囊|水晶/g,
    (key) => nouns[key],
  );
}
