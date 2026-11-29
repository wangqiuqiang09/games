"""Compile book text, encouragement and complete spoken lines for the offline reader."""
import hashlib
import itertools
import json
import re
from zipfile import ZipFile

LANGUAGES = ('zh-CN', 'en-US')
ROLE_NAMES = {'zh-CN': {'hero': '小队长', 'buddy': '小伙伴'},
              'en-US': {'hero': 'our explorer', 'buddy': 'our friend'}}
GREETING = {'zh-CN': '你好呀，我是{{hero}}！一起来读故事吧。',
            'en-US': 'Hi, I’m {{hero}}! Let’s read a story together.'}
ROLE = re.compile(r'\{\{(hero|buddy)\}\}')
ENDING = re.compile(r'[。！？.!?][」”’"]*$')


def recording_name(language, words):
    return f'{language}-{hashlib.sha256(words.encode()).hexdigest()[:16]}.mp3'


def sentence(text, lang):
    text = text.strip()
    return text if ENDING.search(text) else text + ('。' if lang == 'zh-CN' else '.')


def lower_verb(text):
    return text if text.startswith(('I ', 'I’', 'I\'')) else text[:1].lower() + text[1:]


def spoken_parts(book, page, lang):
    zh = lang == 'zh-CN'
    lines = []
    if page['kind'] == 'cover':
        title = book['title'][lang]
        lines.append(f'今天的故事叫《{title}》。' if zh else f'Today’s story is {title}.')
    lines.append(page['text'][lang])
    if 'prompt' in page and not (page['kind'] == 'number' and lines[-1].endswith(('？', '?'))):
        lines.append(page['prompt'][lang])
    if page['kind'] in ('habit', 'steps'):
        a, b, c = [opt[lang].strip().rstrip('。！？.!?') for opt in page['options']]
        if page['kind'] == 'habit':
            lines.append(f'是{a}，{b}，还是{c}呢？' if zh else
                         f'Shall I {lower_verb(a)}, {lower_verb(b)}, or {lower_verb(c)}?')
        elif zh:
            lines.append(f'先{a.removeprefix("先")}，接着{b.removeprefix("再")}。最后，{c.removeprefix("最后").lstrip("，")}。')
        else:
            lines.append(f'First, {lower_verb(a)}. Next, {lower_verb(b)}. Finally, {lower_verb(c)}.')
    parts = []
    for line in lines:
        line = sentence(line, lang)
        # Names stay inside the same performance as the surrounding words. Split a
        # named paragraph only at sentence boundaries so adjacent prose is shared.
        if ROLE.search(line):
            parts.extend(s.strip() for s in re.split(r'(?<=[。！？!?])(?=[^”」’])|(?<=\.)\s+', line) if s.strip())
        else:
            parts.append(line)
    if page['kind'] == 'home':
        return parts  # The family activity can be read again after the crystal is lit.
    passages = []
    separator = '' if zh else ' '
    for part in parts:
        if passages and not ROLE.search(part) and not ROLE.search(passages[-1]):
            passages[-1] += separator + part
        else:
            passages.append(part)
    return passages


def load_books(directory):
    books = []
    for collection in ('adventures', 'life'):
        path = directory / f'{collection}.json'
        if path.exists():
            books.extend(dict(book, collection=collection) for book in json.loads(path.read_bytes()))
    return books


def cast_pairs(course, lang):
    for theme in course['theme_packs'].values():
        names = []
        for subject in course['subjects'].values():
            actor = theme['presentation']['tracks'][subject['subject_id']]['actor']
            hero = theme['heroes'][subject['default_hero_slot']]
            name = actor.get('short_name') or hero['name']
            names.append(actor.get('reading_english', name) if lang == 'en-US' else name)
        pairs = itertools.permutations(names, 2) if len(names) > 1 else itertools.product(names, repeat=2)
        for hero, buddy in pairs:
            yield {'hero': hero, 'buddy': buddy}
        for name in names:
            yield {'hero': name, 'buddy': ROLE_NAMES[lang]['buddy']}
            yield {'hero': ROLE_NAMES[lang]['hero'], 'buddy': name}


PAGE_DELIVERY = {
    'cover': 'welcome', 'word': 'story', 'number': 'story', 'habit': 'story', 'steps': 'guide',
    'rotate': 'guide', 'charge': 'anticipation', 'badge': 'reflect', 'home': 'guide',
}


def voice_script(books, feedback, course, lang):
    """Associate every published line with its dramatic purpose, including cast variants."""
    required, named = {}, {}
    templates = {GREETING[lang]: 'welcome', GREETING[lang].replace('{{hero}}', '{{buddy}}'): 'welcome'}
    for book in books:
        for page in book['pages']:
            direction = page.get('delivery', PAGE_DELIVERY[page['kind']])
            if page['kind'] == 'habit' and book['category'] in ('safety', 'health', 'social'):
                direction = page.get('delivery', 'gentle')
            page['delivery'] = direction
            parts = spoken_parts(book, page, lang)
            page.setdefault('narration', {})[lang] = parts
            for part in parts:
                templates.setdefault(part, direction)
    casts = list(cast_pairs(course, lang))
    for tmpl, direction in templates.items():
        required[ROLE.sub(lambda m: ROLE_NAMES[lang][m[1]], tmpl)] = direction
        if ROLE.search(tmpl):
            for cast in casts:
                named[ROLE.sub(lambda m: cast[m[1]], tmpl)] = direction
    joiner = '' if lang == 'zh-CN' else ' '
    for key, cue in feedback.items():
        direction = {'earned': 'celebrate', 'hint': 'gentle', 'progress': 'encourage'}[cue['tone']]
        if key in ('light4', 'turnLast'):
            direction = 'anticipation'
        line = joiner.join(cue[lang])
        if '{' not in line:
            required[line] = direction
            continue
        for book in books:
            for page in book['pages']:
                if page['kind'] == cue['kind']:
                    answer = page['options'][page['answer']]
                    text = line.format(answer=answer[lang] if isinstance(answer, dict) else answer,
                                       prompt=page['prompt'][lang])
                    required[text] = direction
    return required, {text: mood for text, mood in named.items() if text not in required}


def prepare_books(content, output, write, course):
    directory = content / 'books'
    books = load_books(directory)
    if not books:
        return [], {}
    scenes = json.loads((directory / 'scenes.json').read_bytes())
    feedback = json.loads((directory / 'feedback.json').read_bytes())
    if len({book['id'] for book in books}) != len(books):
        raise ValueError('Picture book IDs must be unique across both collections')
    for book in books:
        for page in book['pages']:
            if page['scene'] not in scenes:
                raise ValueError(f"{book['id']}: missing scene {page['scene']}")
    voices = {}
    for lang in LANGUAGES:
        required, named = voice_script(books, feedback, course, lang)
        voices[lang] = {}
        with ZipFile(directory / f'{lang}.zip') as recordings:
            for text in sorted(required | named):
                member = recording_name(lang, text)
                take = content / 'voice' / 'recordings' / member
                if take.is_file():
                    audio = take.read_bytes()
                elif text in named and member not in recordings.NameToInfo:
                    continue  # A new theme can use the device voice or the neutral performance.
                else:
                    audio = recordings.read(member)
                filename = f'{lang}-{hashlib.sha256(audio).hexdigest()[:16]}.mp3'
                write(output / 'books' / filename, audio)
                voices[lang][text] = f'./assets/books/{filename}'
    course['book_narrator'] = {'voices': voices, 'roles': ROLE_NAMES, 'greeting': GREETING, 'feedback': feedback}
    return books, scenes
