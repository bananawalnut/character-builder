#!/usr/bin/env python3
"""Re-canvas the canonical seated 0° pose to its adjacent turnaround views."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


def alpha_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    bbox = image.getchannel("A").getbbox()
    if bbox is None:
        raise ValueError("Pose has no visible alpha pixels.")
    return bbox


def rounded_midpoint(left: int, right: int) -> int:
    return (left + right + 1) // 2


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Uniformly scale the legacy seated 0° cutout to the mean visible "
            "height and baseline of seated 330° and 30°."
        )
    )
    parser.add_argument("turnaround_directory", type=Path)
    args = parser.parse_args()

    directory = args.turnaround_directory
    source_path = directory / "front-seated.png"
    previous_path = directory / "seated" / "seated-330.png"
    next_path = directory / "seated" / "seated-030.png"
    output_path = directory / "seated" / "seated-000.png"

    source = Image.open(source_path).convert("RGBA")
    previous = Image.open(previous_path).convert("RGBA")
    next_image = Image.open(next_path).convert("RGBA")
    if previous.size != next_image.size:
        raise ValueError("The adjacent seated canvases differ in size.")

    previous_bbox = alpha_bbox(previous)
    next_bbox = alpha_bbox(next_image)
    source_bbox = alpha_bbox(source)
    target_height = rounded_midpoint(
        previous_bbox[3] - previous_bbox[1],
        next_bbox[3] - next_bbox[1],
    )
    target_baseline = rounded_midpoint(previous_bbox[3], next_bbox[3])

    crop = source.crop(source_bbox)
    scale = target_height / crop.height
    target_size = (round(crop.width * scale), target_height)
    canvas_width, canvas_height = previous.size
    if target_size[0] > canvas_width or target_baseline > canvas_height:
        raise ValueError("The normalized seated 0° pose does not fit the canvas.")

    target_x = round((canvas_width - target_size[0]) / 2)
    target_y = target_baseline - target_height
    resized = crop.resize(target_size, Image.Resampling.LANCZOS)
    normalized = Image.new("RGBA", previous.size, (0, 0, 0, 0))
    normalized.alpha_composite(resized, (target_x, target_y))
    normalized.save(output_path, optimize=True)

    print(
        f"{output_path.name}: source {crop.width}×{crop.height} -> "
        f"{target_size[0]}×{target_size[1]}, baseline {target_baseline}"
    )
    print(
        f"Adjacent references: 330° height "
        f"{previous_bbox[3] - previous_bbox[1]}px / baseline {previous_bbox[3]}px; "
        f"30° height {next_bbox[3] - next_bbox[1]}px / baseline {next_bbox[3]}px."
    )


if __name__ == "__main__":
    main()
