// A stage owns its current sequence index and the pieces placed on its board.
export function currentStage(s) {
  return s.task.stages[s.stageIndex];
}

export function practiceAction(s, action, value, dragged) {
  const stage = currentStage(s);
  const choice = dragged ?? s.selected;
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
