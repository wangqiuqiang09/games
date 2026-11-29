"""Record the offline picture books with EmotiVoice's prompt-conditioned speech model."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
import hashlib
import inspect
from importlib.metadata import version
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZipInfo

from picture_books import LANGUAGES, load_books, recording_name, voice_script
from prepare_assets import ROOT, prepare_course, relative_path, release_profile

# Directions go only to the style encoder. The child hears the story words.
DIRECTIONS = {
    'welcome': '开心，笑着招呼小朋友，亲切地邀请他一起出发。',
    'story': '温暖，自然，在孩子身边轻声讲故事，有轻重，有起伏。',
    'wonder': '好奇，带一点惊讶和期待，像第一次发现了有趣的东西。',
    'gentle': '平静，温柔，声音轻柔，耐心地安慰。',
    'guide': '平静，亲切，像陪着孩子一起动手，一步一步说清楚。',
    'ask': '好奇，带着期待，轻轻地提问，留出思考的时间。',
    'reflect': '温和，安静，邀请孩子想一想，慢慢分享自己的发现。',
    'anticipation': '有一点惊喜，压低声音，满怀期待地等待最后一步。',
    'encourage': '开心，亲切，微笑着鼓励孩子再试一步。',
    'celebrate': '开心，惊喜，笑着称赞小朋友，充满喜悦。',
}
SPEAKERS = {'zh-CN': '8051', 'en-US': '92'}
GENERATOR = 'outputs/prompt_tts_open_source_joint/ckpt/g_00140000'
ENCODER = 'outputs/style_encoder/ckpt/checkpoint_163431'
BERT = 'pretrained/WangZeJun/simbert-base-chinese'
EN_PRONUNCIATIONS = {
    'tiga': 'T IY1 G AH0', 'geed': 'JH IY1 D', 'dingdong': 'D IH1 NG D AO2 NG',
    'pterosaur': 'T EH1 R AH0 S AO2 R', 'yoghurt': 'Y OW1 G ER0 T',
    'funfair': 'F AH1 N F EH2 R', 'wingtip': 'W IH1 NG T IH2 P',
    "stegosaurus's": 'S T EH2 G AH0 S AO1 R AH0 S IH0 Z',
}


def passages(text, mood):
    for match in re.finditer(r'[^。！？.!?]+(?:[。！？.!?]+[”’」》）"]*)?', text):
        line = match[0].strip()
        if not re.search(r'[\w\u4e00-\u9fff]', line):
            continue
        end = line.rstrip('”’」》）"')
        direction = mood
        if end.endswith(('？', '?')) and mood not in ('gentle', 'reflect'):
            direction = 'ask'
        elif mood == 'story' and end.endswith(('！', '!')):
            direction = 'wonder'
        yield line, direction


def fingerprints(upstream, models):
    recipe = repr((DIRECTIONS, SPEAKERS, EN_PRONUNCIATIONS)) + ''.join(inspect.getsource(v) for v in (passages, SpeechModel, record))
    digest = hashlib.sha256(recipe.encode())
    for file in [models / ENCODER, models / GENERATOR, models / BERT / 'config.json',
                 models / BERT / 'vocab.txt', upstream / 'config/joint/config.yaml',
                 upstream / 'data/youdao/text/tokenlist', upstream / 'data/youdao/text/speaker2',
                 upstream / 'frontend_cn.py', upstream / 'lexicon/librispeech-lexicon.txt',
                 *sorted((upstream / 'models').rglob('*.py'))]:
        with file.open('rb') as stream:
            digest.update(hashlib.file_digest(stream, 'sha256').digest())
    for package in ('torch', 'transformers', 'cmudict', 'jieba', 'pypinyin'):
        digest.update(version(package).encode())
    return digest.hexdigest()[:16]


class SpeechModel:
    def __init__(self, upstream, models, language, threads, directml_graph=None):
        import torch
        from transformers import BertConfig, BertModel, BertTokenizerFast
        from yacs.config import CfgNode
        sys.path.insert(0, str(upstream))
        from models.prompt_tts_modified.jets import JETSGenerator
        self.torch = torch
        self.language = language
        torch.set_num_threads(threads)
        if torch.get_num_interop_threads() != 1:
            torch.set_num_interop_threads(1)
        data = upstream / 'data/youdao/text'
        self.vocab = {token: i for i, token in enumerate((data / 'tokenlist').read_text().splitlines())}
        speakers = (data / 'speaker2').read_text().splitlines()
        self.speaker = torch.tensor([speakers.index(SPEAKERS[language])])
        config = CfgNode.load_cfg((upstream / 'config/joint/config.yaml').read_text())
        config.n_vocab, config.n_speaker = len(self.vocab), len(speakers)
        self.rate = config.sr
        self.generator = JETSGenerator(config).eval()
        weights = torch.load(models / GENERATOR, mmap=True, weights_only=True, map_location='cpu')
        self.generator.load_state_dict(weights['generator'])
        # Fold inference-time weight normalization into the fixed vocoder weights.
        from torch.nn.utils.parametrize import is_parametrized, remove_parametrizations
        for layer in list(self.generator.generator.modules()):
            if is_parametrized(layer, 'weight'):
                remove_parametrizations(layer, 'weight', leave_parametrized=True)
        self.gpu_vocoder = None
        if directml_graph:
            import onnxruntime as ort
            if not directml_graph.is_file():
                torch.onnx.export(self.generator.generator, torch.zeros(1, 80, 48), str(directml_graph), opset_version=17,
                                  input_names=['mel'], output_names=['wave'], dynamic_axes={'mel': {2: 'frames'}, 'wave': {2: 'samples'}})
            if 'DmlExecutionProvider' not in ort.get_available_providers():
                raise RuntimeError('DirectML requires onnxruntime-directml')
            options = ort.SessionOptions()
            options.enable_mem_pattern = False
            options.intra_op_num_threads = options.inter_op_num_threads = 1
            self.gpu_vocoder = ort.InferenceSession(str(directml_graph), options, providers=['DmlExecutionProvider'])
            del self.generator.generator
        self.tokenizer = BertTokenizerFast.from_pretrained(models / BERT)
        self.encoder = BertModel(BertConfig.from_pretrained(models / BERT)).eval()
        weights = torch.load(models / ENCODER, mmap=True, weights_only=True, map_location='cpu')['model']
        self.encoder.load_state_dict({k.removeprefix('module.bert.'): v for k, v in weights.items()
                                      if k.startswith('module.bert.') and not k.endswith('.position_ids')})
        if language == 'zh-CN':
            import jieba
            from frontend_cn import g2p_cn
            from cn2an import an2cn
            from pypinyin import load_phrases_dict
            jieba.setLogLevel(40)
            for word, sounds in {'迪迦': ['dí', 'jiā'], '赛罗': ['sài', 'luó'], '捷德': ['jié', 'dé'],
                                 '特利迦': ['tè', 'lì', 'jiā']}.items():
                jieba.add_word(word)
                load_phrases_dict({word: [[sound] for sound in sounds]})
            self.zh_phones, self.zh_number = g2p_cn, an2cn
        else:
            import cmudict
            import inflect
            self.lexicon = {w: readings[0] for w, readings in cmudict.dict().items()}
            for row in (upstream / 'lexicon/librispeech-lexicon.txt').read_text().splitlines():
                word, *phones = row.split()
                self.lexicon.setdefault(word.lower(), phones)
            self.lexicon.update({word: phones.split() for word, phones in EN_PRONUNCIATIONS.items()})
            self.en_numbers = inflect.engine()

    def phones(self, text):
        if self.language == 'zh-CN':
            text = re.sub(r'L\s*形', '拐角形', text)
            text = re.sub(r'T\s*形', '丁字形', text).replace('1-2-3', '一、二、三').replace('+', '加')
            text = text.translate(str.maketrans({'（': '，', '）': '', '：': '，', '…': '，', **dict.fromkeys('《》「」”')}))
            text = re.sub(r'\s*(\d+)\s*', lambda m: self.zh_number(m[1]), text)
            # Feed the Mandarin frontend unambiguous characters. Boundary pauses are handled below.
            text = re.sub(r'^[，。！？、\s]+|[，。！？?、\s]+$', '', text)
            tokens = self.zh_phones(text).split()[1:-1]
            while tokens and tokens[-1].startswith('sp'):
                tokens.pop()
        else:
            text = re.sub(r'\d+', lambda m: self.en_numbers.number_to_words(m[0]), text.replace('’', "'"))
            tokens = []
            for item in re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)*|[,;:—…]", text):
                if item[0].isalpha():
                    tokens.extend(f'[{ph}]' for ph in self.lexicon[item.lower()])
                    tokens.append('engsp1')
                elif tokens:
                    tokens[-1] = 'engsp4'
            if tokens:
                tokens.pop()
        if not tokens:
            raise ValueError(f'Empty pronunciation: {text}')
        return [self.vocab[t] for t in ['<sos/eos>', *tokens, '<sos/eos>']]

    @lru_cache(maxsize=512)
    def embedding(self, text):
        return self.encoder(**self.tokenizer(text, return_tensors='pt')).pooler_output

    @lru_cache(maxsize=192)
    def speak(self, text, direction):
        torch = self.torch
        with torch.inference_mode():
            phones = torch.tensor([self.phones(text)])
            inputs = dict(inputs_ling=phones, input_lengths=torch.tensor([phones.shape[1]]), inputs_speaker=self.speaker,
                          inputs_style_embedding=self.embedding(DIRECTIONS[direction]), inputs_content_embedding=self.embedding(text))
            if self.gpu_vocoder is None:
                return self.generator(**inputs)['wav_predictions'].reshape(-1).numpy()
            mel = self.generator.am(**inputs)['dec_outputs'].transpose(1, 2).contiguous().numpy()
            wave, = self.gpu_vocoder.run(['wave'], {'mel': mel})
            return wave.reshape(-1)


def init_worker(upstream, models, language, threads, cache, graph=None):
    global voice, clip_cache
    voice = SpeechModel(upstream, models, language, threads, graph)
    clip_cache = cache


def record(job):
    import numpy as np
    filename, text, mood = job
    wave = []
    for line, direction in passages(text, mood):
        samples = voice.speak(line, direction)
        active = np.flatnonzero(np.abs(samples) > .002)
        if not len(active) or not np.isfinite(samples).all():
            raise ValueError(f'Empty recording: {line}')
        start = max(0, active[0] - round(.055 * voice.rate))
        stop = active[-1] + round(.105 * voice.rate) + 1
        wave.append(samples[start:stop])
        pause = .36 if direction in ('ask', 'reflect') else .24 if direction in ('gentle', 'anticipation') else .17
        wave.append(np.zeros(round(pause * voice.rate), dtype=np.float32))
    with tempfile.NamedTemporaryFile(dir=clip_cache, suffix='.mp3', delete=False) as handle:
        temp = Path(handle.name)
    try:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(voice.rate), '-ac', '1',
                        '-i', 'pipe:0', '-af', 'loudnorm=I=-18:TP=-2:LRA=11', '-ar', '24000', '-threads', '1',
                        '-c:a', 'libmp3lame', '-b:a', '48k', str(temp)],
                       input=np.concatenate(wave[:-1]).astype('<f4').tobytes(), check=True)
        temp.replace(clip_cache / filename)
    finally:
        temp.unlink(missing_ok=True)


def main():
    global voice
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--upstream', required=True, type=Path, help='EmotiVoice source checkout')
    parser.add_argument('--models', required=True, type=Path, help='Directory containing outputs/ and pretrained/')
    parser.add_argument('--jobs', type=int, default=2)
    parser.add_argument('--threads', type=int, default=2, help='CPU threads per synthesis process')
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--directml', action='store_true', help='Use DirectML for the vocoder on Windows')
    parser.add_argument('--language', choices=LANGUAGES, help='Re-record one language independently')
    args = parser.parse_args()
    if min(args.jobs, args.threads) < 1:
        parser.error('jobs and threads must be positive')
    # Utterances have many different lengths. Bound oneDNN's convolution cache in each worker.
    os.environ.setdefault('ONEDNN_PRIMITIVE_CACHE_CAPACITY', '4')
    os.environ.setdefault('DNNL_PRIMITIVE_CACHE_CAPACITY', '4')
    os.environ.update(OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS=str(args.threads), TOKENIZERS_PARALLELISM='false')
    release = release_profile()
    course = prepare_course(release)
    directory = ROOT / relative_path(release['content_dir']) / 'books'
    books = load_books(directory)
    feedback = json.loads((directory / 'feedback.json').read_bytes())
    upstream, models = args.upstream.resolve(), args.models.resolve()
    recipe = fingerprints(upstream, models)
    languages = (args.language,) if args.language else LANGUAGES
    with tempfile.TemporaryDirectory() as scratch, tempfile.TemporaryDirectory(dir=directory) as staging:
        for lang in languages:
            required, named = voice_script(books, feedback, course, lang)
            script = named | required
            # Mood is part of the cache key even when the display text and archive member stay the same.
            cache = (args.cache or Path(scratch)) / recipe / lang
            cache.mkdir(exist_ok=True, parents=True)
            graph = cache / 'vocoder.onnx' if args.directml else None
            jobs = [(recording_name(lang + '-' + mood, text), text, mood) for text, mood in sorted(script.items())]
            pending = [job for job in jobs if not (cache / job[0]).is_file()]
            print(f'{lang}: {len(pending)} / {len(jobs)} lines to record', flush=True)
            if pending and graph:
                # One DirectML session owns the GPU. It can reuse intermediate buffers across lines.
                init_worker(upstream, models, lang, args.threads, cache, graph)
                try:
                    for i, job in enumerate(pending, 1):
                        record(job)
                        if i % 100 == 0:
                            print(f'{lang} {i}/{len(pending)}', flush=True)
                finally:
                    voice.speak.cache_clear()
                    voice.embedding.cache_clear()
                    voice = None
            else:
                # Release variable-length CPU convolution workspaces between short batches.
                batch_size = args.jobs * 20
                for first in range(0, len(pending), batch_size):
                    batch = pending[first:first + batch_size]
                    with ProcessPoolExecutor(args.jobs, initializer=init_worker, initargs=(upstream, models, lang, args.threads, cache)) as pool:
                        list(pool.map(record, batch))
                    print(f'{lang} {first + len(batch)}/{len(pending)}', flush=True)
            with ZipFile(Path(staging) / f'{lang}.zip', 'w') as archive:
                for filename, text, _ in jobs:
                    archive.writestr(ZipInfo(recording_name(lang, text)), (cache / filename).read_bytes())
        for lang in languages:
            (Path(staging) / f'{lang}.zip').replace(directory / f'{lang}.zip')


if __name__ == '__main__':
    main()
