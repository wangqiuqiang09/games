export const choiceLimit = { S: 4, A: 3, B: 2 };
export const shapeNames = {
  circle: '圆形',
  square: '方形',
  triangle: '三角形',
};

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

export function stoneLine(scene, stone) {
  return scene.on_pick[face(stone).word];
}

// Adapt each source success condition to a concrete interaction. No default answer path.
export function mission(level, tier) {
  const c = level.success_condition;
  const objects = level.scene_objects;
  const mode = level.gameplay_mode;
  if (c.stages) {
    const icons = Object.fromEntries(objects.map((o) => [face(o).word, face(o).icon]));
    const stages = c.stages.map((stage) => {
      const choices = shuffled(stage.choices ?? Object.keys(icons));
      const trail = stage.motion === 'path' ? stage.order.map(() => shuffled(choices)) : undefined;
      return { ...stage, choices, trail };
    });
    return { kind: 'practice', stages, icons, example: level.target_skill };
  }
  if (mode === 'boss_memory_match') {
    const pairs = c.matched_pairs
      ? objects.slice(0, c.matched_pairs)
      : objects.filter((o) =>
          level.battle_lesson.some((round) => round.answer === face(o).word),
        );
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
  const fixed = level.recognition?.choices;
  const options = fixed?.length ?? choiceLimit[tier];
  const others = shuffled(
    objects.filter((o) => o !== target && (o.label || o.items) && (!fixed || fixed.includes(o.id))),
  ).slice(0, options - 1);
  return {
    kind: mode.startsWith('drag_') || c.placed_object_id ? 'place' : 'pick',
    target,
    objects: shuffled([target, ...others]),
  };
}

export function targetText(task) {
  if (task.kind === 'practice') return task.example;
  if (task.target)
    return task.target.items
      ? `${task.target.items} 个苹果`
      : face(task.target).word;
  if (task.kind === 'sequence') return task.targets.join('、');
  if (task.kind === 'memory') return '把图和字配成对';
  if (task.kind === 'shape') return '圆形、方形、三角形';
  if (task.kind === 'shield')
    return Object.entries(task.needs)
      .map(([shape, n]) => `${n} 个${shapeNames[shape]}`)
      .join('和');
  return `${task.goal}`;
}

export const spokenTarget = (task) =>
  targetText(task).replace(/[^\p{L}\p{N} 、]/gu, '');
