"""Design figures of the report brought in line with the application actually tested.

- Figures 7.2 (technical architecture) and 8.1 (RAG pipelines) are redrawn: the original ones
  describe a stack that was not built (separate Python AI service, gateway, broker, cache…).
- Figures 6.2, 6.3, 6.4 and 7.1 keep their drawing; only the labels that contradict the application
  are retyped (encrypted message body, Redis slot lock, payment provider, AI gateway, search depth…).

The originals are read from the report as received (argument), outputs go to figures/.

    tests/kiwi/.venv/Scripts/python tests/docs/rapport/diagrams.py original.docx
"""

from __future__ import annotations

import io
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE / "figures"
FONT = "C:/Windows/Fonts/arial.ttf"
BOLD = "C:/Windows/Fonts/arialbd.ttf"
BLACK = (0, 0, 0)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(BOLD if bold else FONT, size)


# ------------------------------------------------------------------------------------- patching

def dark_bbox(img: Image.Image, box: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    """Bounding box of the dark pixels inside box (the old text)."""
    crop = img.crop(box).convert("L").point(lambda v: 255 if v < 140 else 0)
    bb = crop.getbbox()
    assert bb, f"no text in {box}"
    return box[0] + bb[0], box[1] + bb[1], box[0] + bb[2], box[1] + bb[3]


def lifelines(img: Image.Image, rows: tuple[int, int]) -> list[int]:
    """x of the dashed vertical lifelines, found where nothing else is drawn."""
    gray = img.convert("L")
    xs = []
    for x in range(img.width):
        dark = sum(1 for y in range(rows[0], rows[1]) if gray.getpixel((x, y)) < 140)
        if dark > (rows[1] - rows[0]) * 0.3:
            xs.append(x)
    groups: list[list[int]] = []
    for x in xs:
        if groups and x - groups[-1][-1] <= 2:
            groups[-1].append(x)
        else:
            groups.append([x])
    return [g[0] for g in groups] + [g[-1] for g in groups]


def retype(img: Image.Image, box, old: str, new: str, bold=False, align="center", lines_x=()) -> None:
    """Replaces the text drawn in box: same height, same anchor, lifelines restored."""
    x0, y0, x1, y1 = dark_bbox(img, box)
    size = 10
    while font(size + 1, bold).getbbox(old.split("\n")[-1] if "\n" in old else old)[2] <= (x1 - x0) * (1 if "\n" not in old else 9):
        size += 1
        if size > 60:
            break
    f = font(size, bold)
    if "\n" in old:   # size taken from the widest line
        widest = max(old.split("\n"), key=lambda s: f.getlength(s))
        size = 10
        while font(size + 1, bold).getlength(widest) <= (x1 - x0):
            size += 1
        f = font(size, bold)
    draw = ImageDraw.Draw(img)
    new_w = max(f.getlength(s) for s in new.split("\n"))
    nx0, nx1 = (x0 - 3, x0 + new_w + 3) if align == "left" else ((x0 + x1 - new_w) / 2 - 3, (x0 + x1 + new_w) / 2 + 3)
    # An arrow caught at the edge of the box is not text: trim it, then clear only the text rows.
    gray = img.convert("L")
    line = lambda y: sum(gray.getpixel((x, y)) < 140 for x in range(x0, x1)) > 0.6 * (x1 - x0)  # noqa: E731
    while line(y1):
        y1 -= 1
    while line(y0):
        y0 += 1
    draw.rectangle((min(x0 - 2, nx0), y0 - 2, max(x1 + 2, nx1), y1 + 1), fill="white")
    for lx in lines_x:   # dashed lifelines crossing the cleared area
        if min(x0, nx0) - 3 <= lx <= max(x1, nx1) + 3:
            for y in range(y0 - 2, y1 + 2):
                if (y // 5) % 2 == 0:
                    draw.line((lx, y, lx + 1, y), fill=BLACK)
    if align == "left":
        draw.multiline_text((x0, (y0 + y1) / 2), new, font=f, fill=BLACK, anchor="lm", spacing=4)
    else:
        draw.multiline_text(((x0 + x1) / 2, (y0 + y1) / 2), new, font=f, fill=BLACK, anchor="mm", align="center", spacing=4)


def patch(media: dict[str, bytes], name: str, out: str, edits: list, lifeline_rows=None) -> Path:
    img = Image.open(io.BytesIO(media[name])).convert("RGB")
    xs = []
    if lifeline_rows:
        lx = lifelines(img, lifeline_rows)
        xs = sorted(set(lx))
    for box, old, new, *opts in edits:
        o = opts[0] if opts else {}
        retype(img, box, old, new, lines_x=xs if o.get("lifelines") else (), bold=o.get("bold", False), align=o.get("align", "center"))
    path = OUT / out
    img.save(path, optimize=True)
    return path


# ------------------------------------------------------------------------------------- drawing

class Canvas:
    def __init__(self, w: int, h: int, size: int = 30):
        self.img = Image.new("RGB", (w, h), "white")
        self.d = ImageDraw.Draw(self.img)
        self.f = font(size)
        self.small = font(int(size * 0.8))

    def box(self, cx, cy, w, h, text, dashed=False, f=None, width=3):
        x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
        if dashed:
            self.dashed_rect(x0, y0, x1, y1, width)
        else:
            self.d.rectangle((x0, y0, x1, y1), outline=BLACK, width=width)
        self.d.multiline_text((cx, cy), text, font=f or self.f, fill=BLACK, anchor="mm", align="center", spacing=8)
        return (x0, y0, x1, y1)

    def dashed_rect(self, x0, y0, x1, y1, width=3, dash=18, gap=12):
        for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
            self.dashed_line(a, b, width, dash, gap)

    def dashed_line(self, a, b, width=3, dash=18, gap=12):
        (ax, ay), (bx, by) = a, b
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        n = 0.0
        while n < length:
            e = min(n + dash, length)
            self.d.line((ax + (bx - ax) * n / length, ay + (by - ay) * n / length,
                         ax + (bx - ax) * e / length, ay + (by - ay) * e / length), fill=BLACK, width=width)
            n += dash + gap

    def cylinder(self, cx, cy, w, h, text, width=3):
        e = 22
        x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
        self.d.rectangle((x0, y0 + e / 2, x1, y1 - e / 2), fill="white")
        self.d.line((x0, y0 + e / 2, x0, y1 - e / 2), fill=BLACK, width=width)
        self.d.line((x1, y0 + e / 2, x1, y1 - e / 2), fill=BLACK, width=width)
        self.d.arc((x0, y1 - e, x1, y1), 0, 180, fill=BLACK, width=width)
        self.d.ellipse((x0, y0, x1, y0 + e), outline=BLACK, width=width, fill="white")
        self.d.multiline_text((cx, cy + e / 3), text, font=self.f, fill=BLACK, anchor="mm", align="center", spacing=8)
        return (x0, y0, x1, y1)

    def arrow(self, a, b, dashed=False, label=None, width=3, head=20, label_side=1):
        (ax, ay), (bx, by) = a, b
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        ux, uy = (bx - ax) / length, (by - ay) / length
        end = (bx - ux * head, by - uy * head)
        if dashed:
            self.dashed_line(a, end, width, 14, 10)
        else:
            self.d.line((ax, ay, *end), fill=BLACK, width=width)
        px, py = -uy, ux
        self.d.polygon([(bx, by), (end[0] + px * head * 0.4, end[1] + py * head * 0.4),
                        (end[0] - px * head * 0.4, end[1] - py * head * 0.4)], fill=BLACK)
        if label:
            mx, my = (ax + bx) / 2, (ay + by) / 2
            self.d.text((mx + 14 * label_side, my), label, font=self.small, fill=BLACK, anchor="lm" if label_side > 0 else "rm")

    def frame(self, x0, y0, x1, y1, title, width=3):
        self.d.rectangle((x0, y0, x1, y1), outline=BLACK, width=width)
        self.d.text(((x0 + x1) / 2, y0 + 36), title, font=font(int(self.f.size * 1.15)), fill=BLACK, anchor="mm")


def technical_architecture() -> Path:
    c = Canvas(2950, 1330, 36)
    client = c.box(1180, 95, 840, 130, "Client web Angular 22\n(patient · thérapeute · administrateur)")
    c.box(2430, 95, 860, 130, "Observabilité : Actuator · journaux JSON\nidentifiant de corrélation par requête", dashed=True)
    c.arrow((1180, client[3]), (1180, 300), label="HTTPS · REST + WebSocket (STOMP) · JWT")
    c.frame(140, 300, 2810, 800, "Backend Spring Boot 4.1 — Java 25 · monolithe modulaire (Spring Modulith, 19 modules)")
    inner = [(520, "Sécurité\nJWT · rôles · relation de soin\nvérifiée dans chaque requête"),
             (1180, "Modules métier\nidentité · agenda · messagerie\nséances · suivi · facturation…"),
             (1840, "Module IA\nRAG · agent de sécurité\njournal intelligent · matching"),
             (2460, "Événements de domaine\n(publiés après commit,\ntraités de façon asynchrone)")]
    for x, t in inner:
        c.box(x, 565, 580, 210, t)
    c.arrow((810, 565), (890, 565))
    c.arrow((1470, 565), (1550, 565))
    c.d.text((1475, 745), "Les fournisseurs externes sont appelés derrière des interfaces (ports) ; chacun a un adaptateur de démonstration.",
             font=c.small, fill=BLACK, anchor="mm")
    bottom = [(330, "cyl", "PostgreSQL 17\n+ pgvector"), (900, "dash", "Ollama Cloud\ngpt-oss:120b"),
              (1430, "dash", "Ollama local\nbge-m3 (embeddings)"), (2110, "dash", "Paiement · vidéo · SMS (OTP)\ne-mail · Google / Apple"),
              (2650, "cyl", "Fichiers\n(stockage local)")]
    for x, kind, t in bottom:
        if kind == "cyl":
            c.cylinder(x, 1010, 400 if x < 500 else 300, 170, t)
        else:
            c.box(x, 1010, 470 if x < 2000 else 620, 150, t, dashed=True)
        c.arrow((x, 800), (x, 925 if kind == "cyl" else 935))
    c.d.text((1475, 1200), "Déploiement : Docker Compose (API, client web, base) · intégration continue : Jenkins",
             font=c.f, fill=BLACK, anchor="mm")
    c.dashed_rect(60, 1270, 110, 1300, 3, 12, 8)
    c.d.text((130, 1285), "service externe, remplaçable sans changer le code métier", font=c.small, fill=BLACK, anchor="lm")
    path = OUT / "architecture-technique.png"
    c.img.save(path, optimize=True)
    return path


def rag_pipelines() -> Path:
    c = Canvas(1850, 860, 26)
    W, H = 300, 100
    c.frame(370, 30, 1820, 235, "Indexation (asynchrone)", width=2)
    top = [(555, "Événement\n(journal, fiche, résumé)"), (925, "Contrôle\nconsentement"), (1290, "Découpage\n(≈ 280 mots)"), (1650, "Embedding\nbge-m3")]
    for i, (x, t) in enumerate(top):
        c.box(x, 160, W, H, t, width=2)
        if i:
            c.arrow((top[i - 1][0] + W / 2, 160), (x - W / 2, 160), width=2, head=16)
    c.arrow((1650, 210), (1650, 298), width=2, head=16)
    c.cylinder(1650, 355, 330, 115, "PostgreSQL + pgvector\n(patient_id, modèle)", width=2)
    c.frame(35, 435, 1820, 825, "Requête (synchrone)", width=2)
    row1 = [(565, "Question\npatient"), (925, "Garde-fou\nentrée"), (1290, "Embedding\nde la question"), (1650, "Recherche vectorielle\nfiltrée par patient")]
    for i, (x, t) in enumerate(row1):
        c.box(x, 565, W, H, t, width=2)
        if i:
            c.arrow((row1[i - 1][0] + W / 2, 565), (x - W / 2, 565), width=2, head=16)
    c.arrow((1650, 413), (1650, 513), dashed=True, width=2, head=16)
    row2 = [(1650, "Prompt borné\n+ 6 extraits max."), (1290, "LLM\ngpt-oss:120b"), (925, "Garde-fou\nsortie"), (565, "Réponse\n+ sources citées")]
    c.arrow((1650, 615), (1650, 702), width=2, head=16)
    for i, (x, t) in enumerate(row2):
        c.box(x, 752, W, H, t, width=2)
        if i:
            c.arrow((row2[i - 1][0] - W / 2, 752), (x + W / 2, 752), width=2, head=16)
    c.d.text((205, 752), "risque élevé :\nréponse bloquée,\nressources de crise", font=font(22), fill=BLACK, anchor="mm", align="center")
    c.arrow((925, 615), (300, 700), dashed=True, width=2, head=14)
    path = OUT / "pipelines-rag.png"
    c.img.save(path, optimize=True)
    return path


def main(original: Path) -> list[Path]:
    OUT.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(original) as z:
        media = {Path(n).name: z.read(n) for n in z.namelist() if n.startswith("word/media/")}
    made = [technical_architecture(), rag_pipelines()]
    # Figure 7.1 — one web client serves the three roles.
    made.append(patch(media, "image8.png", "architecture-fonctionnelle.png",
                      [((954, 158, 1068, 192), "(mobile)", "(web)")]))
    # Figure 6.2 — message bodies are stored in clear text (full-text search).
    made.append(patch(media, "image5.png", "modele-domaine.png",
                      [((1744, 1313, 1945, 1347), "body: Encrypted", "body: Text", {"align": "left"})]))
    # Figure 6.3 — the slot race is settled by a database constraint; the provider is generic.
    made.append(patch(media, "image6.png", "sequence-reservation.png", [
        ((902, 30, 1128, 80), "Stripe /\npasserelle", "Prestataire\nde paiement", {"bold": True}),
        ((526, 266, 880, 293), "verrou créneau (Redis, TTL 10 min)", "créneau réservé (contrainte d’exclusion en base)",
         {"lifelines": True, "align": "left"}),
    ], lifeline_rows=(1010, 1140)))
    # Figure 6.4 — the AI module (no gateway), real endpoint, vector search depth, no streaming.
    made.append(patch(media, "image7.png", "sequence-rag.png", [
        ((340, 35, 555, 76), "AI Gateway", "Module IA", {"bold": True}),
        ((185, 94, 428, 118), "POST /ai/chat (question)", "POST /ai/ask (question)"),
        ((560, 344, 900, 369), "search(patient_id, requête, k=20)", "search(patient_id, requête, k=6)", {"lifelines": True}),
        ((580, 396, 880, 418), "top-5 extraits après re-ranking", "extraits les plus proches (similarité ≥ 0,25)", {"lifelines": True}),
        ((735, 493, 1010, 516), "réponse candidate (stream)", "réponse candidate", {"lifelines": True}),
        ((505, 591, 668, 614), "OK / reformuler", "OK / bloquer"),
    ], lifeline_rows=(1000, 1095)))
    return made


if __name__ == "__main__":
    for p in main(Path(sys.argv[1])):
        print(p)
