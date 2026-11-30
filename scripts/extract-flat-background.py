#!/usr/bin/env python3
"""Extract a foreground pose from a flat background without redrawing it.

The foreground RGB pixels are copied directly from the source image. A mask is
derived from the contrast between the border colour and the light subject, then
closed and hole-filled so dark engraved marks inside the subject remain opaque.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def border_colour(rgb: np.ndarray, band: int = 6) -> np.ndarray:
    samples = np.concatenate(
        [
            rgb[:band].reshape(-1, 3),
            rgb[-band:].reshape(-1, 3),
            rgb[:, :band].reshape(-1, 3),
            rgb[:, -band:].reshape(-1, 3),
        ]
    )
    return np.median(samples, axis=0)


def flood_border_background(mask: np.ndarray) -> np.ndarray:
    """Return inverse-mask pixels reachable from the image border."""
    height, width = mask.shape
    reachable = np.zeros_like(mask, dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    for x in range(width):
        for y in (0, height - 1):
            if not mask[y, x] and not reachable[y, x]:
                reachable[y, x] = True
                queue.append((x, y))
    for y in range(height):
        for x in (0, width - 1):
            if not mask[y, x] and not reachable[y, x]:
                reachable[y, x] = True
                queue.append((x, y))

    while queue:
        x, y = queue.popleft()
        for next_x, next_y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if (
                0 <= next_x < width
                and 0 <= next_y < height
                and not mask[next_y, next_x]
                and not reachable[next_y, next_x]
            ):
                reachable[next_y, next_x] = True
                queue.append((next_x, next_y))

    return reachable


def largest_component(mask: np.ndarray) -> np.ndarray:
    height, width = mask.shape
    visited = np.zeros_like(mask, dtype=bool)
    largest: list[tuple[int, int]] = []

    for start_y, start_x in zip(*np.nonzero(mask)):
        if visited[start_y, start_x]:
            continue
        component: list[tuple[int, int]] = []
        queue = deque([(start_x, start_y)])
        visited[start_y, start_x] = True

        while queue:
            x, y = queue.popleft()
            component.append((x, y))
            for next_x, next_y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if (
                    0 <= next_x < width
                    and 0 <= next_y < height
                    and mask[next_y, next_x]
                    and not visited[next_y, next_x]
                ):
                    visited[next_y, next_x] = True
                    queue.append((next_x, next_y))

        if len(component) > len(largest):
            largest = component

    result = np.zeros_like(mask, dtype=bool)
    for x, y in largest:
        result[y, x] = True
    return result


def extract(source: Path, output: Path) -> None:
    image = Image.open(source).convert("RGBA")
    rgba = np.asarray(image).copy()
    rgb = rgba[:, :, :3].astype(np.float32)
    key = border_colour(rgb)

    # The source subject is warm/neutral ink on a blue field. This relative
    # channel test is resilient to the field's small texture variation.
    foreground_seed = (rgb[:, :, 0] - rgb[:, :, 2]) > -58
    seed_image = Image.fromarray((foreground_seed * 255).astype(np.uint8), mode="L")
    closed = seed_image.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    connected = largest_component(np.asarray(closed) >= 128)

    # Keep dark engraved marks enclosed by the light silhouette.
    exterior = flood_border_background(connected)
    silhouette = ~exterior

    # Preserve original antialiasing at the outermost edge while keeping the
    # interior fully opaque, including blue marks close to the background key.
    silhouette_image = Image.fromarray((silhouette * 255).astype(np.uint8), mode="L")
    interior = np.asarray(silhouette_image.filter(ImageFilter.MinFilter(3))) >= 128
    distance = np.max(np.abs(rgb - key), axis=2)
    edge_alpha = np.clip((distance - 3.0) / 62.0, 0.0, 1.0)
    alpha = np.where(interior, 1.0, np.where(silhouette, edge_alpha, 0.0))
    rgba[:, :, 3] = np.rint(alpha * 255).astype(np.uint8)
    rgba[rgba[:, :, 3] == 0, :3] = 0

    output.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(output, optimize=True)

    visible_y, visible_x = np.nonzero(rgba[:, :, 3])
    bbox = (
        int(visible_x.min()),
        int(visible_y.min()),
        int(visible_x.max()) + 1,
        int(visible_y.max()) + 1,
    )
    print(f"Wrote {output}")
    print(f"Background key: #{int(key[0]):02x}{int(key[1]):02x}{int(key[2]):02x}")
    print(f"Visible bounds: {bbox}")
    print(f"Transparent pixels: {int(np.count_nonzero(rgba[:, :, 3] == 0))}/{rgba.shape[0] * rgba.shape[1]}")
    print(f"Partial-alpha pixels: {int(np.count_nonzero((rgba[:, :, 3] > 0) & (rgba[:, :, 3] < 255)))}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    extract(args.input, args.output)


if __name__ == "__main__":
    main()
