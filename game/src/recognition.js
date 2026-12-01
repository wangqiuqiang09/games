export function activeRecognition(s) {
  if (!s.recognition || !['act', 'mini'].includes(s.phase)) return null;
  if (s.task.kind === 'practice' && !s.mini && !s.task.stages[s.stageIndex].recognition) return null;
  return s.recognition;
}

export function newRecognition(level, fading) {
  const mode = level.recognition?.mode;
  if (!mode || mode === 'off') return null;
  return { mode, fading, wrong: 0, dimmed: new Set(), highlight: false, waiting: false, revealed: false };
}

export function resetRecognition(s) {
  if (!s.recognition) return;
  s.recognition.wrong = 0;
  s.recognition.dimmed.clear();
  s.recognition.highlight = false;
  s.recognition.waiting = false;
  s.recognition.revealed = false;
}

export function missedChoice(s, id, total) {
  const r = activeRecognition(s);
  if (!r) return;
  r.wrong++;
  r.waiting = true;
  // Keep two selectable choices. A two-choice round can therefore accept two retries.
  if (total - r.dimmed.size > 2) r.dimmed.add(id);
  if (r.wrong >= 2) {
    r.highlight = true;
    s.highestHint = Math.max(s.highestHint, 1);
  }
}

export function showChoiceArt(s) {
  const r = activeRecognition(s);
  return !r || !r.fading || r.mode === 'always' || (r.mode === 'on_hint' && (r.revealed || s.assisted));
}

export function choiceFeedback(s, id, correct) {
  const r = activeRecognition(s);
  if (!r) return '';
  if (r.dimmed.has(id)) return ' disabled data-choice-dimmed';
  return r.highlight && correct ? ' data-choice-highlight' : '';
}
