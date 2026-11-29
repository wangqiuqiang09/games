"""Record an exported game script with its cast, ready for offline playback."""
import argparse
from array import array
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from threading import local
from time import sleep

import requests

VOICE_DIR = Path(__file__).resolve().parents[1] / 'content' / 'voice'
MODEL = 's2.1-pro-free'
clients = local()
MOODS = {'gentle': 'reassuring', 'celebrate': 'happy', 'wonder': 'curious',
         'welcome': 'friendly', 'anticipation': 'excited', 'encourage': 'encouraging',
         'ask': 'curious', 'count': 'clear and steady', 'model': 'clear and unhurried'}


def directed_text(row, actor):
    text = row['text']
    if row['lang'] == 'zh-CN':
        # The speaker label is printed on some legacy scripts. It is never a spoken word.
        text = text.removeprefix(row['role'] + '：')
        if row['area'] == '拼音':
            text = re.sub(r'(?<![a-zA-Z])[aā](?![a-zA-Z])', '啊', text)
        if re.fullmatch(r'[0-9]', text):
            number = '零一二三四五六七八九'[int(text)]
            text = f'{number}，数到{number}了。'
    return f"[{MOODS.get(row['mood'], actor['guide'])}] {text}"


def fetch_audio(row, actor, key):
    body = {'text': directed_text(row, actor), 'reference_id': actor['reference_id'],
            'format': 'mp3', 'mp3_bitrate': 128}
    if not hasattr(clients, 'session'):
        clients.session = requests.Session()
        clients.session.headers.update({'Authorization': f'Bearer {key}', 'model': MODEL})
    for attempt in range(6):
        delay = min(2 ** attempt, 16)
        try:
            with clients.session.post('https://api.fish.audio/v1/tts', json=body, timeout=(12, 65),
                                      allow_redirects=False) as reply:
                if reply.status_code == 200:
                    if reply.headers.get('Content-Type', '').split(';')[0] not in ('audio/mpeg', 'audio/mp3'):
                        raise ValueError('Fish Audio did not return an MP3')
                    return reply.content
                if reply.status_code not in (408, 429, 500, 502, 503, 504):
                    raise RuntimeError(f'Fish Audio HTTP {reply.status_code} ({row["file"]})')
                reason = f'HTTP {reply.status_code}'
                retry_after = reply.headers.get('Retry-After', '')
                if retry_after.isdigit():
                    delay = max(delay, int(retry_after))
        except (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError) as error:
            reason = type(error).__name__
        if attempt == 5:
            raise OSError(f'Fish Audio {reason}')
        sleep(delay)


def validate_audio(data, ffmpeg, words):
    # Decode the complete response. A media header or an HTTP 200 alone cannot establish a usable take.
    pcm = subprocess.run([ffmpeg, '-nostdin', '-v', 'error', '-xerror', '-f', 'mp3', '-i', 'pipe:0',
                          '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'], input=data,
                         stdout=subprocess.PIPE, check=True).stdout
    samples = array('h')
    samples.frombytes(pcm)
    if len(samples) / 8000 > max(2.8, 1.5 + len(words) * 0.55):
        raise ValueError('Take is too long for the line; check it before importing')
    if len(samples) < 800 or max(map(abs, samples), default=0) < 128:
        raise ValueError('Empty or inaudible take')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('script', type=Path, help='Output of tools/recording_script.mjs')
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument('--level', action='append', help='Record this level (repeatable). Default: scenes and book greetings')
    scope.add_argument('--greetings', action='store_true', help='Record only the built-in bilingual character greetings')
    parser.add_argument('--voice', action='append', help='Record just this voice_id (repeatable)')
    parser.add_argument('--jobs', type=int, choices=range(1, 6), default=2)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    args = parser.parse_args()
    cast = json.loads((VOICE_DIR / 'fish-cast.json').read_bytes())
    script = json.loads(args.script.read_bytes())
    output = VOICE_DIR / 'recordings'
    output.mkdir(parents=True, exist_ok=True)
    levels = set(args.level or [])
    rows = []
    if not args.greetings:
        rows = [r for r in script['game'] if levels.intersection(r['levelIds']) or (not levels and r['sceneIds'])]
    if not levels:
        rows.extend(script.get('greetings', []))
    chosen = [r for r in rows if r.get('voice') in cast and (not args.voice or r['voice'] in args.voice)]
    if not chosen:
        parser.error('No matching lines for this cast and level selection')
    for r in chosen:
        if not re.fullmatch(r'game-[a-z][a-z0-9_]*-(?:zh-CN|en-US)-[0-9a-f]{16}\.mp3', r['file']):
            parser.error('Invalid recording filename')
    todo = [r for r in chosen if not (output / r['file']).is_file()]
    print(f'{len(chosen)} cast lines, {len(todo)} to record', flush=True)
    if not todo:
        return
    key = os.environ.get('FISH_AUDIO_API_KEY', '').strip()
    if not key or not shutil.which(args.ffmpeg):
        parser.error('Set FISH_AUDIO_API_KEY and provide FFmpeg on PATH or with --ffmpeg')

    def record(row):
        target = output / row['file']
        data = fetch_audio(row, cast[row['voice']], key)
        validate_audio(data, args.ffmpeg, row['text'])
        out = tempfile.NamedTemporaryFile(dir=output, suffix='.part', delete=False)
        tmp = Path(out.name)
        try:
            with out:
                out.write(data)
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
        print(f'{row["role"]} {row["source"]} {row["file"]}', flush=True)

    pool = ThreadPoolExecutor(max_workers=args.jobs)
    failed = []
    try:
        pending = {pool.submit(record, row): row for row in todo}
        for task in as_completed(pending):
            try:
                task.result()
            except (OSError, ValueError, subprocess.CalledProcessError) as error:
                name = pending[task]['file']
                failed.append(name)
                print(f'{name}: {error}', flush=True)
    finally:
        pool.shutdown(wait=True, cancel_futures=True)
    if failed:
        raise SystemExit(f'{len(failed)} unfinished takes. Rerun to resume.')


if __name__ == '__main__':
    main()
