"""Compile optional illustrated stories and their locally recorded narration."""
import hashlib
import json
import re


def recording_name(language, text):
    digest = hashlib.sha256(text.encode()).hexdigest()[:16]
    return f'{language}-{digest}.mp3'


def prepare_books(content, output, write):
    books = []
    for path in sorted((content / 'books').glob('*.json')):
        book = json.loads(path.read_bytes())
        key = book['id']
        if not re.fullmatch('[a-z0-9-]+', key) or key != path.stem or not book['pages']:
            raise ValueError(f'Invalid picture book: {path}')
        for page in book['pages']:
            if page['speaker'] not in page['cast'] or not set(page['cast']) <= book['cast'].keys():
                raise ValueError(f'{key}: page uses an undefined actor')
            page['audio'] = {}
            for lang in ('zh-CN', 'en-US'):
                name = recording_name(lang, page['text'][lang])
                audio = (path.with_suffix('') / name).read_bytes()
                # A new performance of unchanged words needs its own playback URL.
                published = f'{lang}-{hashlib.sha256(audio).hexdigest()[:16]}.mp3'
                write(output / 'books' / key / published, audio)
                page['audio'][lang] = f'./assets/books/{key}/{published}'
        books.append(book)
    return sorted(books, key=lambda book: book['order'])
