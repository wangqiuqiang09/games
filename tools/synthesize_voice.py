"""Render one story pack's narration locally using Piper models and FFmpeg."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile

from picture_books import recording_name
from piper import PiperVoice, SynthesisConfig


def spoken_parts(text, language):
    if language != 'zh-CN':
        yield language, text
        return
    # Read the missing-word box aloud and pronounce the Mandarin teaching vowel.
    text = text.replace('□', '空格')
    text = re.sub(r'\ba\b', '啊', text)
    for part in re.split(r'([A-Za-z]+)', text):
        if part.strip() and any(ch.isalnum() for ch in part):
            yield ('en-US' if part.isascii() and part.isalpha() else language), part


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--book', action='store_true', help='Read narration directly from picture book pages')
    parser.add_argument('--model', action='append', required=True, metavar='LANG=MODEL.onnx')
    args = parser.parse_args()
    voices = {lang: PiperVoice.load(path) for lang, path in (item.split('=', 1) for item in args.model)}
    output = args.manifest.with_suffix('')
    output.mkdir(exist_ok=True)
    config = SynthesisConfig(length_scale=1.08)
    lines_by_lang = json.loads(args.manifest.read_text())
    if args.book:
        pages = lines_by_lang['pages']
        lines_by_lang = {lang: {p['text'][lang]: recording_name(lang, p['text'][lang]) for p in pages}
                         for lang in ('zh-CN', 'en-US')}
    for lang, lines in lines_by_lang.items():
        for text, name in lines.items():
            if Path(name).name != name or not name.endswith('.mp3'):
                raise ValueError(name)
            pcm = bytearray()
            for part_lang, part in spoken_parts(text, lang):
                voice = voices[part_lang]
                for chunk in voice.synthesize(part, config):
                    if chunk.sample_rate != 22050 or chunk.sample_channels != 1:
                        raise ValueError('Expected a 22050 Hz mono voice model')
                    pcm.extend(chunk.audio_int16_bytes)
            if not pcm:
                raise ValueError(f'No audio for {text}')
            with tempfile.NamedTemporaryFile(dir=output, suffix='.mp3') as tmp:
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', '22050',
                                '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', '64k',
                                '-f', 'mp3', tmp.name], input=pcm, check=True)
                (output / name).write_bytes(Path(tmp.name).read_bytes())


if __name__ == '__main__':
    main()
