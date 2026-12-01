"""Figures of the campaign document (matplotlib), one PNG per chart, in a shared palette."""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

INK = "#1F2A37"
MUTED = "#6B7280"
GRID = "#E5E7EB"
STATUS = {"PASSED": "#2E9E6B", "FAILED": "#D64545", "BLOCKED": "#F2A541", "IDLE": "#A3ACB9"}
STATUS_FR = {"PASSED": "Passés", "FAILED": "Échoués", "BLOCKED": "Bloqués", "IDLE": "Non exécutés"}
LEVELS = ["#3B5BDB", "#1098AD", "#7048E8", "#E8590C"]
SEVERITY = {"Bloquante": "#B42318", "Majeure": "#F79009", "Mineure": "#FDB022"}
ACCENT = "#3B5BDB"

plt.rcParams.update({
    "font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 10, "axes.edgecolor": GRID,
    "axes.labelcolor": INK, "xtick.color": MUTED, "ytick.color": MUTED, "axes.titleweight": "bold",
    "axes.titlesize": 12, "axes.titlecolor": INK, "axes.spines.top": False, "axes.spines.right": False,
    "figure.dpi": 100, "savefig.dpi": 200, "savefig.bbox": "tight", "legend.frameon": False,
})


def _save(fig, out: Path) -> Path:
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, facecolor="white")
    plt.close(fig)
    return out


def pyramid(levels: list[tuple[str, int]], out: Path, colors: list[str] | None = None) -> Path:
    """Cases per level, drawn as the test pyramid (top level first)."""
    fig, ax = plt.subplots(figsize=(7, 3.6))
    widest = max(n for _, n in levels)
    for i, (name, n) in enumerate(levels):
        width = 0.35 + 0.65 * n / widest
        ax.barh(i, width, left=(1 - width) / 2, height=0.82, color=(colors or LEVELS)[i], edgecolor="white")
        ax.text(0.5, i, f"{name} — {n} cas", ha="center", va="center", color="white", fontweight="bold")
    ax.set_xlim(0, 1)
    ax.set_ylim(-0.6, len(levels) - 0.4)
    ax.invert_yaxis()
    ax.axis("off")
    ax.set_title("Cas de test par niveau")
    return _save(fig, out)


def stacked_status(rows: list[tuple[str, dict[str, int]]], out: Path, title: str) -> Path:
    fig, ax = plt.subplots(figsize=(7.5, 0.6 + 0.62 * len(rows)))
    names = [r[0] for r in rows]
    left = [0] * len(rows)
    for status in ("PASSED", "FAILED", "BLOCKED", "IDLE"):
        values = [r[1].get(status, 0) for r in rows]
        bars = ax.barh(names, values, left=left, color=STATUS[status], label=STATUS_FR[status], edgecolor="white")
        for bar, v in zip(bars, values):
            if v:
                ax.text(bar.get_x() + bar.get_width() / 2, bar.get_y() + bar.get_height() / 2, str(v),
                        ha="center", va="center", color="white", fontsize=9, fontweight="bold")
        left = [a + b for a, b in zip(left, values)]
    ax.invert_yaxis()
    ax.set_xlabel("Nombre de cas")
    ax.grid(axis="x", color=GRID)
    ax.set_axisbelow(True)
    ax.legend(ncol=4, loc="upper center", bbox_to_anchor=(0.5, -0.18 if len(rows) > 2 else -0.35))
    ax.set_title(title)
    return _save(fig, out)


def donut(parts: list[tuple[str, int]], colors: list[str], out: Path, title: str, center: str = "") -> Path:
    fig, ax = plt.subplots(figsize=(5.2, 3.6))
    values = [v for _, v in parts]
    wedges, _ = ax.pie(values, colors=colors, startangle=90, counterclock=False,
                       wedgeprops={"width": 0.38, "edgecolor": "white", "linewidth": 2})
    ax.text(0, 0, center, ha="center", va="center", fontsize=15, fontweight="bold", color=INK)
    total = sum(values)
    ax.legend(wedges, [f"{n} — {v} ({100 * v / total:.0f} %)" for n, v in parts],
              loc="center left", bbox_to_anchor=(1, 0.5))
    ax.set_title(title)
    return _save(fig, out)


def grouped(categories: list[str], series: dict[str, list[float]], colors: list[str], out: Path, title: str,
            ylabel: str = "Nombre de cas", fmt: str = "{:g}", line: float | None = None) -> Path:
    fig, ax = plt.subplots(figsize=(7.5, 3.6))
    n = len(series)
    width = 0.8 / n
    for i, (name, values) in enumerate(series.items()):
        xs = [x + (i - (n - 1) / 2) * width for x in range(len(categories))]
        bars = ax.bar(xs, values, width=width * 0.95, color=colors[i], label=name)
        for bar, v in zip(bars, values):
            if v:
                ax.text(bar.get_x() + bar.get_width() / 2, v * 1.01 + 0.3, fmt.format(v).replace(".", ","), ha="center", fontsize=8,
                        color=MUTED)
    if line is not None:
        ax.axhline(line, color="#D64545", linestyle="--", linewidth=1.2)
        ax.text(-0.45, line + 1.5, f"seuil {line:g} %", color="#D64545", fontsize=8, ha="left")
    top = max(v for values in series.values() for v in values)
    ax.set_ylim(0, top * 1.18)
    ax.set_xticks(range(len(categories)), categories)
    ax.set_ylabel(ylabel)
    ax.grid(axis="y", color=GRID)
    ax.set_axisbelow(True)
    ax.legend(ncol=len(series), loc="upper center", bbox_to_anchor=(0.5, -0.1))
    ax.set_title(title)
    return _save(fig, out)


def hbars(items: list[tuple[str, float]], out: Path, title: str, xlabel: str, color: str = ACCENT,
          fmt: str = "{:g}", colors: list[str] | None = None, line: float | None = None) -> Path:
    fig, ax = plt.subplots(figsize=(7.5, 0.5 + 0.42 * len(items)))
    names = [n for n, _ in items]
    values = [v for _, v in items]
    bars = ax.barh(names, values, color=colors or color)
    for bar, v in zip(bars, values):
        ax.text(bar.get_width() + max(values) * 0.01, bar.get_y() + bar.get_height() / 2, fmt.format(v),
                va="center", fontsize=9, color=INK)
    if line is not None:
        ax.axvline(line, color="#D64545", linestyle="--", linewidth=1.2)
        ax.text(line, -0.75, f" seuil {fmt.format(line)}", color="#D64545", fontsize=8, va="bottom")
    ax.invert_yaxis()
    ax.set_xlabel(xlabel)
    ax.grid(axis="x", color=GRID)
    ax.set_axisbelow(True)
    ax.set_xlim(0, max(values + ([line] if line else [])) * 1.15)
    ax.set_title(title)
    return _save(fig, out)


def severity_by_status(data: dict[str, dict[str, int]], out: Path) -> Path:
    """Anomalies: one bar per severity, split open / fixed."""
    fig, ax = plt.subplots(figsize=(6.5, 3.2))
    names = list(SEVERITY)
    open_ = [data.get(s, {}).get("Ouverte", 0) for s in names]
    fixed = [data.get(s, {}).get("Corrigée", 0) for s in names]
    ax.bar(names, open_, color=[SEVERITY[s] for s in names], label="Ouvertes")
    ax.bar(names, fixed, bottom=open_, color="#2E9E6B", label="Corrigées et confirmées")
    for i, (o, f) in enumerate(zip(open_, fixed)):
        ax.text(i, o + f + 0.15, f"{o + f}", ha="center", fontweight="bold", color=INK)
    ax.set_ylabel("Anomalies")
    ax.set_ylim(0, max(o + f for o, f in zip(open_, fixed)) * 1.2)
    ax.grid(axis="y", color=GRID)
    ax.set_axisbelow(True)
    ax.legend(loc="upper left", bbox_to_anchor=(1, 1))
    ax.set_title("Anomalies par gravité")
    return _save(fig, out)


def trend(points: list[tuple[str, dict[str, int]]], out: Path) -> Path:
    """Statuses per Kiwi build, as stacked columns."""
    fig, ax = plt.subplots(figsize=(7.5, 3.6))
    labels = [p[0] for p in points]
    bottom = [0] * len(points)
    for status in ("PASSED", "FAILED", "BLOCKED", "IDLE"):
        values = [p[1].get(status, 0) for p in points]
        ax.bar(labels, values, bottom=bottom, color=STATUS[status], label=STATUS_FR[status], width=0.6)
        bottom = [a + b for a, b in zip(bottom, values)]
    for i, p in enumerate(points):
        executed = sum(v for k, v in p[1].items() if k in ("PASSED", "FAILED"))
        rate = 100 * p[1].get("PASSED", 0) / executed if executed else 0
        ax.text(i, bottom[i] + 3, f"{rate:.0f} % des cas exécutés passent", ha="center", fontsize=8.5, color=INK)
    ax.set_ylim(0, max(bottom) * 1.12)
    ax.set_ylabel("Exécutions")
    ax.grid(axis="y", color=GRID)
    ax.set_axisbelow(True)
    ax.legend(ncol=4, loc="upper center", bbox_to_anchor=(0.5, -0.12))
    ax.set_title("Résultats par build Kiwi")
    plt.setp(ax.get_xticklabels(), fontsize=8)
    return _save(fig, out)


def workflow(out: Path) -> Path:
    """The integrated workflow: sources → CI → results → Kiwi / Allure."""
    fig, ax = plt.subplots(figsize=(9, 4.4))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 5.7)
    ax.axis("off")

    def box(x, y, w, h, text, color, fg="white"):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.04,rounding_size=0.12",
                                    facecolor=color, edgecolor="none"))
        ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", color=fg, fontsize=8.5, fontweight="bold",
                wrap=True)

    def arrow(x1, y1, x2, y2):
        ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=12, color=MUTED, lw=1.3))

    box(0.1, 3.6, 2.0, 1.0, "Exigences + cas\ntests/kiwi/cases/*.yaml\n(source unique)", "#344054")
    box(0.1, 2.1, 2.0, 1.0, "Code + tests\n(Git, branche\ntest/campaign)", "#344054")
    box(2.8, 2.1, 1.9, 1.0, "Jenkins\n(Jenkinsfile)", "#C4320A")
    box(5.3, 3.95, 2.1, 0.75, "JUnit · Mockito\nTestcontainers", LEVELS[0])
    box(5.3, 3.1, 2.1, 0.75, "REST Assured · IA réelle", LEVELS[1])
    box(5.3, 2.25, 2.1, 0.75, "Playwright · GraphWalker", LEVELS[2])
    box(5.3, 1.4, 2.1, 0.75, "JMeter · ZAP · SonarQube", LEVELS[3])
    box(8.0, 3.3, 1.9, 1.1, "Kiwi TCMS\nplans · runs · bugs", "#2E9E6B")
    box(8.0, 1.6, 1.9, 1.1, "Allure\nrapport enrichi", "#7048E8")
    box(2.8, 0.25, 4.6, 0.7, "Stack de test Docker Compose : API, front, base, IA", "#667085")
    ax.add_patch(FancyArrowPatch((1.1, 4.6), (8.95, 4.4), connectionstyle="arc3,rad=-0.12", arrowstyle="-|>",
                                 mutation_scale=12, color=MUTED, lw=1.3))
    ax.text(5.05, 5.35, "sync_kiwi.py : cas, plans, priorités, étiquettes", ha="center", fontsize=8, color=MUTED)
    arrow(2.1, 2.6, 2.8, 2.6)
    for y in (4.32, 3.47, 2.62, 1.77):
        arrow(4.7, 2.6, 5.3, y)
        arrow(7.4, y, 8.0, 3.85 if y > 2.9 else 2.15)
    arrow(5.05, 1.1, 5.05, 1.4)
    ax.text(8.95, 2.95, "push_results.py", ha="center", fontsize=8, color=MUTED)
    ax.text(8.95, 1.35, "enrich_allure.py", ha="center", fontsize=8, color=MUTED)
    ax.set_title("Le workflow de test intégré")
    return _save(fig, out)


def heatmap(rows: list[str], cols: list[str], values: list[list[int]], out: Path, title: str) -> Path:
    """Levels × types: how many cases sit in each cell (a case can count in several types)."""
    import numpy as np

    data = np.array(values, dtype=float)
    fig, ax = plt.subplots(figsize=(8.6, 3.5))
    cmap = matplotlib.colors.LinearSegmentedColormap.from_list("plan", ["#ffffff", "#dbe4ff", "#748ffc", "#3b5bdb"])
    ax.imshow(data, cmap=cmap, aspect="auto", vmin=0, vmax=max(1, data.max()))
    ax.set_xticks(range(len(cols)), cols)
    ax.set_yticks(range(len(rows)), rows)
    ax.tick_params(length=0)
    for spine in ax.spines.values():
        spine.set_visible(False)
    for i in range(len(rows)):
        for j in range(len(cols)):
            v = int(data[i, j])
            ax.text(j, i, str(v) if v else "—", ha="center", va="center", fontsize=12, fontweight="bold",
                    color="white" if v > data.max() * 0.55 else INK)
    ax.set_xticks(np.arange(-.5, len(cols)), minor=True)
    ax.set_yticks(np.arange(-.5, len(rows)), minor=True)
    ax.grid(which="minor", color="white", linewidth=3)
    ax.tick_params(which="minor", length=0)
    ax.xaxis.tick_top()
    ax.set_title(title, pad=34)
    return _save(fig, out)
