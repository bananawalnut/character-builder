#!/usr/bin/env python3
"""Match a generated seated 0° cutout to the seated 30° model-sheet scale."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


def alpha_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    bbox = image.getchannel("A").getbbox()
    if bbox is None:
        raise ValueError("Pose has no visible alpha pixels.")
    return bbox


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Uniformly scale and position a transparent seated 0° draft to the "
            "visible height, horizontal center, and baseline of seated 30°."
        )
    )
    parser.add_argument("source", type=Path)
    parser.add_argument("turnaround_directory", type=Path)
    args = parser.parse_args()

    reference_path = (
        args.turnaround_directory / "seated" / "seated-030.png"
    )
    output_path = (
        args.turnaround_directory / "seated" / "seated-000.png"
    )

    source = Image.open(args.source).convert("RGBA")
    reference = Image.open(reference_path).convert("RGBA")
    if source.size != reference.size:
        raise ValueError("The seated 0° draft and 30° reference canvases differ.")

    source_bbox = alpha_bbox(source)
    reference_bbox = alpha_bbox(reference)
    target_height = reference_bbox[3] - reference_bbox[1]
    target_baseline = reference_bbox[3]
    target_center_x = (reference_bbox[0] + reference_bbox[2]) / 2

    crop = source.crop(source_bbox)
    scale = target_height / crop.height
    target_size = (round(crop.width * scale), target_height)
    target_x = round(target_center_x - target_size[0] / 2)
    target_y = target_baseline - target_height

    if (
        target_x < 0
        or target_y < 0
        or target_x + target_size[0] > reference.width
        or target_y + target_size[1] > reference.height
    ):
        raise ValueError("The normalized seated 0° pose does not fit the canvas.")

    resized = crop.resize(target_size, Image.Resampling.LANCZOS)
    normalized = Image.new("RGBA", reference.size, (0, 0, 0, 0))
    normalized.alpha_composite(resized, (target_x, target_y))
    normalized.save(output_path, optimize=True)

    print(
        f"{output_path.name}: draft {crop.width}×{crop.height} -> "
        f"{target_size[0]}×{target_size[1]}, center {target_center_x:g}, "
        f"baseline {target_baseline}"
    )


if __name__ == "__main__":
    main()
