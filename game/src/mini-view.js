import { miniStage } from './minigame.js';
import { attr, button, esc, icon } from './ui.js';

export function miniSkin(catalog, level) {
  const game = catalog.miniGames[level.mini_game.game];
  return game.themes[catalog.id] ?? { name: catalog.text(level.title) };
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
  const loaded = [...s.mini.loaded].map((id, i) => `<button type="button" class="mini-stored" ${attr('mini-remove', id)} aria-label="拿回一颗点心"${s.hint && i >= stage.quantity ? ' data-guide' : ''}>${food}</button>`).join('');
  const dots = Array.from({length:stage.quantity}, (_, i) => `<i${i < now ? ' class="filled"' : ''}></i>`).join('');
  return `<div class="mini-board mini-quantity"><div class="mini-tray" data-slot="mini-goal"><div class="mini-order" aria-label="需要${stage.quantity}颗，已装${now}颗">${dots}</div><div class="mini-loaded">${loaded}</div></div>
    <div class="mini-stock">${stock}</div></div>`;
}

export function miniSubmit(s) {
  const quantity = miniStage(s).quantity;
  if (!quantity || s.mini.preview) return '';
  const guide = s.hint && s.mini.loaded.size === quantity ? ' data-guide' : '';
  return `<button type="button" class="quest-primary mini-submit" ${attr('mini-check')}${guide} aria-label="按铃上菜"><span aria-hidden="true">🔔</span> 上菜</button>`;
}

export function miniBoard(catalog, s) {
  const skin = miniSkin(catalog, s.level);
  const m = s.mini;
  if (m.preview) return `<div class="mini-intro"><div>${m.game.preview.labels.map(label => `<span>${esc(label)}</span>`).join('')}</div>${button('mini-continue', icon('play') + '好啦', '', 'quest-primary')}</div>`;
  const stage = miniStage(s);
  if (stage.quantity) return quantityBoard(s, skin);
  const preset = catalog.miniGames[m.game.game];
  const swipe = preset.engine === 'target';
  const ids = Array.isArray(stage.reference) ? stage.reference : stage.reference ? [stage.reference] : [];
  const ref = ids.length ? `<div class="mini-order" aria-hidden="true">${ids.map(id => cardFace(stage.cards.find(card => card.id === id))).join('')}</div>` : '';
  const choices = stage.cards.map(card => `<button type="button" class="mini-piece${swipe ? ' balloon' : ''}" ${attr('mini-object',card.id)} ${swipe ? 'data-swipe-action' : 'data-movable'}${s.hint && card.id === stage.answer ? ' data-guide' : ''} aria-label="${esc(card.label)}">${swipe && skin.target ? `<img class="mini-texture" src="${esc(skin.target)}" alt="">` : ''}${cardFace(card)}<b>${esc(card.label)}</b></button>`).join('');
  return `<div class="mini-board" ${swipe ? 'data-swipe-field' : ''}>
    <div class="mini-order-row" ${swipe ? '' : 'data-slot="mini-goal"'}>${!swipe && skin.target ? `<img src="${esc(skin.target)}" alt="">` : ''}${ref}</div>
    <div class="mini-stock">${choices}</div></div>`;
}
