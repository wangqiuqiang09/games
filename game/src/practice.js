import { toneNumber } from './tones.js';

// A stage owns its current sequence index and the pieces placed on its board.
export function currentStage(s) {
  return s.task.stages[s.stageIndex];
}

export function practiceAction(s, action, value, dragged) {
  const stage = currentStage(s);
  const choice = dragged ?? s.selected;
  if (action === 'tone' && stage.motion === 'tone') {
    const word = stage.order[s.step];
    if (toneNumber(word) !== value) return 'retry';
    action = 'object';
    value = word;
  }
  if (stage.bins) {
    const placed = stage.bins.reduce((n, bin) => n + (s.counts[bin] ?? 0), 0);
    if (action === 'check') {
      const total = placed + (stage.initial ?? []).reduce((a, b) => a + b, 0);
      return total === stage.goal && stage.bins.every((bin) => (s.counts[bin] ?? 0) >= (stage.minimum ?? 0))
        ? 'complete' : 'retry';
    }
    if (stage.bins.includes(value)) {
      if (action === 'remove' && s.counts[value] > 0) s.counts[value]--;
      if (action === 'drop' && stage.choices.includes(choice) && placed < stage.supply) {
        s.counts[value] = (s.counts[value] ?? 0) + 1;
        s.selected = null;
      }
    }
  }
  if (action === 'object' && stage.choices.includes(value)) {
    if (stage.order) {
      if (stage.order[s.step] !== value) return 'retry';
      s.step++;
      return s.step === stage.order.length ? 'complete' : 'advance';
    }
    s.selected = value;
  }
  if (action === 'drop' && stage.sockets && stage.choices.includes(choice)) {
    if (!Object.hasOwn(stage.sockets, value) || s.used.has(value)) return;
    s.selected = null;
    if (stage.sockets[value] !== choice) return 'retry';
    s.used.add(value);
    if (s.used.size === Object.keys(stage.sockets).length) return 'complete';
    return 'advance';
  }
}
