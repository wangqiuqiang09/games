#!/usr/bin/env python3
"""Compile one offline game from its release profile, lessons and selected IP packs."""
from curriculum import extend_subject
from picture_books import prepare_books
import argparse
from contextlib import ExitStack
import hashlib
import html
import json
import os
from pathlib import Path, PurePosixPath
import re
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'game/assets'


def release_profile():
    release = read_json(ROOT / os.environ.get('GAME_RELEASE', 'content/release.json'))
    app = release['application']
    if not re.fullmatch(r'[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)+', app['appId']):
        raise ValueError('application.appId must be a shared Android/iOS reverse-domain ID')
    for text in [app['appName'], *(release['brand'][k] for k in ('title', 'loading', 'base', 'collection'))]:
        if not isinstance(text, str) or not text.strip() or any(ord(c) < 32 for c in text):
            raise ValueError('Missing or invalid application or brand text')
    return release


def read_json(path):
    return json.loads(path.read_bytes())


def write_if_changed(target, data):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_file() and target.read_bytes() == data:
        return
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as output:
        temp = Path(output.name)
        try:
            output.write(data)
            output.close()
            os.chmod(temp, 0o644)
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)


def relative_path(value):
    path = PurePosixPath(value)
    if path.is_absolute() or '..' in path.parts or not path.parts or '\\' in value:
        raise ValueError(f'Invalid asset path: {value}')
    return path


def validate_effect(effect):
    if effect['geometry'] not in ('plasma', 'blades', 'cross', 'rings', 'rainbow'):
        raise ValueError(f"Unknown beam geometry: {effect['geometry']}")
    colors = effect['colors']
    if not isinstance(colors, list) or len(colors) != 2:
        raise ValueError('An effect needs a primary and a secondary color')
    beam = effect.get('beam', {})
    for value in [*colors, effect.get('ultimate_color', colors[0]),
                  *(v for k, v in beam.items() if k not in ('mark', 'ultimate_mark'))]:
        validate_color(value)


def validate_color(value):
    if not isinstance(value, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', value):
        raise ValueError(f'Expected a six-digit hex color, got {value!r}')


def prepare_course(release):
    data = read_json(ROOT / relative_path(release['course_file']))
    content = ROOT / relative_path(release['content_dir'])
    data.update(read_json(content / 'course.json'))
    strokes = content / 'strokes.json'
    data['strokes'] = read_json(strokes) if strokes.is_file() else {}
    data['brand'] = release['brand']
    data['default_theme'] = release['default_theme']
    effects = read_json(content / 'effects.json')
    original = data.get('theme_packs', {})
    files = {p.stem: p for p in sorted((content / 'themes').glob('*.json'))}
    ids = release['enabled_themes']
    if ids is None:
        ids = list(dict.fromkeys([*original, *files]))
    if not isinstance(ids, list) or len(set(ids)) != len(ids) or data['default_theme'] not in ids:
        raise ValueError('enabled_themes must contain the default_theme exactly once')
    packs = {}
    for key in ids:
        theme = original.get(key, {}).copy()
        extra = read_json(files[key]) if key in files else {}
        if theme.keys() & extra.keys():
            raise ValueError(f'Duplicate fields in theme {key}')
        theme.update(extra)
        if 'presentation' not in theme:
            raise ValueError(f'Missing presentation for {key}')
        packs[key] = theme
    data['theme_packs'] = packs
    data['effects'] = {}
    for key, theme in packs.items():
        for track in theme['presentation']['tracks'].values():
            voice = track['actor'].get('voice_id')
            if voice is not None and not re.fullmatch(r'[a-z][a-z0-9_]*', voice):
                raise ValueError(f'{key}: invalid voice_id {voice!r}')
            effect = track['actor']['effect']
            if effect not in effects:
                raise ValueError(f'{key}: unknown effect {effect}')
            if effect not in data['effects']:
                validate_effect(effects[effect])
                data['effects'][effect] = effects[effect]
            for form in track['actor'].get('forms', []):
                if 'tint' in form:
                    validate_color(form['tint'])
    rules = data['battle']
    labels = rules['round_labels']
    if not isinstance(labels, list) or not labels or not all(isinstance(s, str) and s for s in labels):
        raise ValueError('battle.round_labels must name each round')
    grades = rules['grades']
    if [g['tier'] for g in grades] != ['S', 'A', 'B'] or grades[-1]['max_blocks'] is not None:
        raise ValueError('battle.grades requires S, A and a final B fallback')
    limits = [g['max_blocks'] for g in grades[:-1]]
    if not all(type(n) is int and n >= 0 for n in limits) or sorted(set(limits)) != limits:
        raise ValueError('battle.grades requires increasing block limits')
    if not all(type(rules[k]) is int and rules[k] >= 0 for k in ['attack_ms', 'finish_ms']):
        raise ValueError('Invalid battle duration')
    for subject in data['subjects'].values():
        file = content / 'lessons' / f"{subject['subject_id']}.json"
        lessons = read_json(file)
        for level in subject['levels']:
            key = level['level_id']
            if key in lessons:
                rounds = lessons.pop(key)
                if len(rounds) != len(labels) or not all(r.get('prompt') for r in rounds):
                    raise ValueError(f'{file.name}: expected {len(labels)} prompts for {key}')
                level['battle_lesson'] = rounds
        if lessons:
            raise ValueError(f'{file.name}: unknown level IDs {sorted(lessons)}')
        extend_subject(subject, content, len(labels))
    scene_file = content / 'scene-activities.json'
    if scene_file.is_file():
        levels = {l['level_id']: l for subject in data['subjects'].values() for l in subject['levels']}
        requirements = {'inscription': 'placed_object_id', 'signal': 'selected_id', 'pairs': 'matched_pairs',
                        'beat': 'stages', 'trail': 'stages', 'relay': 'stages', 'armor': 'stages', 'slide': 'stages',
                        'stars': 'counted_exact', 'cargo': 'container_count_equals', 'harvest': 'selected_group',
                        'greet': 'selected_label', 'animals': 'selected_label', 'vowel': 'selected_id'}
        for key, activity in read_json(scene_file).items():
            if key not in levels or not all(activity.get(field) for field in ('kind', 'landmark', 'mark', 'prompt', 'hint', 'win')):
                raise ValueError(f'Invalid scene activity: {key}')
            required = requirements.get(activity['kind'])
            if not required or required not in levels[key]['success_condition']:
                raise ValueError(f'{key}: scene type is incompatible with its learning task')
            if 'on_pick' in activity:
                for obj in levels[key]['scene_objects']:
                    if obj.get('draggable') and not activity['on_pick'].get(obj['label']):
                        raise ValueError(f"{key}: missing spoken label for {obj['id']}")
            levels[key]['scene_activity'] = activity
    mini_dir = content / 'minigames'
    if mini_dir.is_dir():
        levels = {level['level_id']: level for subject in data['subjects'].values() for level in subject['levels']}
        prototypes = read_json(mini_dir / 'prototypes.json')
        for rows in sorted(mini_dir.glob('[0-9][0-9].json')):
            for key, entry in read_json(rows).items():
                level = levels.get(key)
                prefix, number = key.split('-')
                if (not level or 'mini_game' in level or int(number) % 5
                        or level['chapter'] != int(rows.stem) or entry.get('game') not in prototypes
                        or not entry.get('stages') or not entry.get('win')):
                    raise ValueError(f'{rows.name}: invalid minigame {key}')
                for prior in entry.get('prerequisites', ()):
                    if prior not in levels or not prior.startswith(prefix + '-') or prior >= key:
                        raise ValueError(f'{key}: invalid minigame prerequisite {prior}')
                for stage in entry['stages']:
                    if not stage.get('prompt'):
                        raise ValueError(f'{key}: minigame stage needs spoken directions')
                    if stage.get('pairs'):
                        cards = stage.get('cards', ())
                        ids = [card['id'] for card in cards]
                        pairs = [card['pair'] for card in cards]
                        if len(ids) < 4 or len(ids) != len(set(ids)) or any(pairs.count(pair) != 2 for pair in pairs):
                            raise ValueError(f'{key}: invalid memory pairs')
                    elif 'distribution' in stage:
                        slots = stage['distribution']
                        if set(slots) != {'left', 'right'} or not all(1 <= n <= 6 for n in slots.values()) or not sum(slots.values()) <= stage.get('supply', 0) <= 10:
                            raise ValueError(f'{key}: invalid distribution task')
                    elif 'quantity' in stage:
                        quantity, supply = stage['quantity'], stage.get('supply', 0)
                        if not 1 <= quantity <= supply <= 10:
                            raise ValueError(f'{key}: invalid quantity task')
                    else:
                        cards = [card['id'] for card in stage.get('cards', ())]
                        reference = stage.get('reference', [])
                        if isinstance(reference, str):
                            reference = [reference]
                        if (len(cards) != len(set(cards)) or stage.get('answer') not in cards
                                or not set(reference) <= set(cards) or not set(stage.get('sequence', [])) <= set(cards)):
                            raise ValueError(f'{key}: invalid minigame cards')
                level['mini_game'] = entry
        data['minigames'] = prototypes
    pilot_file = content / 'recognition-pilot.json'
    if pilot_file.is_file():
        levels = {level['level_id']: level for subject in data['subjects'].values() for level in subject['levels']}
        for key, pilot in read_json(pilot_file).items():
            level = levels.get(key)
            if not level or pilot.get('mode') not in ('always', 'on_hint', 'none', 'off'):
                raise ValueError(f'Invalid recognition pilot: {key}')
            if choices := pilot.get('choices'):
                ids = {item['id'] for item in level['scene_objects']}
                condition = level['success_condition']
                target = condition.get('placed_object_id') or condition.get('selected_id')
                if len(choices) < 2 or len(set(choices)) != len(choices) or not set(choices) <= ids or target not in choices:
                    raise ValueError(f'Invalid recognition choices: {key}')
            if stage := pilot.get('intro_stage'):
                condition = level['success_condition']
                if (not condition.get('stages') or len(set(stage['choices'])) != 2 or len(stage['order']) != 1
                        or stage['order'][0] not in stage['choices'] or not stage['prompt']):
                    raise ValueError(f'Invalid recognition stage: {key}')
                condition['stages'].insert(0, {**stage, 'recognition': True})
            level['recognition'] = {k: v for k, v in pilot.items() if k != 'intro_stage'}
    if scope := data.get('delivery_scope'):
        count = sum(len(s['levels']) for s in data['subjects'].values())
        playable = sum(bool(l.get('battle_lesson')) for s in data['subjects'].values() for l in s['levels'])
        scope.update(configured_levels_in_file=count, playable_prototype_levels=playable,
                     remaining_levels_to_author=scope['planned_total_levels']-playable)
    return data


def art_references(course):
    """Enumerate exactly what the two renderers may request, including preview levels."""
    if image := course['brand'].get('welcome_image'):
        yield 'direct', image
    for scene in course.get('book_scenes', {}).values():
        yield 'direct', scene['image']
    for subject in course['subjects'].values():
        for level in subject['levels']:
            activity = level.get('scene_activity', {})
            for image in activity.get('pictures', {}).values():
                yield 'direct', image
            for field in ('touch_image', 'picture_notice'):
                if image := activity.get(field):
                    yield 'direct', image
            mini = level.get('mini_game', {})
            if backdrop := mini.get('backdrop'):
                yield 'direct', backdrop
            for stage in mini.get('stages', ()):
                for card in stage.get('cards', ()):
                    if picture := card.get('picture'):
                        yield 'direct', picture
    for game in course.get('minigames', {}).values():
        for theme, skin in game['themes'].items():
            if theme not in course['theme_packs']:
                continue
            if backdrop := skin.get('scene'):
                yield 'scenes', backdrop
            for field in ('target', 'piece'):
                if texture := skin.get(field):
                    yield 'direct', texture
    for pack in course['theme_packs'].values():
        style = pack['presentation']
        if vehicle := style['cargo'].get('vehicle_item'):
            yield 'items', vehicle
        for entry in [style['boss'], *style['rewards']]:
            if entry.get('item'):
                yield 'items', entry['item']
            elif entry.get('image'):
                yield 'direct', entry['image']
        for subject in course['subjects'].values():
            track = style['tracks'][subject['subject_id']]
            for level in subject['levels']:
                activity = level.get('scene_activity', {})
                if activity.get('backdrop') and not track.get('scene'):
                    yield 'scenes', activity['backdrop']
                if backdrop := activity.get('transfer', {}).get('backdrop'):
                    yield 'scenes', backdrop
            yield 'scenes', (track.get('map') or style['map'])['image']
            if track.get('scene'):
                yield 'scenes', track['scene']
            else:
                for level in subject['levels']:
                    yield 'scenes', level['scene_slot']
            actor = track['actor']
            if course.get('books') and actor.get('reading_image'):
                yield 'direct', actor['reading_image']
            enemy = track.get('enemy') or style['enemy']
            for figure, moves in [(actor, ('ready', 'guard', 'cast')), (enemy, ('ready', 'recoil', 'counter'))]:
                for field, group in [('image','direct'), ('portrait','direct'), ('home_portrait','direct'), ('idle','heroes'), ('item','items')]:
                    if figure.get(field):
                        yield group, figure[field]
                if figure.get('combat'):
                    for move in moves:
                        yield 'direct', f"{figure['combat']}-{move}.webp"


def prepare_art(release, course, output, package):
    index = {'scenes': {}, 'heroes': {}, 'items': {}}
    sources = {}
    aliases = {}
    with ExitStack() as stack:
        for source in release['art_sources']:
            prefix = PurePosixPath(source.get('prefix', ''))
            members = {}
            for filename in source['archives']:
                archive = stack.enter_context(ZipFile(ROOT / relative_path(filename)))
                for entry in archive.infolist():
                    if entry.is_dir():
                        continue
                    rel = relative_path(str(PurePosixPath(entry.filename).relative_to(prefix)))
                    if rel in members:
                        raise ValueError(f'Duplicate archive member {rel}')
                    members[rel] = (archive, entry)
            for spec in source['indexes']:
                archive, member = members[relative_path(spec['file'])]
                rows = json.loads(archive.read(member))
                for row in rows[spec['list']] if 'list' in spec else rows:
                    rel = relative_path(str(PurePosixPath(row['path']).relative_to(prefix)))
                    url = f'./assets/{rel}'
                    alias = (spec['group'], '_'.join(row[k] for k in spec['key']))
                    if alias in aliases or (url in sources and sources[url] != members[rel]):
                        raise ValueError(f'Conflicting art source: {alias}, {url}')
                    aliases[alias] = url
                    sources[url] = members[rel]
        for group, key in sorted(set(art_references(course))):
            url = key if key.startswith('./') else aliases.get((group, key))
            if not url and group == 'scenes':
                # The v3.1 course decorates scene IDs with a weather suffix.
                legacy = re.fullmatch(r'(scene_\d+)_\w+', key)
                if legacy:
                    url = aliases.get((group, legacy[1]))
            if not url:
                raise ValueError(f'Missing {group} art: {key}')
            if group != 'direct' and not key.startswith('./'):
                index[group][key] = url
            if url in sources:
                archive, entry = sources[url]
                write_if_changed(output / relative_path(url.removeprefix('./assets/')), archive.read(entry))
            elif url.startswith('./art/'):
                path = relative_path(url.removeprefix('./art/'))
                src = ROOT / 'game/art' / path
                if not src.is_file():
                    raise ValueError(f'Missing art file: {url}')
                if package:
                    write_if_changed(package / 'art' / path, src.read_bytes())
            else:
                raise ValueError(f'Unsupported or missing art file: {url}')
    return index


def game_page(brand, *, packaged):
    game = ROOT / 'game'
    entry = './src/app.js'
    module_map = ''
    if not packaged:
        # A cached importer can lazy-load a module long after the document loads.
        # Resolve each import to the content served by this build, including arena.js.
        imports = {}
        for folder in (game / 'src', game / 'vendor'):
            for path in sorted(folder.rglob('*.js')):
                url = './' + path.relative_to(game).as_posix()
                digest = hashlib.sha256(path.read_bytes()).hexdigest()[:16]
                imports[url] = f'{url}?v={digest}'
        entry = imports[entry]
        module_map = '<script type="importmap">' + json.dumps({'imports': imports}) + '</script>'
    title, _, subtitle = brand['title'].partition(' · ')
    welcome_title = html.escape(title) + (f'<span>{html.escape(subtitle)}</span>' if subtitle else '')
    image = brand.get('welcome_image')
    art = f'<img class="welcome-art" data-src="{html.escape(image, quote=True)}" alt="" decoding="async" />' if image else ''
    fields = {'title': html.escape(brand['title']), 'loading': html.escape(brand['loading']),
              'welcome_title': welcome_title, 'welcome_art': art, 'entry': entry, 'module_map': module_map}
    template = (game / 'index.template.html').read_text(encoding='utf-8')
    def version_style(match):
        url = match[1]
        digest = hashlib.sha256((game / url).read_bytes()).hexdigest()[:16]
        return f'href="{url}?v={digest}"'
    template = re.sub(r'href="(\./[^"?#]+\.css)"', version_style, template)
    return re.sub(r'{{(title|loading|welcome_title|welcome_art|entry|module_map)}}', lambda match: fields[match[1]], template)


def prepare_assets(output=OUTPUT, *, package=None):
    release = release_profile()
    course = prepare_course(release)
    content = ROOT / relative_path(release['content_dir'])
    course['books'], course['book_scenes'] = prepare_books(content, output, write_if_changed, course)
    voices = content / 'voice'
    for key, pack in course['theme_packs'].items():
        manifest = voices / relative_path(f'{key}.json')
        if manifest.is_file():
            clips = read_json(manifest)
            for lines in clips.values():
                for text, name in lines.items():
                    path = relative_path(key) / relative_path(name)
                    write_if_changed(output / 'voice' / path, (voices / path).read_bytes())
                    lines[text] = f'./assets/voice/{path}'
            pack['voice_clips'] = clips
    # The optional speaker keeps the previous shared recording sheet usable.
    speakers = {track['actor'].get('voice_id') for pack in course['theme_packs'].values()
                for track in pack['presentation']['tracks'].values()}
    recordings = {}
    for take in sorted((voices / 'recordings').glob('game-*.mp3')):
        match = re.fullmatch(r'game-(?:([a-z][a-z0-9_]*)-)?(?:zh-CN|en-US)-[0-9a-f]{16}\.mp3', take.name)
        if not match or (match[1] and match[1] not in speakers):
            continue
        audio = take.read_bytes()
        name = f'{take.stem}-{hashlib.sha256(audio).hexdigest()[:16]}.mp3'
        write_if_changed(output / 'voice' / 'recordings' / name, audio)
        recordings[take.name] = f'./assets/voice/recordings/{name}'
    if recordings:
        course['game_recordings'] = recordings
    narration = {}
    for archive in sorted((voices / 'course').glob('*.zip')):
        with ZipFile(archive) as bank:
            for entry in bank.infolist():
                name = entry.filename
                if not re.fullmatch(r'game-(?:zh-CN|en-US)-[0-9a-f]{16}\.mp3', name) or name in narration:
                    raise ValueError(f'Invalid or duplicate course recording: {name}')
                audio = bank.read(entry)
                filename = f'{name[:-4]}-{hashlib.sha256(audio).hexdigest()[:16]}.mp3'
                write_if_changed(output / 'voice' / 'course' / filename, audio)
                narration[name] = f'./assets/voice/course/{filename}'
    if narration:
        course['course_narration'] = narration
    index = prepare_art(release, course, output, package)
    for name, data in [('art-index.json', index), ('levels.json', course)]:
        write_if_changed(output / name, json.dumps(data, ensure_ascii=False).encode())
    if package or output == OUTPUT:
        page = game_page(release['brand'], packaged=package is not None)
        write_if_changed((package or OUTPUT.parent) / 'index.html', page.encode())
    print(f"已准备 {release['application']['appName']}，包含 {len(course['theme_packs'])} 个主题")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--output', type=Path, default=OUTPUT)
    group.add_argument('--package', type=Path)
    args = parser.parse_args()
    prepare_assets(args.package / 'assets' if args.package else args.output, package=args.package)
