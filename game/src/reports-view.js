import { learned } from './progress.js';
import { button, esc, illustration } from './ui.js';

const masteryLabel = {
  seen_demo: '看过伙伴示范',
  prompted: '在提示下完成',
  independent: '独立完成',
  transfer: '换情境完成',
};
export function branchesView(catalog, track, records) {
  return `<section class="sheet"><div class="section-head"><h1>分支图鉴</h1>${button('map', '返回地图')}</div><p>${esc(track.name)} · 每一条故事路线都能继续前进。</p><div class="branch-list">${catalog.battle.grades
    .map(({ tier, title, description }) => {
      const matches = track.levels.filter(
        (l) =>
          records[l.level_id]?.cleared && records[l.level_id].lastTier === tier,
      );
      return `<article><b>${tier}</b><div><h2>${esc(catalog.text(title))}</h2><p>${esc(catalog.text(description))}</p><small>${matches.length ? '本路线的通关记录：' + matches.map((l) => esc(catalog.text(l.title))).join('、') : '尚无此结局记录'}</small></div></article>`;
    })
    .join('')}</div></section>`;
}
export function collectionView(catalog, records) {
  const count = learned(records);
  const { rewards } = catalog;
  return `<section class="sheet"><div class="section-head"><h1>${esc(catalog.brand.collection)}</h1>${button('map', '返回地图')}</div><p>已独立完成 ${count} 个关卡，收集了 ${rewards.filter((r) => count >= r.need).length} / ${rewards.length} 件藏品。</p><div class="rewards">${rewards.map((r) => `<article class="reward ${count >= r.need ? '' : 'locked'}">${illustration(r, '', 'reward-symbol')}<h2>${esc(r.name)}</h2><span>${count >= r.need ? '已收藏' : `独立完成 ${r.need} 关解锁`}</span></article>`).join('')}</div></section>`;
}
export function parentView(catalog, records) {
  const all = Object.values(catalog.subjects).flatMap((t) => t.levels);
  const entries = all.filter((l) => records[l.level_id]);
  return `<section class="sheet"><div class="section-head"><h1>家长中心</h1>${button('map', '返回地图')}</div><div class="theme-control"><strong>故事主题</strong><div class="switch">${catalog.choices.map(({ id, label }) => button('theme', esc(label), id, catalog.id === id ? 'selected' : '')).join('')}</div></div><p>剧情已通关 ${entries.filter((l) => records[l.level_id].cleared).length} 关，独立完成 ${learned(records)} 关。</p>
    ${
      entries.length
        ? `<div class="report">${entries
            .map((l) => {
              const r = records[l.level_id];
              const obs = r.lastObservation;
              const evidence = typeof obs?.context === 'string' ? `<small>最近一次 · ${esc(catalog.text(obs.context))} · ${masteryLabel[r.lastMastery]}${Number.isSafeInteger(obs.replays) && obs.replays > 0 ? ` · 重听 ${obs.replays} 次` : ''}${Number.isSafeInteger(obs.removals) && obs.removals > 0 ? ` · 取回 ${obs.removals} 次` : ''}${obs.hints ? ' · 使用了伙伴线索' : ''}${obs.demo ? ' · 看过示范' : ''}${obs.visualCue ? ' · 图词辨认' : l.subject === 'english' ? ' · 听辨' : ''}</small>` : '';
              return `<article><b>${l.level_id} · ${esc(catalog.text(l.title))}</b><span>${masteryLabel[r.best] || '已进入关卡'} · ${r.cleared ? '剧情已通关' : '已开始学习'}</span>${evidence}</article>`;
            })
            .join('')}</div>`
        : '<p>孩子开始第一个任务后，这里会显示学习记录。</p>'
    }</section>`;
}
