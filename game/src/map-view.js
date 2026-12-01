import { levelNumber, levelOpen, levelStatus, unlockedChapter } from './course.js';
import { dailyEnergy, levelStars } from './progress.js';
import { homeLine } from './narration.js';
import { collectionCards } from './reports-view.js';
import { levelTitle, levelGoal, sceneForLevel } from './themes.js';
import { icon, esc, attr, button, illustration, heroImg } from './ui.js';

const numerals = '〇一二三四五六七八九';
function chapterName(number) {
  if (number < 10) return `第${numerals[number]}章`;
  const tens = Math.floor(number / 10), ones = number % 10;
  return `第${tens === 1 ? '' : numerals[tens]}十${ones ? numerals[ones] : ''}章`;
}
function portrait(track) {
  const image = track.actor.home_portrait ?? track.actor.portrait;
  return image ? illustration({ image }) : heroImg(track);
}
function trackBar(catalog, trackId) {
  return `<div class="track-switch" aria-label="选择学科">${Object.entries(catalog.subjects)
    .map(([id, track]) => {
      const name = track.subjectName;
      return `<button type="button" ${attr('track', id)} aria-label="${esc(track.shortName + name)}" aria-pressed="${id === trackId}"><span class="subject-portrait">${portrait(track)}</span><span>${esc(name)}</span></button>`;
    }).join('')}</div>`;
}
function chapterButton(chapter) {
  return `<button class="chapter-trigger" ${attr('chapters')} aria-label="选择章节，当前${chapterName(chapter)}" aria-haspopup="dialog">${icon('book')}<strong>${chapterName(chapter)}</strong>${icon('down')}</button>`;
}
export function chaptersView(track, chapter, records) {
  const unlocked = unlockedChapter(track.levels, records);
  const numbers = [...new Set(track.levels.map((level) => level.chapter))];
  const preview = numbers.find((number) => number > unlocked);
  const cells = numbers.filter((n) => n <= unlocked || n === preview).map((n) => {
    const levels = track.levels.filter((level) => level.chapter === n);
    const title = `<strong>${chapterName(n)}</strong><small>第 ${levelNumber(levels[0])}–${levelNumber(levels.at(-1))} 关</small>`;
    return n === preview
      ? `<div class="chapter-cell chapter-locked">${icon('lock')}${title}<small>通关${chapterName(unlocked)}末关解锁</small></div>`
      : `<button type="button" class="chapter-cell" ${attr('chap', n)} aria-pressed="${n === chapter}">${title}</button>`;
  }).join('');
  return `<section class="chapter-panel"><header class="panel-head"><div>${esc(track.shortName)} · ${esc(track.subjectName)}<h2 id="panel-title">冒险地图</h2></div>${closePanel()}</header><div class="chapter-grid">${cells}</div></section>`;
}
function closePanel() {
  return `<button type="button" class="panel-close" aria-label="关闭" ${attr('cancel')}>${icon('close')}</button>`;
}
export function baseCards(catalog, records, active) {
  const tile = (action, glyph, title) => button(action, icon(glyph) + `<strong>${esc(title)}</strong>`, '', 'station-tile');
  if (active === 'collection') return `<h3>${esc(catalog.brand.collection)}</h3>${collectionCards(catalog, records)}`;
  return active === 'books' ? `<div class="station-grid">${tile('books', 'book', '打开绘本角')}</div>`
    : `<div class="station-grid">${tile('battle', 'bolt', '战斗充能')}${tile('partners', 'team', '携手合作')}</div>`;
}
export function baseView(catalog, records, sound, active) {
  const sections = [
    ['collection', '闪卡收藏'],
    ...(catalog.books.length ? [['books', '绘本角']] : []),
    ['challenges', '特别挑战'],
  ];
  const tabs = sections.map(([id, title]) => `<button type="button" ${attr('base-tab', id)} aria-pressed="${id === active}">${title}</button>`).join('');
  return `<section class="station-panel home-panel"><header class="panel-head"><h2 id="panel-title">${esc(catalog.brand.base)}</h2>
    <div class="station-tools"><button type="button" class="station-sound" ${attr('sound')} aria-label="游戏声音" aria-pressed="${sound}">${icon('sound')}</button>${closePanel()}</div></header>
    <div class="base-tabs" role="group" aria-label="守护基地分类">${tabs}</div>
    <div class="base-cards">${baseCards(catalog, records, active)}</div></section>`;
}
export function energyView(track, energy) {
  const { count, goal, achieved } = energy;
  return `<section class="energy-panel home-panel"><div class="energy-hero">${portrait(track)}</div>
    <h2 id="panel-title">${achieved ? '今日守护勋章已点亮！' : '今日守护能量'}</h2>
    <p>今天已完成 ${count} 关。${achieved ? '守护得真棒，还可以继续挑战！' : `完成 ${goal} 关就能点亮今日守护勋章。`}</p>
    ${button('cancel', '继续守护', '', 'energy-confirm')}</section>`;
}
export function eyeBreakView(track, parentCheck) {
  return `<section class="energy-panel home-panel"><div class="energy-hero">${portrait(track)}</div>
    <h2 id="panel-title">让眼睛休息一下</h2>
    <p>和${esc(track.shortName)}一起眨眨眼，抬头看看远处吧。</p>
    <div class="eye-break-horizon" aria-hidden="true"></div>
    ${parentCheck || button('cancel', '继续守护', '', 'energy-confirm')}</section>`;
}
function missionType(l) {
  if (l.rhythm_type === 'tokusatsu_climax')
    return levelNumber(l) % 10 === 0 ? '章末决战' : '守护战';
  if (l.gameplay_mode.startsWith('coop_parent')) return '亲子接力';
  if (l.gameplay_mode.startsWith('coop_')) return '伙伴合作';
  return '日常守护';
}
function starsOf(count, empty = false) {
  return `<span class="home-stars" aria-label="${count} 颗星"><span aria-hidden="true">${'★'.repeat(count)}<i>${empty ? '☆'.repeat(3 - count) : ''}</i></span></span>`;
}
function mapNode(catalog, track, level, current, records) {
  const n = levelNumber(level);
  const selected = level === current;
  const stars = levelStars(records[level.level_id]);
  const open = levelOpen(track.levels, level, records);
  const mark = n % 10 === 5 ? icon('gift') : n % 10 === 0 ? illustration(catalog.style.boss, 'home-boss') : n;
  const status = levelStatus(track.levels, level, records);
  return `<button type="button" class="home-node${selected ? ' current' : ''}${stars ? ' done' : ''}" ${attr('select', level.level_id)} aria-pressed="${selected}" aria-disabled="${!open}" aria-label="第${n}关 ${esc(levelTitle(catalog, level))}，${status}${stars ? `，${stars}颗星` : ''}">
    ${selected ? '<small class="home-current">当前</small>' : ''}<span class="home-node-mark">${mark}</span>
    ${stars ? starsOf(stars) : open ? '<small>待点亮</small>' : icon('lock')}</button>`;
}
export function mapView(catalog, progress, trackId, chapter, level) {
  const track = catalog.subjects[trackId];
  const { records } = progress;
  const levels = track.levels.filter((l) => l.chapter === chapter);
  const completed = levels.filter((l) => records[l.level_id]?.cleared).length;
  const milestone = levels.find((l) => levelNumber(l) % 10 === 5);
  const chestOpen = records[milestone?.level_id]?.cleared;
  const bossClear = records[levels.at(-1)?.level_id]?.cleared;
  const { count, goal, achieved } = dailyEnergy(progress);
  const steps = Array.from({ length: goal }, (_, i) => `<i class="${i < count ? 'filled' : ''}"></i>`).join('');
  const stars = levelStars(records[level.level_id]);
  const title = levelTitle(catalog, level);
  const description = levelGoal(catalog, level);
  const glyph = level.tracing_policy?.target_glyph;
  const missionIcon = level.mini_game ? icon('star') : glyph && Array.from(glyph).length <= 2
    ? esc(glyph)
    : icon({ math: 'star', english: 'sound' }[trackId] ?? 'gem');
  const chestText = bossClear ? '章末闪卡已点亮' : chestOpen ? '宝箱已开启 · 挑战章末决战' : `通关第 ${levelNumber(milestone ?? level)} 关开启能量宝箱`;
  return `<section class="adventure-map guardian-home" aria-label="守护主屏" data-subject="${esc(trackId)}">
    <div class="home-layout">
      <header class="home-toolbar">${trackBar(catalog, trackId)}
        <div class="home-utilities">
          ${button('energy', `${icon(achieved ? 'star' : 'battery')}<span>${achieved ? '今日勋章已点亮' : '今日守护能量'}<span class="home-meter"><span aria-hidden="true">${steps}</span><b>${Math.min(count, goal)}/${goal}</b></span></span>`, '', achieved ? 'home-energy achieved' : 'home-energy')}
          ${button('menu', icon('base') + esc(catalog.brand.base), '', 'home-base')}
          <button type="button" class="home-parent" ${attr('parent')} aria-label="家长中心">${icon('lock')}</button>
        </div>
      </header>
      <section class="home-stage" aria-labelledby="home-title">
        <div class="home-companion"><div class="home-hero" role="img" aria-label="${esc(track.shortName)}">${portrait(track)}</div>
          ${button('home-listen', icon('sound') + `<span>${esc(homeLine(catalog, level))}</span>`, '', 'home-speech')}
        </div>
        <div class="home-mission">
          <div class="home-tags"><span>${esc(track.shortName)} · ${esc(track.map.place)}</span><span>${missionType(level)}</span>${starsOf(stars, true)}</div>
          <div><p class="home-level">第 ${levelNumber(level)} 关</p><h1 id="home-title">${esc(title)}</h1></div>
          <div class="home-preview"><span aria-hidden="true">${missionIcon}</span><div><small>本关小任务</small><p>${esc(description)}</p></div></div>
          <div class="home-actions">${levelOpen(track.levels, level, records)
            ? button('play', icon('play') + (stars ? '再玩一次' : '出发守护！'), level.level_id, 'home-launch')
            : '<span class="home-unavailable">待开放</span>'}${chapterButton(chapter)}</div>
        </div>
      </section>
      <section class="home-trail" aria-labelledby="home-chapter">
        <header><h2 id="home-chapter">${chapterName(chapter)} · ${esc(track.map.place)}</h2><span class="home-progress">已点亮 ${completed} / ${levels.length} 关</span>
          ${milestone ? `<span class="home-chest">${icon('gift')}${chestText}</span>` : ''}</header>
        <div class="home-route" aria-label="本章关卡">${levels.map((l) => mapNode(catalog, track, l, level, records)).join('')}</div>
      </section>
    </div></section>`;
}
export function shortcutsView(catalog, trackId, kind, records) {
  const isPartner = kind === 'partners';
  const title = isPartner ? '携手合作' : '战斗充能';
  const tracks = Object.entries(catalog.subjects).sort(
    ([a], [b]) => Number(b === trackId) - Number(a === trackId),
  );
  const cards = tracks.flatMap(([, t]) => t.levels.filter((l) => levelOpen(t.levels, l, records) && (isPartner ? l.gameplay_mode.startsWith('coop_') : l.rhythm_type === 'tokusatsu_climax')).map((l) => `<article class="mission-entry"><img alt="" src="${sceneForLevel(catalog, l)}"><div><small>${esc(t.name)} · ${l.level_id}</small><h2>${esc(levelTitle(catalog, l))}</h2>${button('play', title, l.level_id, 'launch')}</div></article>`)).join('');
  return `<section class="sheet"><div class="section-head"><h1>${title}</h1>${button('map', '返回地图')}</div><div class="mission-grid shortcuts-list">${cards || '<p>继续完成守护任务，即可解锁挑战。</p>'}</div></section>`;
}
