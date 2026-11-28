"""Check the shipped first chapter against the actual four tables in v3.1 appendix A.2."""
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import json
import re

ROOT = Path(__file__).resolve().parents[1]
ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
with ZipFile(next(ROOT.glob('*v3.1）.docx'))) as archive:
    document = ET.fromstring(archive.read('word/document.xml'))
course = json.loads((ROOT / 'game/assets/levels.json').read_bytes())
levels = {level['level_id']: level for subject in course['subjects'].values() for level in subject['levels']}
checked = set()
for table in document.findall('.//w:tbl', ns):
    rows = [[''.join(t.text or '' for t in cell.findall('.//w:t', ns))
             for cell in row.findall('w:tc', ns)] for row in table.findall('w:tr', ns)]
    if rows[0][0] != 'level_id':
        continue
    for key, scene, title, skill, trace, mode, pool, slot, voice in rows[1:]:
        level = levels[key]
        assert [level[k] for k in ('scene_slot', 'title', 'target_skill', 'skill_slot', 'vo_pack_id')] == [scene, title, skill, slot, voice], key
        glyph = None if trace.startswith('none') else re.search(r'\((.+)\)', trace)[1]
        assert (level['tracing_policy']['mode'], level['tracing_policy']['target_glyph']) == (trace.split()[0], glyph), key
        checked.add(key)
assert checked == {level['level_id'] for level in levels.values() if level['chapter'] == 1}
assert len(checked) == 40
assert len(levels) == course['delivery_scope']['planned_total_levels'] == 800
assert all(len(s['levels']) == 200 for s in course['subjects'].values())
assert course['delivery_scope']['remaining_levels_to_author'] == 0
assert all(len(level['battle_lesson']) == 3 for level in levels.values())
assert all(level['tracing_policy']['target_glyph'] in course['strokes'] for level in levels.values() if level['tracing_policy']['mode'] == 'guided_stroke')
print('Word 附录 A.2 的 40 关编号、名称、知识点、场景、描画、技能槽与语音编号均与发行数据一致')
