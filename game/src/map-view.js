import { playable } from './catalog.js';
import { sceneForLevel } from './themes.js';
import { icon, esc, attr, button, illustration, heroImg } from './ui.js';

const pad = (number) => String(number).padStart(2, '0');
const chapterName = (chapter) => (chapter === 1 ? '第一章' : '第二章');
function mapPortrait(track) {
  return track.actor.portrait ? illustration({ image: track.actor.portrait }) : heroImg(track);
}
function trackBar(catalog, trackId) {
  return `<div class="track-switch" aria-label="选择剧集">${Object.entries(
    catalog.subjects,
  )
    .map(
      ([id, t]) =>
        `<button ${attr('track', id)} aria-pressed="${id === trackId}">${esc(t.shortName)}${id === 'chinese' ? '汉字' : t.subjectName}</button>`,
    )
    .join('')}</div>`;
}
function chapterBar(chapter) {
  return `<div class="switch" aria-label="选择章节">${[1, 2].map((n) => `<button ${attr('chap', n)} aria-pressed="${n === chapter}" class="${n === chapter ? 'selected' : ''}">${chapterName(n)}</button>`).join('')}</div>`;
}
function missionType(l) {
  if (l.rhythm_type === 'tokusatsu_climax')
    return Number(l.level_id.split('-')[1]) % 10 === 0 ? '章末决战' : '守护战';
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
  const n = Number(l.level_id.split('-')[1]);
  const boss = n % 10 === 0,
    selected = l === current;
  const state = record?.cleared ? 'done' : playable(l) ? 'open' : 'future';
  const mark = boss ? illustration(catalog.style.boss, 'boss-face') : pad(n);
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
  const title = esc(catalog.text(level.title));
  const index = Number(level.level_id.split('-')[1]);
  return `<section class="adventure-map" aria-label="${esc(place)}冒险地图" style="--scene:url('${photo}')">
    <div class="map-hud">${trackBar(catalog, trackId)}${button('menu', icon('map') + '基地', '', 'map-parent')}</div>
    <div class="chapter-hud">${chapterBar(chapter)}</div>
    <div class="field"><div class="field-hero">${heroImg(track)}</div>
      <div class="story-bubble"><div><small>${hero} · 第 ${index} 关 · ${missionType(level)}</small><h2>${title}</h2></div>
      ${playable(level) ? button('play', icon('play') + (progress.records[level.level_id]?.cleared ? '再玩一次' : '出发'), level.level_id, 'launch') : '<span class="preview-only">待开放</span>'}</div>
    </div>
    <div class="route-hud"><div class="route-caption"><span>${icon('pin')} ${esc(place)}</span><span>${chapterName(chapter)} · 已通关 ${completed}/${levels.length}</span></div>
      <div class="map-route" tabindex="0" aria-label="本章十关路线，可横向滑动">${levels.map((l) => mapNode(catalog, track, l, level, progress.records)).join('')}</div>
      <div class="map-dock"><span class="identity">${mapPortrait(track)}${esc(catalog.style.team)}</span>${mapShortcuts()}</div>
    </div></section>`;
}
export function levelsView(catalog, progress, trackId, chapter) {
  const track = catalog.subjects[trackId];
  return `<section class="handbook"><div class="map-heading"><h1>关卡手册</h1>${button('map', '返回地图')}</div><div class="handbook-bar">${trackBar(catalog, trackId)}${chapterBar(chapter)}</div>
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
