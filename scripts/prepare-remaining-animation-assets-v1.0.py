#!/usr/bin/env python3
"""Prepare the remaining standalone Starlight Cat bitmap animation poses.

Generated cobalt-background sources remain under drafts/ for audit. This script
extracts them to RGBA without redrawing their RGB pixels, assembles intentional
held/reversed boundary poses, and validates every v1.0 animation asset.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image


PROJECT = Path(__file__).resolve().parents[1]
PACK = PROJECT / "packs" / "starlight-cat"
DRAFTS = PROJECT / "drafts" / "starlight-cat" / "poses" / "animations"
ANIMATIONS = PACK / "assets" / "poses" / "animations"
TURNAROUND = PACK / "assets" / "poses" / "model-turnaround"
EXTRACTOR = PROJECT / "scripts" / "extract-flat-background.py"


GENERATED_SOURCES = {
    **{
        f"run/run-{index:02d}.png": DRAFTS
        / "run"
        / f"run-{index:02d}-source.png"
        for index in range(1, 7)
    },
    **{
        f"sit-down/sit-down-{index:02d}.png": DRAFTS
        / "sit-down"
        / f"sit-down-{index:02d}-source-v2.png"
        for index in range(2, 6)
    },
    **{
        f"jump/jump-{index:02d}.png": DRAFTS
        / "jump"
        / f"jump-{index:02d}-source.png"
        for index in range(1, 5)
    },
    **{
        f"fall/fall-{index:02d}.png": DRAFTS
        / "fall"
        / f"fall-{index:02d}-source.png"
        for index in range(2, 5)
    },
    **{
        f"land/land-{index:02d}.png": DRAFTS
        / "land"
        / f"land-{index:02d}-source.png"
        for index in range(2, 4)
    },
    **{
        f"tail-swish/tail-swish-{index:02d}.png": DRAFTS
        / "tail-swish"
        / f"tail-swish-{index:02d}-source.png"
        for index in range(1, 4)
    },
    **{
        f"grooming/grooming-{index:02d}.png": DRAFTS
        / "grooming"
        / f"grooming-{index:02d}-source.png"
        for index in range(2, 7)
    },
    **{
        f"{reaction}/{reaction}-{index:02d}.png": DRAFTS
        / reaction
        / f"{reaction}-{index:02d}-source.png"
        for reaction in ("happy", "startled", "annoyed")
        for index in range(2, 4)
    },
}


COPIED_ASSETS = {
    "sit-down/sit-down-01.png": TURNAROUND / "standing" / "standing-270.png",
    "sit-down/sit-down-06.png": TURNAROUND / "seated" / "seated-090.png",
    "stand-up/stand-up-01.png": ANIMATIONS / "sit-down" / "sit-down-06.png",
    "stand-up/stand-up-02.png": ANIMATIONS / "sit-down" / "sit-down-05.png",
    "stand-up/stand-up-03.png": ANIMATIONS / "sit-down" / "sit-down-04.png",
    "stand-up/stand-up-04.png": ANIMATIONS / "sit-down" / "sit-down-03.png",
    "stand-up/stand-up-05.png": ANIMATIONS / "sit-down" / "sit-down-02.png",
    "stand-up/stand-up-06.png": ANIMATIONS / "sit-down" / "sit-down-01.png",
    "turn-around/turn-around-01.png": TURNAROUND / "standing" / "standing-000.png",
    "turn-around/turn-around-02.png": TURNAROUND / "standing" / "standing-090.png",
    "turn-around/turn-around-03.png": TURNAROUND / "standing" / "standing-180.png",
    "turn-around/turn-around-04.png": TURNAROUND / "standing" / "standing-270.png",
    "turn-around/turn-around-05.png": TURNAROUND / "standing" / "standing-000.png",
    "fall/fall-01.png": ANIMATIONS / "jump" / "jump-04.png",
    "land/land-01.png": ANIMATIONS / "fall" / "fall-04.png",
    "land/land-04.png": TURNAROUND / "standing" / "standing-090.png",
    "tail-swish/tail-swish-04.png": ANIMATIONS
    / "tail-swish"
    / "tail-swish-02.png",
    "tail-swish/tail-swish-05.png": ANIMATIONS
    / "tail-swish"
    / "tail-swish-01.png",
    "tail-swish/tail-swish-06.png": ANIMATIONS
    / "tail-swish"
    / "tail-swish-02.png",
    "grooming/grooming-01.png": TURNAROUND / "seated" / "seated-000.png",
    "grooming/grooming-07.png": ANIMATIONS / "grooming" / "grooming-05.png",
    "grooming/grooming-08.png": ANIMATIONS / "grooming" / "grooming-04.png",
    "grooming/grooming-09.png": ANIMATIONS / "grooming" / "grooming-02.png",
    "grooming/grooming-10.png": TURNAROUND / "seated" / "seated-000.png",
    **{
        f"{reaction}/{reaction}-01.png": TURNAROUND
        / "seated"
        / "seated-000.png"
        for reaction in ("happy", "startled", "annoyed")
    },
}


EXPECTED_COUNTS = {
    "run": 6,
    "sit-down": 6,
    "stand-up": 6,
    "turn-around": 5,
    "jump": 4,
    "fall": 4,
    "land": 4,
    "tail-swish": 6,
    "grooming": 10,
    "happy": 3,
    "startled": 3,
    "annoyed": 3,
}


def extract_sources() -> None:
    for relative, source in GENERATED_SOURCES.items():
        if not source.is_file():
            raise FileNotFoundError(f"Missing generated source: {source}")
        output = ANIMATIONS / relative
        output.parent.mkdir(parents=True, exist_ok=True)
        result = subprocess.run(
            [
                sys.executable,
                str(EXTRACTOR),
                "--input",
                str(source),
                "--output",
                str(output),
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        bounds = next(
            line for line in result.stdout.splitlines() if line.startswith("Visible bounds:")
        )
        print(f"Extracted {relative} · {bounds.removeprefix('Visible bounds: ')}")


def copy_held_and_boundary_assets() -> None:
    for relative, source in COPIED_ASSETS.items():
        if not source.is_file():
            raise FileNotFoundError(f"Missing boundary source: {source}")
        output = ANIMATIONS / relative
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, output)
        print(f"Copied {relative} ← {source.relative_to(PACK)}")


def validate() -> None:
    expected = {
        f"{set_id}/{set_id}-{index:02d}.png"
        for set_id, count in EXPECTED_COUNTS.items()
        for index in range(1, count + 1)
    }
    actual = {
        str(path.relative_to(ANIMATIONS))
        for set_id in EXPECTED_COUNTS
        for path in (ANIMATIONS / set_id).glob("*.png")
    }
    if actual != expected:
        missing = sorted(expected - actual)
        extra = sorted(actual - expected)
        raise ValueError(f"Animation asset mismatch. Missing={missing}; extra={extra}")

    for relative in sorted(expected):
        path = ANIMATIONS / relative
        with Image.open(path) as image:
            if image.size != (1254, 1254):
                raise ValueError(f"{relative} is {image.size}, expected 1254x1254")
            if image.mode != "RGBA":
                raise ValueError(f"{relative} is {image.mode}, expected RGBA")
            alpha = image.getchannel("A")
            if all(value != 0 for value in alpha.getextrema()):
                raise ValueError(f"{relative} has no transparent pixels")
            corners = (
                alpha.getpixel((0, 0)),
                alpha.getpixel((1253, 0)),
                alpha.getpixel((0, 1253)),
                alpha.getpixel((1253, 1253)),
            )
            if corners != (0, 0, 0, 0):
                raise ValueError(f"{relative} has non-transparent corners: {corners}")

    print(f"Validated {len(expected)} standalone RGBA animation poses.")


def main() -> None:
    extract_sources()
    copy_held_and_boundary_assets()
    validate()


if __name__ == "__main__":
    main()
