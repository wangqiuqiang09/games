export function shuffled(objects) {
  const result = [...objects];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function face(object) {
  if (object.icon) return { icon: object.icon, word: object.label || '' };
  const text = object.label || '';
  const index = text.search(/[\p{L}\p{N}]/u);
  return {
    icon: index > 0 ? text.slice(0, index) : '',
    word: index < 0 ? text : text.slice(index),
  };
}

// Adapt each source success condition to a concrete interaction. No default answer path.
export function mission(level, tier) {
  const c = level.success_condition;
  const objects = level.scene_objects;
  const mode = level.gameplay_mode;
  if (mode === 'boss_memory_match') {
    const pairs =
      level.subject === 'english'
        ? objects.filter((o) => ['Apple', 'Bird', 'Sun'].includes(face(o).word))
        : objects.slice(0, c.matched_pairs || 3);
    return {
      kind: 'memory',
      goal: pairs.length,
      objects: shuffled(
        pairs.flatMap((o) =>
          ['icon', 'word'].map((side) => ({
            id: `${o.id}_${side}`,
            pair: o.id,
            value: face(o)[side],
          })),
        ),
      ),
    };
  }
  if (c.counted_exact) return { kind: 'count', goal: c.counted_exact, objects };
  if (c.container_count_equals)
    return {
      kind: 'load',
      goal: c.container_count_equals,
      objects: objects.filter((o) => o.draggable),
    };
  if (c.all_shapes_matched)
    return {
      kind: 'shape',
      goal: objects.filter((o) => o.draggable).length,
      objects: shuffled(objects.filter((o) => o.draggable)),
      slots: objects.find((o) => o.slots).slots,
    };
  if (c.shield_counts_match)
    return {
      kind: 'shield',
      needs: c.shield_counts_match,
      objects: objects.filter((o) => o.draggable),
    };
  if (c.target_match?.includes('/'))
    return {
      kind: 'sequence',
      targets: c.target_match.split('/'),
      objects: shuffled(objects),
    };
  const key = c.placed_object_id || c.selected_id || c.selected_group;
  const target = objects.find((o) =>
    key ? o.id === key : o.label === (c.selected_label || c.target_match),
  );
  if (!target) throw new Error(`缺少关卡判定 ${level.level_id}`);
  const options = { S: 4, A: 3, B: 2 }[tier];
  const others = shuffled(
    objects.filter((o) => o !== target && (o.label || o.items)),
  ).slice(0, options - 1);
  return {
    kind: mode.startsWith('drag_') ? 'place' : 'pick',
    target,
    objects: shuffled([target, ...others]),
  };
}

export function startSession(level, tier = 'A') {
  return {
    level,
    tier,
    task: mission(level, tier),
    phase: 'teach',
    errors: 0,
    hint: 0,
    highestHint: 0,
    assisted: false,
    selected: null,
    used: new Set(),
    open: [],
    counts: {},
    step: 0,
    shieldReady: false,
    coopMode: level.gameplay_mode.startsWith('coop_parent')
      ? 'family'
      : 'partner',
    message: '',
  };
}

export function resultFor(s) {
  const { blocks } = s.battle;
  return {
    tier: blocks === 0 ? 'S' : blocks === 1 ? 'A' : 'B',
    mastery: s.assisted
      ? 'seen_demo'
      : s.highestHint || s.errors || blocks || s.tier === 'B'
        ? 'prompted'
        : 'independent',
  };
}
