#!/usr/bin/env python3
"""Extract the bundled Ultraman artwork with `python3 tools/prepare_assets.py`."""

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
    level_file = ROOT / "ultraman_ch1_ch2_80levels_v3_1.json"
    write_if_changed(OUTPUT / "levels.json", level_file.read_bytes())
    print(f"已准备 {count} 个素材和索引文件及关卡配置，目录为 {OUTPUT}")


if __name__ == "__main__":
    prepare_assets()
