#!/usr/bin/env python3
"""Make the printable marker cards as a PDF: two cards per sheet, dashed cut lines, exact size.

Usage: python3 tools/markers/make_cards.py <out.pdf> [cards.json]

Each card is a white square (card_in) with an ArUco marker (marker_in, the outer black square).
The ID sits in the top margin and a 4 in scale bar in the bottom margin. Print at 100% (Actual
size) on the sheet set by "page" in cards.json (Letter or A4). Check the 4 in bar with a ruler.
"""
import os
import sys

import cv2
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from markers_lib import dictionary, load_config  # noqa: E402

PAGES_IN = {"Letter": (8.5, 11.0), "A4": (8.27, 11.69)}
SCALE_BAR_IN = 4.0       # bar printed on every card; it must measure 4 in with a ruler
SHEET_GAP_IN = 0.4       # space between the two cards on one sheet
LINE_IN = 0.01           # line weight for the bar, ticks and cut marks


def font(px):
    for name in ("DejaVuSans.ttf", "Arial.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(name, px)
        except OSError:
            pass
    return ImageFont.load_default()


def make_card(cfg, marker_id):
    """One card as a grayscale PIL image at cfg['dpi'] pixels per inch. Used by the PDF and the tests."""
    dpi = cfg["dpi"]
    card_px = round(cfg["card_in"] * dpi)
    marker_px = round(cfg["marker_in"] * dpi)
    marker = cv2.aruco.generateImageMarker(dictionary(cfg["dictionary"]), marker_id, marker_px, borderBits=1)
    img = Image.new("L", (card_px, card_px), 255)
    margin = (card_px - marker_px) // 2
    img.paste(Image.fromarray(marker), (margin, margin))
    draw = ImageDraw.Draw(img)
    line = max(2, round(LINE_IN * dpi))
    # ID, top-left, inside the top margin.
    draw.text((round(0.05 * dpi), round(0.03 * dpi)), f"ID {marker_id}", fill=0,
              font=font(round(margin * 0.6)))
    # Scale bar in the bottom margin. Its label sits above the bar, clear of the marker's black edge.
    bar = round(SCALE_BAR_IN * dpi)
    bx = (card_px - bar) // 2
    by = card_px - round(0.15 * dpi)
    tick = round(0.03 * dpi)
    draw.line([(bx, by), (bx + bar, by)], fill=0, width=line)
    for x in (bx, bx + bar):
        draw.line([(x, by - tick), (x, by + tick)], fill=0, width=line)
    draw.text((bx, by - round(0.32 * dpi)), "4 in", fill=0, font=font(round(0.2 * dpi)))
    return img


def dashed_rect(draw, box, dash, gap, colour=128, width=3):
    x0, y0, x1, y1 = box
    edges = [((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))]
    for (ax, ay), (bx, by) in edges:
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        n = int(length // (dash + gap)) + 1
        for k in range(n):
            t0 = k * (dash + gap) / length
            t1 = min(1.0, (k * (dash + gap) + dash) / length)
            if t0 >= 1.0:
                break
            draw.line([(ax + (bx - ax) * t0, ay + (by - ay) * t0), (ax + (bx - ax) * t1, ay + (by - ay) * t1)],
                      fill=colour, width=width)


def make_pages(cfg):
    dpi = cfg["dpi"]
    page_w_in, page_h_in = PAGES_IN[cfg["page"]]
    pw, ph = round(page_w_in * dpi), round(page_h_in * dpi)
    card_px = round(cfg["card_in"] * dpi)
    gap = round(SHEET_GAP_IN * dpi)
    x0 = (pw - card_px) // 2
    y0 = (ph - (2 * card_px + gap)) // 2
    pages = []
    for start in range(0, len(cfg["ids"]), 2):
        page = Image.new("L", (pw, ph), 255)
        draw = ImageDraw.Draw(page)
        for slot, mid in enumerate(cfg["ids"][start:start + 2]):
            top = y0 + slot * (card_px + gap)
            page.paste(make_card(cfg, mid), (x0, top))
            dashed_rect(draw, (x0 - 4, top - 4, x0 + card_px + 4, top + card_px + 4),
                        dash=round(0.12 * dpi), gap=round(0.08 * dpi))
        notes = ["Shimmy Splat Scan markers. Print at 100% (Actual size), not Fit to page.",
                 "Cut along the dashed lines. Check that the 4 in bar measures 4 inches."]
        for i, text in enumerate(notes):
            draw.text((round(0.4 * dpi), ph - round(0.62 * dpi) + i * round(0.2 * dpi)), text, fill=60,
                      font=font(round(0.13 * dpi)))
        pages.append(page)
    return pages, dpi


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    cfg = load_config(sys.argv[2] if len(sys.argv) > 2 else None)
    pages, dpi = make_pages(cfg)
    out = sys.argv[1]
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    pages[0].save(out, "PDF", resolution=dpi, save_all=True, append_images=pages[1:])
    print(f"wrote {out}: {len(pages)} page(s), {cfg['page']}, {len(cfg['ids'])} cards, "
          f"{cfg['card_in']:g} in square with a {cfg['marker_in']:g} in marker")
    return 0


if __name__ == "__main__":
    sys.exit(main())
