import { button, esc, attr } from './ui.js';
import { currentStage } from './practice.js';

export function practiceBoard(s, catalog) {
  const stage = currentStage(s);
  const text = (word) => esc(catalog.text(word));
  const cue = stage.cues?.[s.step] ?? stage.prompt;
  const choices = stage.choices.map((word) => {
    const icon = s.task.icons[word] ?? '';
    const active = s.selected === word;
    const hint = s.hint >= 2 && (word === stage.order?.[s.step] ||
      Object.entries(stage.sockets ?? {}).some(([slot, item]) => !s.used.has(slot) && item === word));
    return `<button class="choice ${active ? 'picked' : ''} ${hint ? 'highlight' : ''}" ${attr('object', word)} ${stage.order ? '' : 'data-movable'}><em>${esc(icon)}</em>${text(word)}</button>`;
  }).join('');
  const slots = Object.keys(stage.sockets ?? {}).map((slot) => {
    const filled = s.used.has(slot);
    return `<button class="slot" data-slot="${esc(slot)}" ${attr('drop', slot)} ${filled ? 'disabled' : ''}>${text(slot)}${filled ? ' ✓ ' + text(stage.sockets[slot]) : ''}</button>`;
  }).join('');
  const progress = stage.order ? `${s.step} / ${stage.order.length}` : `${s.used.size} / ${Object.keys(stage.sockets).length}`;
  return `<div class="practice-board ${esc(stage.motion ?? '')}"><p class="instructions">${text(cue)} <b>${progress}</b></p><div class="choices">${choices}</div>${slots ? `<div class="slots">${slots}</div>` : ''}</div>`;
}
