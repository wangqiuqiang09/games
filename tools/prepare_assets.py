#!/usr/bin/env python3
"""Extract the bundled Ultraman artwork with `python3 tools/prepare_assets.py`."""

import json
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
    if not target.is_file() or target.read_bytes() != data:
        target.write_bytes(data)


def prepare_assets():
    count = 0
    for filename in PACKS:
        with ZipFile(ROOT / filename) as archive:
            for entry in archive.infolist():
                if entry.is_dir():
                    continue
                relative = PurePosixPath(entry.filename).relative_to(PACK_PREFIX)
                if ".." in relative.parts:
                    raise ValueError(f"Invalid path in {filename}: {entry.filename}")
                write_if_changed(OUTPUT / relative, archive.read(entry))
                count += 1
    def entries(name):
        return json.loads((OUTPUT / name).read_text(encoding="utf-8"))

    def url(entry):
        relative = PurePosixPath(entry["path"]).relative_to(PACK_PREFIX)
        if ".." in relative.parts or not (OUTPUT / relative).is_file():
            raise ValueError(f"Missing art: {entry['path']}")
        return f"./assets/{relative}"

    objects = entries("monsters_collectibles_manifest.json")
    index = {
        "scenes": {e["scene_id"]: url(e) for e in entries("scenes/manifest.json")},
        "heroes": {f"{e['hero_id']}_{e['pose']}": url(e) for e in entries("characters/manifest.json")},
        "items": {e["id"]: url(e) for e in objects["monsters"] + objects["collectibles"]},
    }
    write_if_changed(OUTPUT / "art-index.json", json.dumps(index, ensure_ascii=False).encode())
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
    write_if_changed(OUTPUT / "levels.json", json.dumps(data, ensure_ascii=False).encode())
    print(f"已准备 {count} 个素材和索引文件及关卡配置，目录为 {OUTPUT}")


if __name__ == "__main__":
    prepare_assets()
