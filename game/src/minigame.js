export const miniLines = {
  retry: '这件还不合适。再听一遍，试试另一件。',
  short: '还没装够，再放一些吧。',
  extra: '装多了一点。点盘里的点心，可以拿回。',
  hint: '看，伙伴点亮了可以试的一件。',
};

export function newMini(game) {
  return { game, index: 0, loaded: new Set(), preview: false, finished: false };
}

export function miniStage(s) {
  return s.mini.game.stages[s.mini.index];
}

function complete(s) {
  const m = s.mini;
  if (m.index + 1 < m.game.stages.length) {
    m.index++;
    m.loaded.clear();
    s.hint = 0;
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
  if (name === 'drop' && value === 'mini-goal') {
    name = 'mini-object';
    value = dragged;
  }
  if (stage.quantity) {
    const stock = /^food-([1-9]\d*)$/.exec(value ?? '');
    if (name === 'mini-object' && stock && Number(stock[1]) <= stage.supply) m.loaded.add(value);
    else if (name === 'mini-remove' && m.loaded.delete(value)) s.removals++;
    else if (name === 'mini-check') {
      if (m.loaded.size === stage.quantity) return complete(s);
      s.errors++;
      return m.loaded.size < stage.quantity ? 'short' : 'extra';
    }
    return;
  }
  if (name !== 'mini-object' || !stage.cards.some(card => card.id === value)) return;
  if (value === stage.answer) return complete(s);
  s.errors++;
  return 'retry';
}
