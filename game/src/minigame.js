import { missedChoice, resetRecognition } from './recognition.js';

export const miniLines = {
  retry: '这件还不合适。再听一遍，试试另一件。',
  short: '还没装够，再放一些吧。',
  extra: '装多了一点。点盘里的点心，可以拿回。',
  hint: '看，伙伴点亮了可以试的一件。',
  balance: '看看两边的数量。可以拿回一件，放到另一边。',
  pair: '找到了相配的一对！',
  memory: '这两件还配不成一对。记住它们，再翻两件。',
};

export function newMini(game) {
  return { game, index: 0, loaded: new Map(), cursor: null, sequence: [], found: new Set(), shown: [], preview: false, finished: false };
}

export function miniStage(s) {
  return s.mini.game.stages[s.mini.index];
}

function complete(s) {
  const m = s.mini;
  if (m.index + 1 < m.game.stages.length) {
    m.index++;
    m.loaded.clear();
    m.cursor = null;
    m.sequence.length = 0;
    m.found.clear();
    m.shown.length = 0;
    s.selected = null;
    s.hint = 0;
    resetRecognition(s);
    return 'next';
  }
  if (m.game.preview && !m.preview) {
    m.preview = true;
    return 'preview';
  }
  m.finished = true;
  return 'done';
}

export function miniAction(s, name, value, dragged) {
  const m = s.mini;
  if (m.finished) return;
  if (name === 'listen') { s.replays++; return; }
  if (m.preview) return name === 'mini-continue' ? complete(s) : undefined;
  const stage = miniStage(s);
  if (name === 'hint') {
    s.highestHint = Math.max(s.highestHint, 1);
    s.hint = 1;
    return 'hint';
  }
  if (stage.pairs) {
    const card = stage.cards.find(card => card.id === value);
    if (name !== 'mini-object' || !card || m.found.has(value)) return;
    if (m.shown.length === 2) m.shown.length = 0;
    if (m.shown[0] === value) return;
    const previous = stage.cards.find(card => card.id === m.shown[0]);
    m.shown.push(value);
    if (!previous) return;
    if (previous.pair !== card.pair) { s.errors++; return 'memory'; }
    for (const id of m.shown) m.found.add(id);
    m.shown.length = 0;
    return m.found.size === stage.cards.length ? complete(s) : 'pair';
  }
  if (stage.distribution) {
    const slots = stage.distribution;
    const item = dragged ?? s.selected;
    if (name === 'mini-object' && /^food-[1-9]\d*$/.test(value) && Number(value.slice(5)) <= stage.supply && !m.loaded.has(value)) {
      s.selected = value;
    } else if (name === 'drop' && Object.hasOwn(slots, value) && /^food-[1-9]\d*$/.test(item) && Number(item.slice(5)) <= stage.supply) {
      m.loaded.set(item, value);
      s.selected = null;
    } else if (name === 'mini-remove' && m.loaded.delete(value)) {
      s.removals++;
      s.selected = value;
    } else if (name === 'mini-check') {
      const amounts = Object.entries(slots);
      if (amounts.every(([slot, count]) => [...m.loaded.values()].filter(value => value === slot).length === count)) return complete(s);
      s.errors++;
      return 'balance';
    }
    return;
  }
  if (stage.grab) {
    if (name === 'mini-object' && stage.cards.some(card => card.id === value)) m.cursor = value;
    if (name !== 'mini-grab' || m.cursor === null) return;
    if (m.cursor === stage.answer) return complete(s);
    m.cursor = null;
    s.errors++;
    return 'retry';
  }
  if (name === 'drop' && value === 'mini-goal') {
    name = 'mini-object';
    value = dragged;
  }
  if (stage.quantity) {
    const stock = /^food-([1-9]\d*)$/.exec(value ?? '');
    if (name === 'mini-object' && stock && Number(stock[1]) <= stage.supply) m.loaded.set(value, 'mini-goal');
    else if (name === 'mini-remove' && m.loaded.delete(value)) s.removals++;
    else if (name === 'mini-check') {
      if (m.loaded.size === stage.quantity) return complete(s);
      s.errors++;
      return m.loaded.size < stage.quantity ? 'short' : 'extra';
    }
    return;
  }
  if (name !== 'mini-object' || !stage.cards.some(card => card.id === value)) return;
  if (stage.sequence) {
    if (value === stage.sequence[m.sequence.length]) {
      m.sequence.push(value);
      return m.sequence.length === stage.sequence.length ? complete(s) : undefined;
    }
    s.errors++;
    return 'retry';
  }
  if (value === stage.answer) return complete(s);
  missedChoice(s, value, stage.cards.length);
  s.errors++;
  return 'retry';
}
