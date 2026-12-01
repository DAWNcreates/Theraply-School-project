"""Annotated screenshots for the project report, in the report's own style: a purple rounded box
around each element and a numbered purple circle on its right edge (legend in the document).

Coordinates are given on the 2000-px-wide display of the 2160-px captures (× 1.08).

    tests/kiwi/.venv/Scripts/python tests/docs/rapport/annotate.py
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SHOTS = HERE.parents[1] / "reporting" / "shots"
OUT = HERE / "figures"
PURPLE = (126, 87, 194)
SCALE = 1.08

# name: (capture, crop on the display, [boxes on the display])
FIGURES = {
    "kiwi-plan": ("kiwi-plan.png", (0, 0, 2000, 950),
                  [(22, 76, 700, 126), (1515, 370, 1965, 518, "tr"), (1515, 220, 1795, 328), (50, 745, 245, 785), (1010, 860, 1465, 908, "l")]),
    "kiwi-run": ("kiwi-run.png", (0, 0, 2000, 960),
                 [(22, 78, 1215, 124), (528, 140, 988, 385), (28, 140, 492, 538, "br"), (1528, 150, 1950, 410), (1455, 872, 1575, 918)]),
    "kiwi-bug": ("kiwi-bug.png", (0, 0, 2000, 700),
                 [(22, 78, 1610, 124), (35, 290, 320, 400), (55, 598, 475, 648)]),
    "kiwi-matrix": ("kiwi-status-matrix.png", (0, 0, 2000, 880),
                    [(190, 78, 645, 178), (190, 192, 645, 236), (822, 338, 1292, 374), (822, 378, 1292, 870)]),
    "kiwi-health": ("kiwi-health.png", (0, 0, 2000, 900),
                    [(190, 78, 645, 236, "l"), (25, 255, 595, 300), (1175, 347, 1640, 560, "tr"), (1175, 820, 1640, 850, "tr")]),
    "jenkins": ("jenkins-stages.png", (0, 0, 2000, 1250),
                [(25, 800, 460, 845), (25, 890, 460, 1175), (1285, 245, 1960, 540), (1480, 650, 1625, 1052, "b")]),
    "sonar": ("sonar-backend.png", (0, 60, 2000, 1250),
              [(395, 488, 725, 580), (365, 388, 1090, 420), (420, 900, 905, 1045, "l"), (420, 1118, 905, 1246, "l")]),
}


def annotate(name: str, capture: str, crop: tuple, boxes: list) -> Path:
    img = Image.open(SHOTS / capture).convert("RGB")
    s = lambda v: int(round(v * SCALE))  # noqa: E731
    x0, y0, x1, y1 = (s(v) for v in crop)
    img = img.crop((x0, y0, x1, y1))
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 34)
    r = 27
    for n, box in enumerate(boxes, 1):
        side = box[4] if len(box) > 4 else "r"   # where the number goes: r, l, b, tr, br
        a, b, c, d = s(box[0]) - x0, s(box[1]) - y0, s(box[2]) - x0, s(box[3]) - y0
        draw.rounded_rectangle((a, b, c, d), radius=12, outline=PURPLE, width=6)
        cx, cy = {"r": (c + r + 6, (b + d) // 2), "l": (a - r - 6, (b + d) // 2), "b": ((a + c) // 2, d + r + 6),
                  "tr": (c, b), "br": (c, d)}[side]
        if side == "r" and cx + r + 6 > img.width:
            cx = c - r - 10
        draw.ellipse((cx - r - 3, cy - r - 3, cx + r + 3, cy + r + 3), fill="white")
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=PURPLE)
        draw.text((cx, cy - 2), str(n), fill="white", font=font, anchor="mm")
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / f"{name}.png"
    img.save(out, optimize=True)
    return out


if __name__ == "__main__":
    for name, (capture, crop, boxes) in FIGURES.items():
        print(annotate(name, capture, crop, boxes))
