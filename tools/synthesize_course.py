"""Render shared offline course recordings with MeloTTS Mandarin and Piper English."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata
from zipfile import ZipFile, ZipInfo

import numpy as np
import sherpa_onnx

ROMAN = re.compile(r'[a-zA-Zāáǎàōóǒòēéěèīíǐìūúǔùǖǘǚǜü]+')
TONES = '\u0304\u0301\u030c\u0300'
# A consonant on its own uses the familiar classroom pronunciation. The lexicon
# supplies Mandarin phones for written pinyin, including tones with no common homophone.
SOUNDS = dict(zip('b p m f d t n l g k h j q x zh ch sh r z c s y w'.split(),
                  'bo po mo fo de te ne le ge ke he ji qi xi zhi chi shi ri zi ci si yi wu'.split()))
SOUNDS.update({'i': 'yi', 'u': 'wu', 'v': 'yu', 'ie': 'ye', 've': 'yue', 'in': 'yin',
               'ing': 'ying', 'ian': 'yan', 'iang': 'yang', 'iu': 'you', 'ui': 'wei',
               'un': 'wen', 'vn': 'yun', 'ong': 'weng'})


def pronunciation(word):
    marks = unicodedata.normalize('NFD', word.lower().replace('ü', 'v'))
    tone = next((TONES.index(c) + 1 for c in marks if c in TONES), 1)
    base = ''.join(c for c in marks if c not in TONES).replace('u\u0308', 'v')
    if base == 'le' and not any(c in TONES for c in marks):
        tone = 5
    syllable = SOUNDS.get(base, base)
    onset = re.match(r'zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw]', syllable)
    initial = onset[0] if onset else {'a': 'AA', 'e': 'EE', 'o': 'OO'}[syllable[0]]
    final = syllable[len(onset[0]):] if onset else syllable
    if initial in ('j', 'q', 'x', 'y') and final.startswith('u'):
        final = 'v' + final[1:]
    if final == 'i' and initial in ('zh', 'ch', 'sh', 'r'):
        final = 'ir'
    elif final == 'i' and initial in ('z', 'c', 's'):
        final = 'i0'
    elif initial == 'y':
        final = {'an': 'En', 'e': 'E'}.get(final, final)
    token = 'baypinyin' + base + ('flat', 'rising', 'low', 'falling', 'neutral')[tone - 1]
    return token, f'{initial} {final} {tone} {tone}'


def start_worker(model, english_model, lexicon, ffmpeg, cache, threads):
    global mandarin, english, encoder, directory
    encoder, directory = ffmpeg, cache
    if model:
        vits = sherpa_onnx.OfflineTtsVitsModelConfig(model=str(model / 'model.onnx'),
            lexicon=str(lexicon), tokens=str(model / 'tokens.txt'))
        config = sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=vits, num_threads=threads),
            rule_fsts=','.join(str(model / f) for f in ('phone.fst', 'date.fst', 'number.fst', 'new_heteronym.fst')))
        if not config.validate():
            raise ValueError(f'Invalid bilingual MeloTTS model in {model}')
        mandarin = sherpa_onnx.OfflineTts(config)
    if english_model:
        from piper import PiperVoice
        english = PiperVoice.load(next(english_model.glob('*.onnx')))


def synthesize(lang, words, speed):
    if lang == 'en-US':
        from piper import SynthesisConfig
        chunks = list(english.synthesize(words, SynthesisConfig(length_scale=1 / speed)))
        samples = np.frombuffer(b''.join(c.audio_int16_bytes for c in chunks), dtype=np.int16)
        return samples.astype(np.float32) / 32768, english.config.sample_rate
    take = mandarin.generate(words, sid=0, speed=speed)
    return np.asarray(take.samples, dtype=np.float32), take.sample_rate


def record(row):
    name, lang, words = row
    speed = 0.84 if len(words.strip(' .。')) <= 6 or words.startswith('跟我读，') else 0.94
    for attempt in range(3):
        pcm, sr = synthesize(lang, words, speed - attempt * 0.05)
        peak = np.abs(pcm).max(initial=0)
        audible = np.flatnonzero(np.abs(pcm) > max(0.0003, peak * 0.015))
        if peak > 0.003 and audible.size and audible[-1] - audible[0] >= sr * 0.10:
            break
    else:
        return f'Inaudible recording {name}: {words}'
    pcm = pcm[max(0, audible[0] - sr // 20):audible[-1] + sr // 8]
    pcm *= 0.84 / peak
    target = directory / name
    partial = target.with_suffix('.part')
    subprocess.run([encoder, '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1',
                    '-i', 'pipe:0', '-ar', '24000', '-codec:a', 'libmp3lame', '-b:a', '40k',
                    '-map_metadata', '-1', '-f', 'mp3', str(partial)], input=pcm.tobytes(), check=True)
    partial.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('script', type=Path)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--english-model', type=Path, help='Directory containing the Piper ONNX model and .onnx.json file')
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'content/voice/course')
    parser.add_argument('--ffmpeg', default='ffmpeg')
    parser.add_argument('--jobs', type=int, default=3)
    parser.add_argument('--threads', type=int, default=2)
    args = parser.parse_args()
    rows = json.loads(args.script.read_bytes())['game']
    lines, pronunciations, groups = {}, {}, {}
    for row in rows:
        if row['status'] in ('已导入录音', '通用录音', '已有录音'):
            continue
        name = row['sharedFile']
        if name in lines:
            continue
        if not re.fullmatch(r'game-(?:zh-CN|en-US)-[0-9a-f]{16}\.mp3', name):
            raise ValueError(name)
        words = row['text']
        if row['area'] == '拼音' and row['lang'] == 'zh-CN':
            # A spoken lead-in gives the model and child time to articulate an
            # isolated syllable. Keep the original cue key for imported takes.
            if re.fullmatch(r'[\u3400-\u9fff]', words) or ROMAN.fullmatch(words):
                words = f'跟我读，{words}。'
            def reading(match):
                token, phones = pronunciation(match[0])
                pronunciations[token] = phones
                return ' ' + token + ' '
            words = ROMAN.sub(reading, words)
        # The bilingual model's English lexicon is lowercase. A terminal pause
        # gives isolated teaching words and syllables their complete final sound.
        words = re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', words).lower()
        words = words.translate(str.maketrans({'＋': '加', '+': '加', '×': '乘', '÷': '除以', '＝': '等于', '=': '等于', '−': '减',
            '「': '', '」': '', '“': '', '”': '', '：': '，'})).strip()
        if not re.search(r'[.!?。！？]$', words):
            words += '.' if row['lang'] == 'en-US' else '。'
        lines[name] = (row['lang'], words)
        group = row['source'].split('-')[0]
        if not re.fullmatch(r'[A-Z]+', group):
            raise ValueError(group)
        groups.setdefault(group, []).append(name)
    args.cache.mkdir(parents=True, exist_ok=True)
    lexicon = args.cache / 'lexicon.txt'
    with lexicon.open('wb') as out:
        out.write((args.model / 'lexicon.txt').read_bytes())
        out.write(('\n' + '\n'.join(f'{word} {phones}' for word, phones in sorted(pronunciations.items())) + '\n').encode())
    todo = [(name, lang, words) for name, (lang, words) in lines.items() if not (args.cache / name).is_file()]
    languages = {lang for _, lang, _ in todo}
    if 'en-US' in languages and not args.english_model:
        parser.error('Provide --english-model to record English lines')
    print(f'{len(lines)} lines, {len(todo)} to render', flush=True)
    with ProcessPoolExecutor(max_workers=args.jobs, initializer=start_worker,
            initargs=(args.model if 'zh-CN' in languages else None, args.english_model if 'en-US' in languages else None,
                      lexicon, args.ffmpeg, args.cache, args.threads)) as pool:
        failures = []
        for i, failure in enumerate(pool.map(record, todo), 1):
            if failure:
                failures.append(failure)
            if i % 200 == 0:
                print(f'{i}/{len(todo)}', flush=True)
        if failures:
            raise SystemExit('\n'.join(failures))
    args.output.mkdir(parents=True, exist_ok=True)
    for group, names in groups.items():
        with tempfile.NamedTemporaryFile(dir=args.output, delete=False) as tmp:
            temp = Path(tmp.name)
        try:
            with ZipFile(temp, 'w') as z:
                for name in sorted(names):
                    z.writestr(ZipInfo(name), (args.cache / name).read_bytes())
            os.replace(temp, args.output / f'{group}.zip')
        finally:
            temp.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
