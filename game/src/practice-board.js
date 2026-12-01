import { contours, toneNumber } from './tones.js';
import { button, esc, attr } from './ui.js';
import { currentStage } from './practice.js';
import { choiceFeedback, showChoiceArt } from './recognition.js';

export function practiceBoard(s, catalog) {
  const stage = currentStage(s);
  const text = (word) => esc(catalog.text(word));
  const cue = stage.cues?.[s.step] ?? stage.prompt;
  if (stage.trail) {
    const rows = stage.trail.map((tiles, i) => {
      if (i < s.step) return `<div class="trail-done">✓ ${text(stage.order[i])}</div>`;
      return `<div class="trail-row">${tiles.map((word) => `<button class="choice ${s.hint >= 2 && i === s.step && word === stage.order[i] ? 'highlight' : ''}" ${attr('object', word)} ${i !== s.step ? 'disabled' : ''}>${text(word)}</button>`).join('')}</div>`;
    });
    return `<p class="instructions">${text(cue)} · ${s.step + 1} / ${rows.length}</p><div class="trail">${rows.join('')}</div>`;
  }
  const choices = stage.choices.map((word) => {
    const icon = stage.icons?.[word] ?? s.task.icons[word] ?? '';
    const active = s.selected === word;
    const hint = s.hint >= 2 && (word === stage.order?.[s.step] ||
      Object.entries(stage.sockets ?? {}).some(([slot, item]) => !s.used.has(slot) && item === word));
    return `<button class="choice ${active ? 'picked' : ''} ${hint ? 'highlight' : ''}" ${attr('object', word)} ${stage.order ? '' : 'data-movable'}${choiceFeedback(s, word, word === stage.order?.[s.step])}>${showChoiceArt(s) && icon ? `<em>${esc(icon)}</em>` : ''}${text(word)}</button>`;
  }).join('');
  if (stage.bins) {
    const word = stage.choices[0];
    const icon = esc(s.task.icons[word] || '●');
    const remaining = stage.supply - Object.values(s.counts).reduce((a, b) => a + b, 0);
    const bins = stage.bins.map((bin, i) => {
      const count = (stage.initial?.[i] ?? 0) + (s.counts[bin] ?? 0);
      return `<div><button class="slot" data-slot="${esc(bin)}" ${attr('drop', bin)}>${text(bin)} · ${count}<br>${icon.repeat(count)}</button>${button('remove', '取回一颗', bin)}</div>`;
    }).join('');
    return `<p class="instructions">${text(cue)}</p><div class="choices">${choices}<span>${icon.repeat(remaining)} · ${remaining}</span></div><div class="slots">${bins}</div>${button('check', '数好啦', '', 'primary')}`;
  }
  const slots = Object.keys(stage.sockets ?? {}).map((slot) => {
    const filled = s.used.has(slot);
    return `<button class="slot" data-slot="${esc(slot)}" ${attr('drop', slot)} ${filled ? 'disabled' : ''}>${text(slot)}${filled ? ' ✓ ' + text(stage.sockets[slot]) : ''}</button>`;
  }).join('');
  const slide = stage.motion === 'tone'
    ? `<div class="tone-pad" data-tone-pad><strong>${contours[toneNumber(stage.order[s.step]) - 1]}</strong><span>从左向右滑，也可以点下面的韵母</span></div>` : '';
  const progress = stage.order ? `${s.step} / ${stage.order.length}` : `${s.used.size} / ${Object.keys(stage.sockets).length}`;
  return `<div class="practice-board ${esc(stage.motion ?? '')}"><p class="instructions">${text(cue)} <b>${progress}</b>${stage.recognition && s.recognition?.waiting ? ' <span role="status">等一下，再试试</span>' : ''}</p>${slide}<div class="choices">${choices}</div>${slots ? `<div class="slots">${slots}</div>` : ''}</div>`;
}
