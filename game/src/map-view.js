import { playable, levelNumber } from './course.js';
import { miniSkin } from './mini-view.js';
import { sceneForLevel } from './themes.js';
import { icon, esc, attr, button, illustration, heroImg } from './ui.js';

const pad = (number) => String(number).padStart(2, '0');
const numerals = '〇一二三四五六七八九';
function chapterName(number) {
  if (number < 10) return `第${numerals[number]}章`;
  const tens = Math.floor(number / 10), ones = number % 10;
  return `第${tens === 1 ? '' : numerals[tens]}十${ones ? numerals[ones] : ''}章`;
}
function mapPortrait(track) {
  return track.actor.portrait
    ? illustration({ image: track.actor.portrait })
    : heroImg(track);
}
function trackBar(catalog, trackId) {
  return `<div class="track-switch" aria-label="选择剧集">${Object.entries(
    catalog.subjects,
  )
    .map(([id, track]) => {
      const name = id === 'chinese' ? '汉字' : track.subjectName;
      return `<button ${attr('track', id)} aria-label="${esc(track.shortName + name)}" aria-pressed="${id === trackId}"><span class="track-hero-name">${esc(track.shortName)}</span>${esc(name)}</button>`;
    })
    .join('')}</div>`;
}
function chapterButton(chapter) {
  return `<button class="chapter-trigger" ${attr('chapters')} aria-label="选择章节，当前${chapterName(chapter)}" aria-haspopup="dialog">${icon('book')}<strong>${chapterName(chapter)}</strong>${icon('down')}</button>`;
}
export function chaptersView(track, chapter) {
  const numbers = [...new Set(track.levels.map((level) => level.chapter))];
  const cells = numbers.map((n) => {
    const levels = track.levels.filter((level) => level.chapter === n);
    return `<button class="chapter-cell" ${attr('chap', n)} aria-pressed="${n === chapter}"><strong>${chapterName(n)}</strong><small>${levelNumber(levels[0])}–${levelNumber(levels.at(-1))} 关</small></button>`;
  }).join('');
  return `<section class="chapter-panel"><header class="panel-head"><div>${esc(track.shortName)} · ${esc(track.subjectName)}<h2 id="panel-title">选择章节</h2></div>${closePanel()}</header><div class="chapter-grid">${cells}</div></section>`;
}
function closePanel() {
  return `<button class="panel-close" aria-label="关闭" ${attr('cancel')}>${icon('close')}</button>`;
}
export function baseView(catalog, track, chapter, sound) {
  const tile = (action, glyph, title) => button(action, `<span>${icon(glyph)}</span><strong>${esc(title)}</strong>`, '', 'station-tile');
  return `<section class="station-panel"><div class="station-scene" style="--scene:url('${esc(track.map.image)}')">
    <div class="station-hero">${heroImg(track)}</div><div class="station-heading"><p>${icon('pin')}${esc(track.map.place)}</p><h2 id="panel-title">${esc(catalog.brand.base)}</h2></div>
    <div class="station-resume"><span>${esc(track.shortName)} · ${chapterName(chapter)}</span>${button('cancel', icon('play') + '回到冒险', '', 'resume-game')}</div></div>
    <div class="station-controls"><div class="station-tools"><button class="station-sound" ${attr('sound')} aria-label="游戏声音" aria-pressed="${sound}">${icon('sound')}<span>声音${sound ? '开' : '关'}</span></button>${closePanel()}</div>
    <div class="station-grid">${tile('levels', 'book', '关卡手册')}${tile('collection', 'gem', catalog.brand.collection)}${tile('branches', 'branch', '分支图鉴')}${tile('parent', 'team', '家长中心')}</div></div></section>`;
}
function missionType(l) {
  if (l.rhythm_type === 'tokusatsu_climax')
    return levelNumber(l) % 10 === 0 ? '章末决战' : '守护战';
  if (l.gameplay_mode.startsWith('coop_parent')) return '亲子接力';
  if (l.gameplay_mode.startsWith('coop_')) return '伙伴合作';
  return '日常守护';
}
function statusOf(l, records) {
  return records[l.level_id]?.cleared
    ? '已通关'
    : playable(l)
      ? '可试玩'
      : '待开放';
}
function mapNode(catalog, track, l, current, records) {
  const record = records[l.level_id];
  const n = levelNumber(l);
  const boss = n % 10 === 0,
    selected = l === current;
  const state = record?.cleared ? 'done' : playable(l) ? 'open' : 'future';
  const mark = boss ? illustration(catalog.style.boss, 'boss-face') : l.mini_game ? '<span aria-hidden="true">🎯</span>' : pad(n);
  const type = l.gameplay_mode.startsWith('coop')
    ? 'cooperative'
    : l.rhythm_type === 'tokusatsu_climax'
      ? 'climax'
      : '';
  return `<button type="button" class="node ${state} ${type} ${selected ? 'current' : ''}" ${attr('select', l.level_id)} aria-pressed="${selected}" aria-label="第${n}关 ${esc(catalog.text(l.title))}，${statusOf(l, records)}">
    <span class="node-tile">${selected ? `<span class="node-hero">${mapPortrait(track)}</span>` : ''}<strong>${mark}</strong>${record?.cleared ? `<i>${esc(record.lastTier || '✓')}</i>` : state === 'future' ? `<i>${icon('lock')}</i>` : ''}</span><span class="node-title">${esc(catalog.text(l.title))}</span></button>`;
}
function mapShortcuts() {
  return `<div class="map-shortcuts" aria-label="冒险快捷入口">${button('battle', icon('bolt') + '战斗充能', '', 'shortcut')}${button('partners', icon('team') + '携手合作', '', 'shortcut')}${button('branches', icon('branch') + '分支图鉴', '', 'shortcut')}</div>`;
}
export function mapView(catalog, progress, trackId, chapter, level) {
  const track = catalog.subjects[trackId];
  const levels = track.levels.filter((l) => l.chapter === chapter);
  const completed = levels.filter(
    (l) => progress.records[l.level_id]?.cleared,
  ).length;
  const { image: photo, place } = track.map;
  const hero = esc(track.shortName);
  const title = esc(level.mini_game ? miniSkin(catalog, level).name : catalog.text(level.title));
  const index = levelNumber(level);
  return `<section class="adventure-map" aria-label="${esc(place)}冒险地图" style="--scene:url('${photo}')">
    <div class="map-hud">${trackBar(catalog, trackId)}<div class="map-destinations">${catalog.books.length ? button('books', icon('book') + '绘本', '', 'map-destination map-books') : ''}${button('menu', icon('base') + '基地', '', 'map-destination map-parent')}</div></div>
    <div class="field"><div class="field-hero">${heroImg(track)}</div>
      <div class="story-bubble"><div><small>${hero} · 第 ${index} 关 · ${missionType(level)}</small><h2>${title}</h2></div>
      ${playable(level) ? button('play', icon('play') + (progress.records[level.level_id]?.cleared ? '再玩一次' : '出发'), level.level_id, 'launch') : '<span class="preview-only">待开放</span>'}</div>
    </div>
    <div class="route-hud"><div class="route-caption"><span>${icon('pin')} ${esc(place)}</span><div class="route-chapter"><span>已通关 ${completed}/${levels.length}</span>${chapterButton(chapter)}</div></div>
      <div class="map-route" tabindex="0" aria-label="本章十关路线，可横向滑动">${levels.map((l) => mapNode(catalog, track, l, level, progress.records)).join('')}</div>
      <div class="map-dock"><span class="identity">${mapPortrait(track)}${esc(catalog.style.team)}</span>${mapShortcuts()}</div>
    </div></section>`;
}
export function levelsView(catalog, progress, trackId, chapter) {
  const track = catalog.subjects[trackId];
  return `<section class="handbook"><div class="map-heading"><h1>关卡手册</h1>${button('map', '返回地图')}</div><div class="handbook-bar">${trackBar(catalog, trackId)}${chapterButton(chapter)}</div>
    <div class="mission-grid">${track.levels
      .filter((l) => l.chapter === chapter)
      .map(
        (l) =>
          `<article class="mission-entry"><img loading="lazy" alt="" src="${sceneForLevel(catalog, l)}"><div><small>${l.level_id} · ${missionType(l)} · ${statusOf(l, progress.records)}</small><h2>${esc(catalog.text(l.title))}</h2><p>${esc(catalog.text(l.task_prompt))}</p>${playable(l) ? button('play', '出战试玩', l.level_id, 'launch') : button('locate', '在地图上查看', l.level_id, 'file-link')}</div></article>`,
      )
      .join('')}</div></section>`;
}
export function shortcutsView(catalog, trackId, kind) {
  const isPartner = kind === 'partners';
  const title = isPartner ? '携手合作' : '战斗充能';
  const tracks = Object.entries(catalog.subjects).sort(
    ([a], [b]) => Number(b === trackId) - Number(a === trackId),
  );
  return `<section class="sheet"><div class="section-head"><h1>${title}</h1>${button('map', '返回地图')}</div><div class="mission-grid shortcuts-list">${tracks.flatMap(([, t]) => t.levels.filter((l) => playable(l) && (isPartner ? l.gameplay_mode.startsWith('coop_') : l.rhythm_type === 'tokusatsu_climax')).map((l) => `<article class="mission-entry"><img alt="" src="${sceneForLevel(catalog, l)}"><div><small>${esc(t.name)} · ${l.level_id}</small><h2>${esc(catalog.text(l.title))}</h2>${button('play', title, l.level_id, 'launch')}</div></article>`)).join('')}</div></section>`;
}
