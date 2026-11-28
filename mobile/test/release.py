"""Run a second IP through the real offline and native builders in a clean directory."""
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')


def fixture(root):
    # Copy engine and native sources only. An accidental dependency on the original ZIPs must fail.
    omitted = shutil.ignore_patterns('node_modules', 'dist', 'build', '.gradle', 'public', '__pycache__',
                                     'capacitor.config.json', 'capacitor-cordova-*-plugins')
    shutil.copytree(ROOT / 'mobile', root / 'mobile', ignore=omitted)
    (root / 'mobile/node_modules').symlink_to(ROOT / 'mobile/node_modules', target_is_directory=True)
    shutil.copytree(ROOT / 'tools', root / 'tools', ignore=omitted)
    shutil.copytree(ROOT / 'game', root / 'game', ignore=shutil.ignore_patterns('art', 'assets', 'index.html'))
    art = root / 'game/art'
    art.mkdir()
    shutil.copyfile(ROOT / 'game/art/map/bgCosmos.jpg', art / 'sky.jpg')
    (art / 'unused.jpg').write_bytes(b'not selected')
    release = read(ROOT / 'content/release.json')
    source = read(ROOT / release['course_file'])
    subject = source['subjects']['tiga_chinese']
    theme = source['theme_packs']['forest_squad_v1']
    style = read(ROOT / 'content/themes/forest_squad_v1.json')['presentation']
    theme['presentation'] = style
    theme['heroes'][subject['default_hero_slot']]['name'] = '航天员'
    style['tracks'] = {'chinese': {'scene': './art/sky.jpg', 'actor': {
        'symbol': '🚀', 'effect': 'comet', 'forms': [{'charge': 1, 'name': '轨道形态', 'tint': '#ffeeaa'}]}}}
    style['map'] = {'place': '观星台', 'image': './art/sky.jpg'}
    release.update(application={'appName': '星图 & 月亮', 'appId': 'org.example.starship'},
                   brand={'title': '星图 <出发>', 'loading': '准备升空', 'base': '空间站', 'collection': '航行日志'},
                   content_dir='stars', course_file='stars/levels.json', default_theme='stars',
                   enabled_themes=['stars'], art_sources=[])
    content = root / 'stars'
    write(root / 'star-release.json', release)
    write(content / 'levels.json', {'subjects': {'chinese': subject}})
    write(content / 'themes/stars.json', theme)
    write(content / 'themes/unselected.json', {'presentation': {}})
    rules = read(ROOT / 'content/course.json')
    rules['battle'].update(round_labels=['定位', '着陆'], ready='抵达轨道', ready_voice='准备着陆',
                           attack_ms=100, finish_ms=100)
    rules['battle']['grades'][0].update(max_blocks=1, title='任务达成')
    rules['battle']['grades'][1]['max_blocks'] = 2
    write(content / 'course.json', rules)
    write(content / 'effects.json', {'comet': {'geometry': 'rings', 'colors': ['#123456', '#aabbcc']}})
    lesson = read(ROOT / 'content/lessons/chinese.json')['T-001'][:2]
    write(content / 'lessons/chinese.json', {'T-001': lesson})
    return release


def check_release(root):
    release = fixture(root)
    mobile = root / 'mobile'
    env = dict(os.environ, GAME_RELEASE='star-release.json')
    for platform in ['android', 'ios']:
        subprocess.run(['node', 'prepare.mjs', platform], cwd=mobile, env=env, check=True)
    subprocess.run(['node', 'test/native.mjs'], cwd=mobile, env=env, check=True)
    app = release['application']
    strings = ET.parse(mobile / 'android/app/src/main/res/values/strings.xml').getroot()
    assert strings.find("string[@name='app_name']").text == f'"{app["appName"]}"'
    ios = mobile / 'ios/App'
    assert (ios / 'Brand.xcconfig').read_text().strip() == f"PRODUCT_BUNDLE_IDENTIFIER = {app['appId']}"
    assert plistlib.loads((ios / 'App/Info.plist').read_bytes())['CFBundleDisplayName'] == app['appName']
    dist = mobile / 'dist'
    assert sorted(p.name for p in (dist / 'art').rglob('*')) == ['sky.jpg']
    assert sorted(p.name for p in (dist / 'assets').rglob('*')) == ['art-index.json', 'levels.json']
    data = read(dist / 'assets/levels.json')
    assert list(data['theme_packs']) == ['stars'] and list(data['effects']) == ['comet']
    for args in [[], ['--lightweight']]:
        subprocess.run(['node', 'test/smoke.mjs', '--release-fixture', *args], cwd=mobile, env=env, check=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='game-ip-') as temp:
        check_release(Path(temp))
