"""Record bilingual picture books locally with the Kokoro Mandarin and English voices."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile

from misaki.zh import ZHG2P
import numpy as np
import onnxruntime as ort
import sherpa_onnx

from picture_books import recording_name


def mandarin_narrator(model):
    # Misaki applies tone sandhi and chooses readings in context (长耳朵 / 长大).
    pronounce = ZHG2P(version='1.1')
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(model / 'model.onnx'), options, providers=['CPUExecutionProvider'])
    metadata = session.get_modelmeta().custom_metadata_map
    sample_rate = int(metadata['sample_rate'])
    speakers = metadata['speaker_names'].split(',')
    shape = tuple(map(int, metadata['style_dim'].split(',')))
    voices = np.memmap(model / 'voices.bin', dtype='<f4', mode='r').reshape(len(speakers), *shape)
    voice = voices[speakers.index('zf_001')]
    tokens = {symbol: int(index) for symbol, index in
              (line.rsplit(' ', 1) for line in (model / 'tokens.txt').read_text().splitlines())}
    pause = np.zeros(round(sample_rate * 0.23), dtype=np.float32)

    def speak(text):
        chunks = []
        for sentence in re.findall(r'[^。！？]+[。！？]?', text):
            phones, _ = pronounce(sentence)
            if not phones or len(phones) >= len(voice) or any(phone not in tokens for phone in phones):
                raise ValueError(f'Cannot pronounce Mandarin sentence: {sentence}')
            ids = [tokens[phone] for phone in phones]
            wave, *_ = session.run(None, {
                'tokens': np.array([[0, *ids, 0]], dtype=np.int64),
                'style': voice[len(ids)],
                'speed': np.array([0.94], dtype=np.float32),
            })
            if chunks:
                chunks.append(pause)
            chunks.append(wave.reshape(-1))
        return np.concatenate(chunks), sample_rate

    return speak


def english_narrator(model):
    config = sherpa_onnx.OfflineTtsKokoroModelConfig(
        model=str(model / 'model.onnx'), voices=str(model / 'voices.bin'), tokens=str(model / 'tokens.txt'),
        data_dir=str(model / 'espeak-ng-data'), dict_dir=str(model / 'dict'),
        lexicon=','.join(str(model / name) for name in ('lexicon-us-en.txt', 'lexicon-zh.txt')))
    engine = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(kokoro=config, num_threads=3), silence_scale=0.85))

    def speak(text):
        audio = engine.generate(text, sid=3, speed=0.92)  # af_heart in v1.0
        return np.asarray(audio.samples, dtype='<f4'), audio.sample_rate

    return speak


def save_mp3(samples, sample_rate, destination):
    if not len(samples) or not np.isfinite(samples).all() or not samples.any():
        raise ValueError(f'Empty narration for {destination}')
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        clip = Path(tmp) / destination.name
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sample_rate),
                        '-ac', '1', '-i', 'pipe:0', '-af', 'loudnorm=I=-18:TP=-2:LRA=8',
                        '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', str(clip)],
                       input=samples.tobytes(), check=True)
        clip.replace(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model-root', required=True, type=Path)
    parser.add_argument('books', nargs='+', type=Path)
    args = parser.parse_args()
    narrators = {'zh-CN': mandarin_narrator(args.model_root / 'kokoro-multi-lang-v1_1'),
                 'en-US': english_narrator(args.model_root / 'kokoro-multi-lang-v1_0')}
    for book in args.books:
        output = book.with_suffix('')
        output.mkdir(exist_ok=True)
        for page in json.loads(book.read_bytes())['pages']:
            for language, speak in narrators.items():
                text = page['text'][language]
                samples, sample_rate = speak(text)
                save_mp3(samples, sample_rate, output / recording_name(language, text))
        print(book.stem, flush=True)


if __name__ == '__main__':
    main()
