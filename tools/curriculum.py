"""Expand authored twenty-level curriculum packs into the shared game contract."""
import json


def extend_subject(subject, content, round_count):
    levels = subject['levels']
    original_size = len(levels)
    bank = content / 'curriculum' / subject['subject_id']
    for file in sorted(bank.glob('*.json')):
        rows = json.loads(file.read_bytes())
        first = len(levels) + 1
        if file.stem != f'{first:03}-{first+19:03}' or len(rows) != 20:
            raise ValueError(f'{file}: expected 20 consecutive levels starting at {first}')
        for number, row in enumerate(rows, first):
            prefix = levels[0]['level_id'].split('-')[0]
            key = f'{prefix}-{number:03}'
            if row['id'] != key:
                raise ValueError(f'{file}: expected {key}')
            stages, rounds = row['stages'], row['rounds']
            if not stages or len(rounds) != round_count:
                raise ValueError(f'{key}: incomplete practice or battle')
            for stage in stages:
                options = stage['choices']
                if not stage['prompt'] or len(options) != len(set(options)):
                    raise ValueError(f'{key}: ambiguous practice')
                targets = stage.get('order') or list(stage.get('sockets', {}).values())
                if not (targets or stage.get('bins')) or not set(targets) <= set(options):
                    raise ValueError(f'{key}: unreachable practice')
            for round_ in rounds:
                options = round_['choices']
                if not round_['prompt'] or len(set(options)) != len(options) or len(options) < 2 or round_['answer'] not in options:
                    raise ValueError(f'{key}: invalid battle question')
            slot = number % 10
            mode = {0: 'boss_assemble_shield', 5: 'coop_ai_action', 9: 'coop_parent_relay'}.get(slot, 'guided_practice')
            glyph = row.get('trace')
            levels.append(dict(level_id=key, subject=subject['subject_id'], chapter=(number-1)//10+1,
                title=row['title'], target_skill=row['skill'], prerequisite_skill=row['requires'],
                next_reuse_level=row.get('reuse'), scene_slot=row['scene'], teach_mode=row['method'],
                rhythm_type='tokusatsu_climax' if slot in (0, 2, 5) else 'daily_action', gameplay_mode=mode,
                skill_slot={0:'boss_ult_slot', 5:'coop_slot_01', 9:'coop_slot_01', 2:'ult_slot_02'}.get(slot, 'ult_slot_01'),
                task_prompt=row.get('intro', stages[0]['prompt']), hint_ladder=levels[0]['hint_ladder'],
                vo_pack_id='VO_' + key.replace('-', ''), tracing_policy={'mode':'free_outline' if glyph else 'none', 'target_glyph':glyph},
                scene_objects=[dict(id=f'card_{i}', label=word, icon=icon) for i, (word, icon) in enumerate(row.get('icons', {}).items())],
                success_condition={'stages': stages}, battle_lesson=rounds))
    add_review_stages(levels[original_size:])


def add_review_stages(levels):
    """Use authored reuse links and revisit earlier skills at chapter checkpoints."""
    by_id = {level['level_id']: level for level in levels}
    sources = {key: [] for key in by_id}
    for level in levels:
        target = level['next_reuse_level']
        if target in by_id:
            sources[target].append(level)
    for i, level in enumerate(levels):
        key = level['level_id']
        number = int(key.split('-')[1])
        reviews = list(sources[key])
        if number % 5 == 0:
            reviews.extend(levels[max(0, i-4):i-2])
        if number % 50 == 0:
            reviews.extend(levels[max(0, i-20):i-19])
        stages = []
        for source in reviews:
            question = source['battle_lesson'][number % len(source['battle_lesson'])]
            cue = ' '.join(filter(None, [question.get('picture'), question['prompt']]))
            stage = dict(prompt=cue, order=[question['answer']], choices=question['choices'],
                         review_of=source['level_id'])
            if question.get('voice'):
                stage.update(voice=[question['voice']], lang=question.get('lang', 'zh-CN'))
            stages.append(stage)
        level['success_condition']['stages'][0:0] = stages
