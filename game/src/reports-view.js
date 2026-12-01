import { levelNumber, levelStatus } from './course.js';
import { eyeBreakMinutes, eyeBreakOptions, learned, levelStars } from './progress.js';
import { levelTitle, levelGoal } from './themes.js';
import { button, esc, heroImg, icon, illustration } from './ui.js';

const masteryLabel = {
  seen_demo: '看过伙伴示范',
  prompted: '在提示下完成',
  independent: '独立完成',
  transfer: '换情境完成',
};
function learningStatus(levels, level, records) {
  const record = records[level.level_id];
  const state = levelStatus(levels, level, records);
  if (record?.cleared) return masteryLabel[record.best] ?? '剧情已通关';
  if (!record) return state;
  return state === '待点亮' ? '已进入 · 尚未通关' : `曾进入 · 当前${state}`;
}
export function collectionCards(catalog, records) {
  const count = learned(records);
  const { rewards } = catalog;
  const milestones = Object.values(catalog.subjects).flatMap((track) =>
    track.levels.filter((level) => records[level.level_id]?.cleared && levelNumber(level) % 5 === 0).map((level) => {
      const boss = levelNumber(level) % 10 === 0;
      const face = track.actor.home_portrait
        ? illustration({ image: track.actor.home_portrait })
        : heroImg(track, 'reward-symbol');
      const grade = levelStars(records[level.level_id]) === 3 ? '金卡' : '银卡';
      return `<article class="reward milestone-reward">${boss ? face : icon('gift')}<h2>${esc(track.shortName)}${boss ? '守护闪卡' : '能量徽章'}</h2><span>${esc(track.subjectName)} · 第 ${level.chapter} 章</span>${boss ? `<b class="flashcard-grade" data-grade="${grade}">${grade}</b>` : ''}</article>`;
    }),
  );
  const other = rewards.map((r) => `<article class="reward ${count >= r.need ? '' : 'locked'}">${illustration(r, '', 'reward-symbol')}<h2>${esc(r.name)}</h2><span>${count >= r.need ? '已收藏' : `独立完成 ${r.need} 关解锁`}</span></article>`);
  return `<div class="rewards">${[...milestones, ...other].join('')}</div>`;
}
export function collectionView(catalog, records) {
  return `<section class="sheet"><div class="section-head"><h1>${esc(catalog.brand.collection)}</h1>${button('map', '返回地图')}</div>${collectionCards(catalog, records)}</section>`;
}
function handbookView(catalog, records, { track, chapter }) {
  const levels = catalog.subjects[track].levels;
  const chapters = [...new Set(levels.map(level => level.chapter))];
  return `<div class="handbook-filters">
    <label>学科<select data-handbook="track">${Object.entries(catalog.subjects).map(([id, subject]) => `<option value="${esc(id)}"${id === track ? ' selected' : ''}>${esc(subject.subjectName)}</option>`).join('')}</select></label>
    <label>章节<select data-handbook="chapter">${chapters.map(n => `<option value="${n}"${n === chapter ? ' selected' : ''}>第 ${n} 章</option>`).join('')}</select></label>
    </div><div class="report handbook-entries">${levels.filter(level => level.chapter === chapter).map(level => {
      const skill = level.mini_game ? level.mini_game.target_skill : level.target_skill;
      return `<article><b>${esc(level.level_id)} · ${esc(levelTitle(catalog, level))}</b><span>${learningStatus(levels, level, records)}</span>${skill ? `<small>知识点 · ${esc(catalog.text(skill))}</small>` : ''}<small>${esc(levelGoal(catalog, level))}</small></article>`;
    }).join('')}</div>`;
}
export function parentView(catalog, progress, handbook = null) {
  const { records } = progress;
  const header = `<div class="section-head"><h1>家长中心</h1>${button('map', '返回地图')}</div>
    <div class="base-tabs parent-tabs" role="group" aria-label="家长中心分类">
      <button type="button" data-action="parent-tab" data-value="report" aria-pressed="${!handbook}">学习记录</button>
      <button type="button" data-action="parent-tab" data-value="handbook" aria-pressed="${!!handbook}">关卡手册</button>
    </div>`;
  if (handbook) return `<section class="sheet">${header}${handbookView(catalog, records, handbook)}</section>`;
  const all = Object.values(catalog.subjects).flatMap((t) => t.levels);
  const entries = all.filter((l) => records[l.level_id]);
  const minutes = eyeBreakMinutes(progress);
  const locked = progress.eyeBreakLocked === true;
  const fading = progress.fadingEnabled !== false;
  return `<section class="sheet">${header}<div class="theme-control"><strong>故事主题</strong><div class="switch">${catalog.choices.map(({ id, label }) => button('theme', esc(label), id, catalog.id === id ? 'selected' : '')).join('')}</div></div>
    <div class="theme-control"><strong>护眼提醒间隔</strong><div class="switch" role="group" aria-label="护眼提醒间隔">${eyeBreakOptions.map((n) => `<button type="button" data-action="eye-break-minutes" data-value="${n}" aria-pressed="${n === minutes}" class="${n === minutes ? 'selected' : ''}">${n ? n + ' 分钟' : '不限'}</button>`).join('')}</div></div>
    <div class="theme-control"><strong>到点必须家长解锁</strong><button type="button" class="secondary" data-action="eye-break-lock" aria-label="到点必须家长解锁" aria-pressed="${locked}"${minutes ? '' : ' disabled'}>${locked ? '已开启' : '已关闭'}</button></div>
    <div class="theme-control"><strong>图文渐退</strong><button type="button" class="secondary" data-action="fading" aria-label="图文渐退" aria-pressed="${fading}">${fading ? '已开启' : '已关闭'}</button></div>
    <p>剧情已通关 ${entries.filter((l) => records[l.level_id].cleared).length} 关，独立完成 ${learned(records)} 关。</p>
    ${
      entries.length
        ? `<div class="report">${entries
            .map((l) => {
              const r = records[l.level_id];
              const obs = r.lastObservation;
              const evidence = typeof obs?.context === 'string' ? `<small>最近一次 · ${esc(catalog.text(obs.context))} · ${masteryLabel[r.lastMastery]}${Number.isSafeInteger(obs.replays) && obs.replays > 0 ? ` · 重听 ${obs.replays} 次` : ''}${Number.isSafeInteger(obs.removals) && obs.removals > 0 ? ` · 取回 ${obs.removals} 次` : ''}${obs.hints ? ' · 使用了伙伴线索' : ''}${obs.demo ? ' · 看过示范' : ''}${obs.visualCue ? ' · 图词辨认' : l.subject === 'english' ? ' · 听辨' : ''}</small>` : '';
              return `<article><b>${l.level_id} · ${esc(levelTitle(catalog, l))}</b><span>${learningStatus(catalog.subjects[l.subject].levels, l, records)}</span>${evidence}</article>`;
            })
            .join('')}</div>`
        : '<p>孩子开始第一个任务后，这里会显示学习记录。</p>'
    }</section>`;
}
