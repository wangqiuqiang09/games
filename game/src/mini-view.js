import { miniStage } from './minigame.js';
import { activeRecognition, choiceFeedback, showChoiceArt } from './recognition.js';
import { attr, button, esc, icon } from './ui.js';

export function miniSkin(catalog, level) {
  const game = catalog.miniGames[level.mini_game.game];
  return game.themes[catalog.id] ?? {};
}

function cardFace(card) {
  return card.picture ? `<img src="${esc(card.picture)}" alt="">` : `<span>${esc(card.icon ?? card.label)}</span>`;
}

function quantityBoard(s, skin) {
  const stage = miniStage(s);
  const now = s.mini.loaded.size;
  const food = skin.piece ? `<img src="${esc(skin.piece)}" alt="">` : '<span aria-hidden="true">🍪</span>';
  const stock = Array.from({ length: stage.supply }, (_, i) => s.mini.loaded.has(`food-${i+1}`)
    ? '<span class="mini-empty" aria-hidden="true"></span>'
    : `<button type="button" class="mini-piece" ${attr('mini-object',`food-${i+1}`)} data-movable aria-label="装入一颗点心"${s.hint && now < stage.quantity ? ' data-guide' : ''}>${food}</button>`).join('');
  const loaded = [...s.mini.loaded.keys()].map((id, i) => `<button type="button" class="mini-stored" ${attr('mini-remove', id)} aria-label="拿回一颗点心"${s.hint && i >= stage.quantity ? ' data-guide' : ''}>${food}</button>`).join('');
  const dots = Array.from({length:stage.quantity}, (_, i) => `<i${i < now ? ' class="filled"' : ''}></i>`).join('');
  return `<div class="mini-board mini-quantity"><div class="mini-tray" data-slot="mini-goal"><div class="mini-order" aria-label="需要${stage.quantity}颗，已装${now}颗">${dots}</div><div class="mini-loaded">${loaded}</div></div>
    <div class="mini-stock">${stock}</div></div>`;
}

function distributionBoard(s, skin) {
  const stage = miniStage(s);
  const food = skin.piece ? `<img src="${esc(skin.piece)}" alt="">` : '<span aria-hidden="true">📦</span>';
  const stock = Array.from({length:stage.supply}, (_, i) => `food-${i+1}`).map(id => s.mini.loaded.has(id)
    ? '<span class="mini-empty" aria-hidden="true"></span>'
    : `<button type="button" class="mini-piece" ${attr('mini-object',id)} data-movable aria-pressed="${s.selected === id}" aria-label="拿一件货物">${food}</button>`).join('');
  const bins = Object.entries(stage.distribution).map(([id, goal], binIndex) => {
    const items = [...s.mini.loaded].filter(([, slot]) => slot === id);
    const dots = Array.from({length:goal}, (_, i) => `<i${i < items.length ? ' class="filled"' : ''}></i>`).join('');
    const placed = items.map(([id]) => `<button type="button" class="mini-stored" ${attr('mini-remove',id)} aria-label="取回一件货物">${food}</button>`).join('');
    const bin = binIndex === 0 ? '左' : '右';
    return `<div class="mini-tray" data-slot="${id}"><button type="button" class="mini-order mini-bin" ${attr('drop',id)} data-slot="${id}" aria-label="${bin}舱，需要${goal}件，已装${items.length}件"><b>${bin}</b>${dots}</button><div class="mini-loaded">${placed}</div></div>`;
  }).join('');
  const art = skin.target ? ` style="--mini-cargo:url('${esc(skin.target)}')"` : '';
  return `<div class="mini-board mini-quantity"${art}><div class="mini-bins">${bins}</div><div class="mini-stock">${stock}</div></div>`;
}

export function miniSubmit(s) {
  const stage = miniStage(s);
  if (s.mini.preview) return '';
  if (stage.grab) return `<button type="button" class="quest-primary mini-submit" ${attr('mini-grab')} ${s.mini.cursor ? '' : 'disabled'}><span aria-hidden="true">⬇</span> 抓取</button>`;
  if (stage.distribution) return button('mini-check', '<span aria-hidden="true">⇧</span> 装好了', '', 'quest-primary mini-submit');
  const quantity = stage.quantity;
  if (!quantity || s.mini.preview) return '';
  const guide = s.hint && s.mini.loaded.size === quantity ? ' data-guide' : '';
  return `<button type="button" class="quest-primary mini-submit" ${attr('mini-check')}${guide} aria-label="按铃上菜"><span aria-hidden="true">🔔</span> 上菜</button>`;
}

export function miniBoard(catalog, s) {
  const skin = miniSkin(catalog, s.level);
  const m = s.mini;
  if (m.preview) return `<div class="mini-intro"><div>${m.game.preview.labels.map(label => `<span>${esc(label)}</span>`).join('')}</div>${button('mini-continue', icon('play') + '好啦', '', 'quest-primary')}</div>`;
  const stage = miniStage(s);
  if (stage.distribution) return distributionBoard(s,skin);
  if (stage.quantity) return quantityBoard(s, skin);
  const preset = catalog.miniGames[m.game.game];
  if (stage.pairs) {
    const matching = m.shown.length === 1 && stage.cards.find(card => card.id === m.shown[0])?.pair;
    const tiles = stage.cards.map((card, i) => {
      const found = m.found.has(card.id), shown = found || m.shown.includes(card.id);
      const guided = s.hint && !found && (!matching || (matching === card.pair && !shown));
      return `<button type="button" class="mini-piece mini-flip" ${attr('mini-object',card.id)} ${found?'disabled':''}${guided?' data-guide':''} aria-label="${shown ? esc(card.label) : `翻开第${i+1}张`}">${shown?cardFace(card):'<span aria-hidden="true">✦</span>'}${shown?`<b>${esc(card.label)}</b>`:''}</button>`;
    }).join('');
    return `<div class="mini-board mini-memory"><div class="mini-stock">${tiles}</div></div>`;
  }
  const pop = preset.interaction === 'pop';
  const swipe = preset.engine === 'target' && !stage.grab && !pop;
  const ids = Array.isArray(stage.reference) ? stage.reference : stage.reference ? [stage.reference] : [];
  const ref = ids.length && !activeRecognition(s) ? `<div class="mini-order" aria-hidden="true">${ids.map(id => cardFace(stage.cards.find(card => card.id === id))).join('')}</div>` : '';
  const answer = stage.sequence?.[m.sequence.length] ?? stage.answer;
  const art = showChoiceArt(s);
  const choices = stage.cards.map(card => `<button type="button" class="mini-piece${swipe ? ' balloon' : pop ? ' pop-target' : ''}" ${attr('mini-object',card.id)} ${swipe ? 'data-swipe-action' : stage.grab ? `aria-pressed="${s.mini.cursor === card.id}"` : preset.engine === 'container' ? 'data-movable' : ''}${s.hint && card.id === answer ? ' data-guide' : ''}${choiceFeedback(s, card.id, card.id === answer)} aria-label="${esc(card.label)}">${(swipe || pop) && skin.target ? `<img class="mini-texture" src="${esc(skin.target)}" alt="">` : ''}${stage.grab && s.mini.cursor === card.id ? '<span class="mini-claw" aria-hidden="true">⤓</span>' : ''}${art ? cardFace(card) : ''}<b>${esc(card.label)}</b></button>`).join('');
  const collected = stage.sequence ? `<div class="mini-combine" aria-label="已合成${m.sequence.length}件">${stage.sequence.map((id,i) => `<span>${m.sequence[i] ? cardFace(stage.cards.find(card=>card.id===id)) : '＋'}</span>`).join('')}</div>` : '';
  return `<div class="mini-board" ${swipe ? 'data-swipe-field' : ''}>
    <div class="mini-order-row" ${preset.engine === 'container' ? 'data-slot="mini-goal"' : ''}>${!swipe && !pop && skin.target ? `<img src="${esc(skin.target)}" alt="">` : ''}${ref}${collected}</div>
    <div class="mini-stock">${choices}</div></div>`;
}
