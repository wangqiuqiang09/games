import { playable, levelNumber, levelOpen, unlockedChapter } from './course.js';
import { dailyEnergy, levelStars } from './progress.js';
import { openingLine } from './narration.js';
import { miniSkin } from './mini-view.js';
import { sceneForLevel } from './themes.js';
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
      const name = id === 'chinese' ? '汉字' : track.subjectName;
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
export function baseView(catalog, sound) {
  const tile = (action, glyph, title) => button(action, icon(glyph) + `<strong>${esc(title)}</strong>`, '', 'station-tile');
  return `<section class="station-panel home-panel"><header class="panel-head"><h2 id="panel-title">${esc(catalog.brand.base)}</h2>${closePanel()}</header>
    <div class="station-grid">${tile('collection', 'gem', catalog.brand.collection)}${catalog.books.length ? tile('books', 'book', '绘本角') : ''}${tile('battle', 'bolt', '战斗充能')}${tile('partners', 'team', '携手合作')}${tile('levels', 'map', '关卡手册')}${tile('branches', 'branch', '分支图鉴')}</div>
    <button type="button" class="station-sound" ${attr('sound')} aria-label="游戏声音" aria-pressed="${sound}">${icon('sound')}<span>声音${sound ? '开' : '关'}</span></button></section>`;
}
export function energyView(track, energy) {
  const { count, limit, full } = energy;
  return `<section class="energy-panel home-panel"><div class="energy-hero">${portrait(track)}</div>
    <h2 id="panel-title">${full ? '今天守护得太棒啦！' : '今日守护能量'}</h2>
    <p>${full ? `和${esc(track.shortName)}一起让眼睛休息一下，明天再来点亮新的星星吧！` : `今天已完成 ${count} ${limit ? `/ ${limit} ` : ''}关。`}</p>
    ${button('cancel', full ? '好的，明天再见！' : '知道啦', '', 'energy-confirm')}
    ${full ? button('allow-extra', '家长验证后再玩一关', '', 'energy-extra') : ''}</section>`;
}
function missionType(l) {
  if (l.rhythm_type === 'tokusatsu_climax')
    return levelNumber(l) % 10 === 0 ? '章末决战' : '守护战';
  if (l.gameplay_mode.startsWith('coop_parent')) return '亲子接力';
  if (l.gameplay_mode.startsWith('coop_')) return '伙伴合作';
  return '日常守护';
}
function statusOf(level, track, records) {
  if (records[level.level_id]?.cleared) return '已点亮';
  if (!playable(level)) return '待开放';
  return levelOpen(track.levels, level, records) ? '待点亮' : '未解锁';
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
  const status = statusOf(level, track, records);
  return `<button type="button" class="home-node${selected ? ' current' : ''}${stars ? ' done' : ''}" ${attr('select', level.level_id)} aria-pressed="${selected}" aria-disabled="${!open}" aria-label="第${n}关 ${esc(catalog.text(level.title))}，${status}${stars ? `，${stars}颗星` : ''}">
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
  const energy = dailyEnergy(progress);
  const slots = Math.min(energy.limit, 5);
  const filled = slots ? Math.floor(energy.count * slots / energy.limit) : 0;
  const steps = Array.from({ length: slots }, (_, i) => `<i class="${i < filled ? 'filled' : ''}"></i>`).join('');
  const stars = levelStars(records[level.level_id]);
  const title = level.mini_game ? miniSkin(catalog, level).name : catalog.text(level.title);
  const description = catalog.text(level.mini_game?.stages[0].prompt ?? level.scene_activity?.prompt ?? level.task_prompt);
  const glyph = level.tracing_policy?.target_glyph;
  const missionIcon = level.mini_game ? icon('star') : glyph && Array.from(glyph).length <= 2
    ? esc(glyph)
    : icon({ math: 'star', english: 'sound' }[trackId] ?? 'gem');
  const chestText = bossClear ? '章末闪卡已点亮' : chestOpen ? '宝箱已开启 · 挑战章末决战' : `通关第 ${levelNumber(milestone ?? level)} 关开启能量宝箱`;
  return `<section class="adventure-map guardian-home" aria-label="守护主屏" data-subject="${esc(trackId)}">
    <div class="home-layout">
      <header class="home-toolbar">${trackBar(catalog, trackId)}
        <div class="home-utilities">
          ${button('energy', `${icon('battery')}<span>今日守护能量<span class="home-meter"><span aria-hidden="true">${steps}</span><b>${energy.count}/${energy.limit || '∞'}</b></span></span>`, '', 'home-energy')}
          ${button('menu', icon('base') + esc(catalog.brand.base), '', 'home-base')}
          <button type="button" class="home-parent" ${attr('parent')} aria-label="家长中心">${icon('lock')}</button>
        </div>
      </header>
      <section class="home-stage" aria-labelledby="home-title">
        <div class="home-companion"><div class="home-hero" role="img" aria-label="${esc(track.shortName)}">${portrait(track)}</div>
          ${button('home-listen', icon('sound') + `<span>${esc(openingLine(catalog, level))}</span>`, '', 'home-speech')}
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
export function levelsView(catalog, progress, trackId, chapter) {
  const track = catalog.subjects[trackId];
  return `<section class="handbook"><div class="map-heading"><h1>关卡手册</h1>${button('map', '返回地图')}</div><div class="handbook-bar">${trackBar(catalog, trackId)}${chapterButton(chapter)}</div>
    <div class="mission-grid">${track.levels
      .filter((l) => l.chapter === chapter)
      .map(
        (l) =>
          `<article class="mission-entry"><img loading="lazy" alt="" src="${sceneForLevel(catalog, l)}"><div><small>${l.level_id} · ${missionType(l)} · ${statusOf(l, track, progress.records)}</small><h2>${esc(catalog.text(l.title))}</h2><p>${esc(catalog.text(l.task_prompt))}</p>${levelOpen(track.levels, l, progress.records) ? button('play', '出战试玩', l.level_id, 'launch') : ''}</div></article>`,
      )
      .join('')}</div></section>`;
}
export function shortcutsView(catalog, trackId, kind, records) {
  const isPartner = kind === 'partners';
  const title = isPartner ? '携手合作' : '战斗充能';
  const tracks = Object.entries(catalog.subjects).sort(
    ([a], [b]) => Number(b === trackId) - Number(a === trackId),
  );
  const cards = tracks.flatMap(([, t]) => t.levels.filter((l) => levelOpen(t.levels, l, records) && (isPartner ? l.gameplay_mode.startsWith('coop_') : l.rhythm_type === 'tokusatsu_climax')).map((l) => `<article class="mission-entry"><img alt="" src="${sceneForLevel(catalog, l)}"><div><small>${esc(t.name)} · ${l.level_id}</small><h2>${esc(catalog.text(l.title))}</h2>${button('play', title, l.level_id, 'launch')}</div></article>`)).join('');
  return `<section class="sheet"><div class="section-head"><h1>${title}</h1>${button('map', '返回地图')}</div><div class="mission-grid shortcuts-list">${cards || '<p>继续完成守护任务，即可解锁挑战。</p>'}</div></section>`;
}
