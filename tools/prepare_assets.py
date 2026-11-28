#!/usr/bin/env python3
"""Extract the bundled Ultraman artwork with `python3 tools/prepare_assets.py`."""

import argparse
import json
import os
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "game" / "assets"
PACK_PREFIX = PurePosixPath("assets/themes/ultraman_bay_v1")
PACKS = (
    "ultraman_32_scenes_art_pack.zip",
    "ultraman_4heroes_12sprites_512_transparent.zip",
    "ultraman_8monsters_10collectibles_512_transparent.zip",
)


def write_if_changed(target, data):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_file() and target.read_bytes() == data:
        return
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as output:
        temp = Path(output.name)
        try:
            output.write(data)
            output.flush()
            os.chmod(temp, 0o644)
            output.close()
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)


def extract_art(output):
    count = 0
    for filename in PACKS:
        with ZipFile(ROOT / filename) as archive:
            for entry in archive.infolist():
                if entry.is_dir():
                    continue
                relative = PurePosixPath(entry.filename).relative_to(PACK_PREFIX)
                if ".." in relative.parts:
                    raise ValueError(f"Invalid path in {filename}: {entry.filename}")
                write_if_changed(output / relative, archive.read(entry))
                count += 1
    return count


def art_index(output):
    def entries(name):
        return json.loads((output / name).read_text(encoding="utf-8"))

    def url(entry):
        relative = PurePosixPath(entry["path"]).relative_to(PACK_PREFIX)
        if ".." in relative.parts or not (output / relative).is_file():
            raise ValueError(f"Missing art: {entry['path']}")
        return f"./assets/{relative}"

    objects = entries("monsters_collectibles_manifest.json")
    return {
        "scenes": {e["scene_id"]: url(e) for e in entries("scenes/manifest.json")},
        "heroes": {f"{e['hero_id']}_{e['pose']}": url(e) for e in entries("characters/manifest.json")},
        "items": {e["id"]: url(e) for e in objects["monsters"] + objects["collectibles"]},
    }


def prepare_course():
    level_file = ROOT / "ultraman_ch1_ch2_80levels_v3_1.json"
    data = json.loads(level_file.read_bytes())
    content = ROOT / "content"
    data.update(json.loads((content / "course.json").read_bytes()))
    for file in sorted((content / "themes").glob("*.json")):
        theme = data["theme_packs"].setdefault(file.stem, {})
        supplement = json.loads(file.read_bytes())
        overlap = theme.keys() & supplement.keys()
        if overlap:
            raise ValueError(f"Duplicate theme fields in {file.name}: {sorted(overlap)}")
        theme.update(supplement)
    for subject in data["subjects"].values():
        file = content / "lessons" / f"{subject['subject_id']}.json"
        lessons = json.loads(file.read_bytes())
        for level in subject["levels"]:
            key = level["level_id"]
            if key in lessons:
                rounds = lessons.pop(key)
                if len(rounds) != 3 or not all(r.get("prompt") for r in rounds):
                    raise ValueError(f"{file.name}: expected three prompts for {key}")
                level["battle_lesson"] = rounds
        if lessons:
            raise ValueError(f"{file.name}: unknown level IDs {sorted(lessons)}")
    return data


def prepare_assets(output=OUTPUT):
    course = prepare_course()
    count = extract_art(output)
    for name, data in [("art-index.json", art_index(output)), ("levels.json", course)]:
        write_if_changed(output / name, json.dumps(data, ensure_ascii=False).encode())
    print(f"已准备 {count} 个素材和索引文件及关卡配置，目录为 {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    prepare_assets(parser.parse_args().output)
