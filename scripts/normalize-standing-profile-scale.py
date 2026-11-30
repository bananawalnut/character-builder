#!/usr/bin/env python3
"""Normalize a transparent standing ring to the shared 90°/270° profile scale."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


ANGLES = tuple(range(0, 360, 30))
REFERENCE_ANGLES = (90, 270)


def alpha_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    bbox = image.getchannel("A").getbbox()
    if bbox is None:
        raise ValueError("Pose has no visible alpha pixels.")
    return bbox


def pose_path(directory: Path, angle: int) -> Path:
    return directory / f"standing-{angle:03d}.png"


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Uniformly scale all standing poses to the mean visible height of "
            "the 90° and 270° profile anchors."
        )
    )
    parser.add_argument("directory", type=Path)
    parser.add_argument("--baseline", type=int, default=1160)
    args = parser.parse_args()

    images = {
        angle: Image.open(pose_path(args.directory, angle)).convert("RGBA")
        for angle in ANGLES
    }
    canvas_sizes = {image.size for image in images.values()}
    if len(canvas_sizes) != 1:
        raise ValueError(f"Standing canvases differ in size: {sorted(canvas_sizes)}")

    canvas_width, canvas_height = canvas_sizes.pop()
    reference_heights = [
        alpha_bbox(images[angle])[3] - alpha_bbox(images[angle])[1]
        for angle in REFERENCE_ANGLES
    ]
    target_height = round(sum(reference_heights) / len(reference_heights))

    if not 0 < args.baseline <= canvas_height:
        raise ValueError("Baseline must fall inside the canvas.")

    for angle, image in images.items():
        path = pose_path(args.directory, angle)
        bbox = alpha_bbox(image)
        crop = image.crop(bbox)
        scale = target_height / crop.height
        target_size = (
            round(crop.width * scale),
            target_height,
        )
        if target_size[0] > canvas_width:
            raise ValueError(
                f"{path.name} would exceed the canvas at {target_size[0]}px wide."
            )

        target_x = round((canvas_width - target_size[0]) / 2)
        target_y = args.baseline - target_height
        if (
            crop.size == target_size
            and bbox[0] == target_x
            and bbox[1] == target_y
            and bbox[3] == args.baseline
        ):
            print(f"{path.name}: already normalized")
            continue

        resized = crop.resize(target_size, Image.Resampling.LANCZOS)
        normalized = Image.new("RGBA", image.size, (0, 0, 0, 0))
        normalized.alpha_composite(resized, (target_x, target_y))
        normalized.save(path, optimize=True)
        print(
            f"{path.name}: {crop.width}×{crop.height} -> "
            f"{target_size[0]}×{target_size[1]}, baseline {args.baseline}"
        )

    print(
        "Reference heights "
        f"{REFERENCE_ANGLES[0]}°={reference_heights[0]}px, "
        f"{REFERENCE_ANGLES[1]}°={reference_heights[1]}px; "
        f"shared target={target_height}px."
    )


if __name__ == "__main__":
    main()
