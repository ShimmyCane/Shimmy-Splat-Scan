#!/usr/bin/env python3
"""Make the printable graphical scale sheet as a PDF: one US Letter sheet, landscape.

Usage: python3 tools/markers/make_scale_sheet.py <out.pdf>

Two high-contrast ArUco markers (ids and sizes from cards.json "scale_sheet": 2.0 in markers, IDs 40
and 41) whose centres are exactly 8.000 in apart, joined by a black-and-white checker bar with a
one-inch block each. The detector reads the two markers (detect_cards.py) and uses the known baseline to
correct the scale of the walk (scale_sheet.py, scale_check.py, align_walks.py). The bar is for people:
lay a tape along it. Print at 100% (Actual size, not Fit to page). Measure the bar with a tape first:
from the middle of marker 40 to the middle of marker 41 it must be 8 in. If it is not, do not use it.
"""
import json
import os
import sys

import cv2
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from markers_lib import dictionary, load_config  # noqa: E402

PAGE_IN = (11.0, 8.5)      # Letter, landscape
X0_IN = 1.5                # centre of the first marker, from the left edge of the page
Y_IN = 3.2                 # centre line of the markers, from the top
LINE_IN = 0.02


def font(px):
    for name in ("DejaVuSans.ttf", "Arial.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(name, px)
        except OSError:
            pass
    return ImageFont.load_default()


def make_sheet(cfg=None):
    cfg = cfg or load_config()
    sh = cfg["scale_sheet"]
    dpi = cfg["dpi"]
    pw, ph = round(PAGE_IN[0] * dpi), round(PAGE_IN[1] * dpi)
    img = Image.new("L", (pw, ph), 255)
    d = ImageDraw.Draw(img)
    mpx = round(sh["marker_in"] * dpi)
    centres = [(X0_IN, Y_IN), (X0_IN + sh["baseline_in"], Y_IN)]
    for mid, (cx, cy) in zip(sh["ids"], centres):
        marker = cv2.aruco.generateImageMarker(dictionary(cfg["dictionary"]), mid, mpx, borderBits=1)
        left, top = round(cx * dpi) - mpx // 2, round(cy * dpi) - mpx // 2
        img.paste(Image.fromarray(marker), (left, top))
        d.text((left, top + mpx + round(0.1 * dpi)), f"ID {mid}", fill=0, font=font(round(0.22 * dpi)))
    # Checker bar: one black or white inch per block, from centre to centre, below the markers.
    bar_top = round((Y_IN + sh["marker_in"] / 2 + 0.75) * dpi)
    bar_h = round(0.4 * dpi)
    x_start = round(X0_IN * dpi)
    w = max(2, round(LINE_IN * dpi))
    for i in range(int(sh["baseline_in"])):
        x0 = x_start + round(i * dpi)
        if i % 2 == 0:
            d.rectangle([x0, bar_top, x0 + dpi, bar_top + bar_h], fill=0)
    d.rectangle([x_start, bar_top, x_start + round(sh["baseline_in"] * dpi), bar_top + bar_h], outline=0, width=w)
    for i in range(int(sh["baseline_in"]) + 1):
        x = x_start + round(i * dpi)
        d.line([(x, bar_top + bar_h), (x, bar_top + bar_h + round(0.12 * dpi))], fill=0, width=w)
        d.text((x - round(0.05 * dpi), bar_top + bar_h + round(0.15 * dpi)), str(i), fill=0, font=font(round(0.2 * dpi)))
    d.text((x_start, bar_top + bar_h + round(0.5 * dpi)),
           "inches, from the middle of marker 40 to the middle of marker 41", fill=0, font=font(round(0.18 * dpi)))
    notes = [
        "Shimmy Splat Scan graphical scale. Print at 100% (Actual size), not Fit to page.",
        "Centre of marker 40 to centre of marker 41 is exactly 8.000 in. Measure it with a tape.",
        "If it is not 8 in, do not use this sheet. Lay it flat on the floor, where the camera can see both markers.",
    ]
    for i, t in enumerate(notes):
        d.text((round(0.6 * dpi), round(0.5 * dpi) + i * round(0.28 * dpi)), t, fill=0 if i == 0 else 60,
               font=font(round(0.19 * dpi)))
    return img, centres


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    out = sys.argv[1]
    cfg = load_config()
    img, centres = make_sheet(cfg)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    img.save(out, "PDF", resolution=cfg["dpi"])
    sh = cfg["scale_sheet"]
    with open(os.path.splitext(out)[0] + ".json", "w") as fh:
        json.dump({"page_in": list(PAGE_IN), "ids": sh["ids"], "marker_in": sh["marker_in"],
                   "baseline_in": sh["baseline_in"], "centres_in": centres}, fh, indent=1)
    print(f"wrote {out}: markers {sh['ids']}, {sh['marker_in']:g} in, centres {sh['baseline_in']:g} in apart")
    return 0


if __name__ == "__main__":
    sys.exit(main())
