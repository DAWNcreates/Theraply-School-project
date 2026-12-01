"""Builds tests/docs/Theraply-campagne-de-test.docx: the whole campaign, explained, with figures.

Data come from the campaign itself — cases and requirements (tests/kiwi), anomaly register,
measured durations, JaCoCo — and the statuses from Kiwi TCMS (reference build 2026-10-19).
Screenshots of Allure, Kiwi and Jenkins are taken by tests/reporting/screenshots.mjs.

    tests/kiwi/.venv/Scripts/python tests/docs/document/build.py
"""

from __future__ import annotations

import csv
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import yaml
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = Path(__file__).resolve().parent
TESTS = HERE.parents[1]
ROOT = TESTS.parent
sys.path.insert(0, str(TESTS / "kiwi"))
sys.path.insert(0, str(HERE))

import charts  # noqa: E402
from campaign import load  # noqa: E402

FIG = HERE / "figures"
SHOTS = TESTS / "reporting" / "shots"
OUT = TESTS / "docs" / "Theraply-campagne-de-test.docx"
REFERENCE = "2026-10-19"
ACCENT = RGBColor(0x3B, 0x5B, 0xDB)
INK = RGBColor(0x1F, 0x2A, 0x37)
MUTED = RGBColor(0x6B, 0x72, 0x80)
LEVEL_NAMES = {"unitaire": "Unitaire", "integration": "Intégration / API", "systeme": "Système",
               "acceptation": "Acceptation"}

# --------------------------------------------------------------------------------------------- data

campaign = load()
cases = campaign.cases
anomalies = yaml.safe_load((TESTS / "kiwi" / "anomalies.yaml").read_text(encoding="utf-8"))
durations = yaml.safe_load((TESTS / "kiwi" / "durations.yaml").read_text(encoding="utf-8"))


def kiwi_data():
    """Statuses per case for the reference build, and status counts per build (history)."""
    from sync_kiwi import connect, read_env

    rpc = connect(read_env())
    status_of: dict[str, str] = {}
    for e in rpc.TestExecution.filter({"build__name": REFERENCE}):
        status_of[e["case__summary"].split(" — ")[0]] = e["status__name"]
    history = []
    names = ["2026-10-18", REFERENCE] + [f"{REFERENCE}-repetition-{i}" for i in range(1, 6)]
    for name in names:
        executions = rpc.TestExecution.filter({"build__name": name})
        if executions:
            label = {"2026-10-18": "18/10\nsans modèle", REFERENCE: "19/10\nréférence"}.get(
                name, "Répétition " + name.rsplit("-", 1)[-1])
            history.append((label, Counter(e["status__name"] for e in executions)))
    return status_of, history


status_of, history = kiwi_data()
status = lambda c: status_of.get(c.id, "IDLE")  # noqa: E731


def coverage():
    rows = list(csv.DictReader((HERE / "jacoco-2026-10-19.csv").open(encoding="utf-8")))

    def pct(f, kind):
        c = sum(int(r[f"{kind}_COVERED"]) for r in rows if f(r))
        m = sum(int(r[f"{kind}_MISSED"]) for r in rows if f(r))
        return 100 * c / (c + m)

    scopes = [("Tout le code", lambda r: True), ("Couche domain", lambda r: r["PACKAGE"].endswith(".domain")),
              ("Couche application", lambda r: r["PACKAGE"].endswith(".application"))]
    return {name: {k: pct(f, k) for k in ("LINE", "BRANCH", "INSTRUCTION")} for name, f in scopes}


cov = coverage()

# ---------------------------------------------------------------------------------------- figures


def figures() -> dict[str, Path]:
    f: dict[str, Path] = {}
    per_level = [(LEVEL_NAMES[p.key], len(p.cases)) for p in campaign.plans]
    f["pyramid"] = charts.pyramid(list(reversed(per_level)), FIG / "pyramide.png", list(reversed(charts.LEVELS)))
    rows = [(LEVEL_NAMES[p.key], Counter(status(c) for c in p.cases)) for p in campaign.plans]
    rows.append(("Total", Counter(status(c) for c in cases)))
    f["status"] = charts.stacked_status(rows, FIG / "statuts-niveaux.png",
                                        f"Résultats par niveau — build de référence {REFERENCE}")
    types = Counter(c.type for c in cases)
    f["types"] = charts.donut(list(types.most_common()), ["#3B5BDB", "#1098AD", "#7048E8"], FIG / "types.png",
                              "Cas par type de test", f"{len(cases)}\ncas")
    modes = Counter(c.mode for c in cases)
    f["modes"] = charts.donut(list(modes.most_common()), ["#2E9E6B", "#A3ACB9"], FIG / "modes.png",
                              "Automatisés et manuels", f"{100 * modes['Automatisé'] / len(cases):.0f} %\nauto.")
    f["priorities"] = charts.grouped(
        [LEVEL_NAMES[p.key] for p in campaign.plans],
        {pr: [sum(1 for c in p.cases if c.priorite == pr) for p in campaign.plans] for pr in ("P1", "P2", "P3")},
        ["#B42318", "#F79009", "#98A2B3"], FIG / "priorites.png", "Priorités par niveau (P1 = critique)")
    tools = Counter(c.outil.split(" (")[0].split(" + ")[0] for c in cases)
    f["tools"] = charts.hbars(tools.most_common(), FIG / "outils.png", "Cas par outil principal", "Nombre de cas")
    techniques = Counter(re.sub(r" \(.*\)$", "", c.technique) for c in cases).most_common(12)
    f["techniques"] = charts.hbars(techniques, FIG / "techniques.png", "Techniques de conception les plus utilisées",
                                   "Nombre de cas", color="#1098AD")
    sev = defaultdict(Counter)
    for a in anomalies:
        sev[a["gravite"]]["Corrigée" if a["statut"].startswith("Corrigée") else "Ouverte"] += 1
    f["severity"] = charts.severity_by_status(sev, FIG / "anomalies-gravite.png")
    by_tool = Counter((a.get("outil") or a["trouvee_par"]).split(" (")[0].split(" / ")[0].split(" + ")[0]
                      for a in anomalies)
    f["anomaly_tools"] = charts.hbars(by_tool.most_common(), FIG / "anomalies-outils.png",
                                      "Qui a trouvé les anomalies ?", "Anomalies", color="#D64545")
    f["coverage"] = charts.grouped(
        list(cov), {"Lignes": [v["LINE"] for v in cov.values()], "Branches": [v["BRANCH"] for v in cov.values()],
                    "Instructions": [v["INSTRUCTION"] for v in cov.values()]},
        ["#3B5BDB", "#1098AD", "#7048E8"], FIG / "couverture.png", "Couverture du code (JaCoCo)",
        ylabel="%", fmt="{:.1f} %", line=80)
    f["perf"] = charts.hbars(
        [("Connexion (20 VU)", 108), ("Découverte (50 VU)", 300), ("Matching (50 VU)", 480),
         ("Tableau de bord (15 VU)", 20), ("Question à l'IA (3 VU, vrai modèle)", 4657)],
        FIG / "perf.png", "Temps de réponse p95 (JMeter)", "millisecondes", color="#E8590C", fmt="{:g} ms")
    f["experiment"] = charts.grouped(
        ["Étapes par échec", "Artefacts consultés", "Changements d'outil"],
        {"Workflow éclaté": [6, 5, 4], "Workflow intégré (Kiwi)": [2, 1, 0]}, ["#A3ACB9", "#2E9E6B"],
        FIG / "experience.png", "Analyser un échec : éclaté vs intégré", ylabel="Nombre")
    if history:
        f["trend"] = charts.trend(history, FIG / "builds.png")
    f["workflow"] = charts.workflow(FIG / "workflow.png")
    return f


# ---------------------------------------------------------------------------------- docx helpers

doc = Document()


def shade(cell, hex_color: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def runs(paragraph, text: str, size: float | None = None, color: RGBColor | None = None) -> None:
    """Adds text where **x** is bold and `x` is code."""
    for part in re.split(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)", text):
        if not part:
            continue
        if part.startswith("**"):
            run = paragraph.add_run(part[2:-2])
            run.bold = True
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            run = paragraph.add_run(part[1:-1])
            run.italic = True
        elif part.startswith("`"):
            run = paragraph.add_run(part[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(9)
            run.font.color.rgb = RGBColor(0xC4, 0x32, 0x0A)
            continue
        else:
            run = paragraph.add_run(part)
        if size:
            run.font.size = Pt(size)
        if color:
            run.font.color.rgb = color


def h(text: str, level: int = 1) -> None:
    doc.add_heading(text, level=level)


def p(text: str, style: str | None = None, align=None) -> None:
    para = doc.add_paragraph(style=style)
    runs(para, text)
    if align:
        para.alignment = align


def bullets(items: list[str]) -> None:
    for item in items:
        para = doc.add_paragraph(style="List Bullet")
        runs(para, item)


def numbered(items: list[str]) -> None:
    for n, item in enumerate(items, 1):
        para = doc.add_paragraph()
        para.paragraph_format.left_indent = Cm(0.9)
        para.paragraph_format.first_line_indent = Cm(-0.6)
        runs(para, f"**{n}.** {item}")


STATUS_COLORS = {"Passé": "2E9E6B", "Échoué": "D64545", "Bloqué": "F2A541", "Non exécuté": "6B7280",
                 "Ouverte": "D64545", "Corrigée": "2E9E6B", "Bloquante": "B42318", "Majeure": "C4320A"}


def table(header: list[str] | None, rows: list[list], widths: list[float] | None = None, size: float = 9,
          key_column: bool = False) -> None:
    t = doc.add_table(rows=1 if header else 0, cols=len(header or rows[0]))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, text in enumerate(header or []):
        cell = t.rows[0].cells[i]
        cell.text = ""
        runs(cell.paragraphs[0], str(text), size=size, color=RGBColor(0xFF, 0xFF, 0xFF))
        for r in cell.paragraphs[0].runs:
            r.bold = True
        shade(cell, "3B5BDB")
    for n, row in enumerate(rows):
        cells = t.add_row().cells
        for i, text in enumerate(row):
            cells[i].text = ""
            color = STATUS_COLORS.get(str(text))
            runs(cells[i].paragraphs[0], str(text), size=size, color=RGBColor.from_string(color) if color else None)
            if color:
                for r in cells[i].paragraphs[0].runs:
                    r.bold = True
            if key_column and i == 0:
                shade(cells[i], "E0E7FF")
            elif n % 2:
                shade(cells[i], "F3F5FF")
    if widths:
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Cm(w)
    doc.add_paragraph()


def callout(title: str, text: str, color: str = "EEF2FF", border: str = "3B5BDB") -> None:
    """A shaded box: "En clair" explanations for the reader who is not a tester."""
    t = doc.add_table(rows=1, cols=1)
    cell = t.rows[0].cells[0]
    shade(cell, color)
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    for side in ("left",):
        b = OxmlElement(f"w:{side}")
        b.set(qn("w:val"), "single")
        b.set(qn("w:sz"), "24")
        b.set(qn("w:color"), border)
        borders.append(b)
    for side in ("top", "bottom", "right"):
        b = OxmlElement(f"w:{side}")
        b.set(qn("w:val"), "nil")
        borders.append(b)
    tc_pr.append(borders)
    cell.text = ""
    head = cell.paragraphs[0]
    run = head.add_run(title)
    run.bold = True
    run.font.color.rgb = RGBColor.from_string(border)
    for line in text.split("\n"):
        para = cell.add_paragraph()
        runs(para, line, size=10)
    doc.add_paragraph()


def figure(path: Path | None, caption: str, width: float = 15.5) -> None:
    if not path or not path.exists():
        p(f"*(Figure non disponible : {caption})*")
        return
    doc.add_picture(str(path), width=Cm(width))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap = doc.add_paragraph()
    run = cap.add_run(caption)
    run.italic = True
    run.font.size = Pt(9)
    run.font.color.rgb = MUTED
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER


def shot(name: str, caption: str) -> None:
    path = SHOTS / f"{name}.png"
    if path.exists():
        figure(path, caption, width=16)


def page_break() -> None:
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def toc() -> None:
    para = doc.add_paragraph()
    run = para.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = 'TOC \\o "1-2" \\h \\z \\u'
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "Le sommaire se met à jour à l'ouverture (ou clic droit → Mettre à jour les champs)."
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    for el in (begin, instr, sep, text, end):
        run._r.append(el)
    settings = doc.settings.element
    update = OxmlElement("w:updateFields")
    update.set(qn("w:val"), "true")
    settings.append(update)


def setup() -> None:
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    for side in ("left_margin", "right_margin"):
        setattr(section, side, Cm(2.2))
    section.top_margin = section.bottom_margin = Cm(2)
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(5)
    for level, size in ((1, 18), (2, 13.5), (3, 11.5)):
        style = doc.styles[f"Heading {level}"]
        style.font.name = "Calibri"
        style.font.size = Pt(size)
        style.font.color.rgb = ACCENT if level < 3 else INK
        style.paragraph_format.space_before = Pt(14 if level == 1 else 10)
    footer = section.footer.paragraphs[0]
    runs(footer, "Theraply — campagne de test · document de synthèse", size=8, color=MUTED)


# --------------------------------------------------------------------------------------- content


def title_page() -> None:
    for _ in range(5):
        doc.add_paragraph()
    para = doc.add_paragraph()
    run = para.add_run("Theraply")
    run.font.size = Pt(36)
    run.bold = True
    run.font.color.rgb = ACCENT
    para = doc.add_paragraph()
    run = para.add_run("Campagne de test — tout ce qui a été fait, expliqué")
    run.font.size = Pt(18)
    run.font.color.rgb = INK
    doc.add_paragraph()
    p(f"Niveaux, types, priorités, techniques, outils, résultats et anomalies — {len(cases)} cas de test, "
      f"{len(campaign.requirements)} exigences, {len(anomalies)} anomalies.")
    p(f"Campagne des 18 et 19 octobre 2026 · document généré le {date.today():%d/%m/%Y} "
      "par `tests/docs/document/build.py`.")
    doc.add_paragraph()
    t = doc.add_table(rows=1, cols=4)
    stats = [(str(len(cases)), "cas de test"), (f"{sum(1 for c in cases if status(c) == 'PASSED')}", "passés"),
             (str(len(anomalies)), "anomalies"), (f"{cov['Tout le code']['LINE']:.0f} %", "couverture lignes")]
    for cell, (big, small) in zip(t.rows[0].cells, stats):
        shade(cell, "EEF2FF")
        cell.text = ""
        r = cell.paragraphs[0].add_run(big)
        r.font.size = Pt(22)
        r.bold = True
        r.font.color.rgb = ACCENT
        cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
        s = cell.add_paragraph()
        s.alignment = WD_ALIGN_PARAGRAPH.CENTER
        runs(s, small, size=9, color=MUTED)
    page_break()
    h("Sommaire", 1)
    toc()
    page_break()


def how_to_read() -> None:
    h("Comment lire ce document", 1)
    p("Ce document raconte toute la campagne de test de Theraply : ce qui a été testé, comment, avec quels "
      "outils, pourquoi ces choix, et ce que l'on a trouvé. Il est écrit pour être compris sans être "
      "testeur, puis présenté à un jury.")
    callout("En clair", "Les encadrés bleus « En clair » reformulent l'idée sans jargon.\n"
            "Les tableaux et figures donnent les chiffres exacts ; ils viennent tous de la campagne elle-même "
            "(Kiwi TCMS, rapports des outils), pas d'estimations.")
    table(["Si vous voulez…", "Allez à"], [
        ["Comprendre le vocabulaire (niveau, type, priorité…)", "§ 3 Les notions clés"],
        ["Savoir ce que fait chaque outil et pourquoi il a été choisi", "§ 5 Les outils"],
        ["Voir comment tout est relié", "§ 6 Le workflow intégré"],
        ["Les résultats et les anomalies", "§ 7 et § 8"],
        ["Le verdict et les recommandations", "§ 11"],
        ["Relancer quelque chose", "Annexe A"],
    ], [8, 8])


def project() -> None:
    h("1. Le projet testé", 1)
    p("**Theraply** est une plateforme de téléconsultation en santé mentale. Elle sert quatre publics : les "
      "**patients** (inscription, choix d'un thérapeute, rendez-vous, séances vidéo, messagerie, journal "
      "personnel, humeur, fiches de travail), les **thérapeutes** (disponibilités, dossiers, notes privées), "
      "l'**administration** (vérification des thérapeutes, modération, incidents de sécurité) et des "
      "**services d'IA** (recommandation de thérapeutes, assistant qui répond à partir du journal du "
      "patient, analyse du journal, détection des messages à risque).")
    table(["Élément", "Technologie"], [
        ["API (backend)", "Spring Boot 4.1.1, Java 25 — « monolithe modulaire » de 19 modules"],
        ["Base de données", "PostgreSQL 17 + pgvector (recherche par similarité pour l'IA)"],
        ["Application web", "Angular 22 (patient, thérapeute, administrateur)"],
        ["Modèle de langage", "Ollama Cloud, modèle gpt-oss:120b — réel, jamais simulé"],
        ["Embeddings (vecteurs de texte)", "Ollama local, modèle bge-m3 (1 024 dimensions, français et anglais)"],
    ], [5, 11])
    callout("Pourquoi c'est un projet exigeant à tester",
            "Il manipule des **données de santé** (secret, consentement, droit à l'effacement), il contient de "
            "l'**IA** dont les réponses varient d'un appel à l'autre, et des **situations de crise** (un message "
            "suicidaire doit toujours être détecté). Une erreur peut nuire à une personne réelle : c'est pourquoi "
            "le projet fixe 13 règles non négociables (N1 à N13) que la campagne a vérifiées.")


def approach() -> None:
    h("2. La démarche : 11 phases", 1)
    p("La campagne suit la stratégie `docs/strategie-de-test/TEST_STRATEGY.md` et le guide de lancement "
      "`docs/strategie-de-test/KICKOFF_PROMPT.md`. Chaque phase produit un livrable vérifiable.")
    table(["Phase", "Ce qui a été fait", "Livrable"], [
        ["0 — Découverte", "Lecture du code et du cahier des charges (BRIEF), carte des modules et des risques",
         "reports/phase-0-decouverte.md"],
        ["1 — Infrastructure", "Stack de test Docker isolée, Kiwi, SonarQube, Jenkins", "tests/infra/, phase-1"],
        ["2 — Plan de test", "97 exigences, 157 cas, matrice de traçabilité, import dans Kiwi",
         "requirements.md, test-plan.md, Kiwi"],
        ["3 — Unitaire + TDD", "Tests de la logique métier ; une fonctionnalité développée en TDD", "phase-3, tdd.md"],
        ["4–5 — Intégration, API, IA", "Tests de l'API déployée et de l'IA réelle, pannes réelles",
         "phase-4-5-api-ia.md"],
        ["6 — Système (E2E)", "Parcours complets dans un vrai navigateur", "phase-6-e2e.md"],
        ["7 — Non fonctionnel", "Charge, sécurité, qualité du code", "phase-7-non-fonctionnel.md"],
        ["8 — Model-Based Testing", "Tests générés depuis un modèle du cycle de vie d'un rendez-vous", "mbt.md"],
        ["9 — Intégration continue", "Pipeline Jenkins de bout en bout, envoi automatique à Kiwi", "phase-9-ci.md"],
        ["10 — Métriques et synthèse", "Métriques, expérience de comparaison, bilan", "metrics.md, final-summary.md"],
    ], [3.6, 8.2, 4.6])
    h("Les règles de la campagne", 2)
    bullets([
        "**Données fictives uniquement** : aucun vrai patient ; toutes les adresses finissent par `@example.test`.",
        "**IA réelle, jamais mockée** : les tests appellent le vrai modèle. Quand il était indisponible, les cas "
        "concernés ont été marqués **bloqués**, pas simulés.",
        "**On ne corrige pas l'application pour faire passer un test** : un test en échec reste en échec et "
        "l'anomalie est documentée. Seules exceptions, demandées ou justifiées : trois corrections confirmées "
        "(ANO-01, 02, 03) et une fonctionnalité de testabilité développée en TDD (horloge de démonstration).",
        "**Outils gratuits** ; ZAP uniquement contre l'instance locale ; chaque test automatisé porte "
        "l'identifiant de son cas (`TC-…`).",
    ])


def notions() -> None:
    h("3. Les notions clés", 1)
    h("3.1 Les niveaux de test", 2)
    p("Un **niveau** dit *à quelle échelle* on teste : un morceau de code isolé, plusieurs morceaux ensemble, "
      "l'application entière, ou l'application du point de vue de son utilisateur.")
    levels = {p.key: len(p.cases) for p in campaign.plans}
    table(["Niveau", "Ce qu'on teste", "Exemple dans Theraply", "Cas"], [
        ["1 · Unitaire", "Une règle ou une classe, sans base ni réseau", "« Le patient peut annuler à 24 h 00 mais "
         "pas à 23 h 59 » (TC-UNIT-PAT-005)", levels["unitaire"]],
        ["2 · Intégration / API", "Des modules ensemble, à travers l'API et la base", "« Un patient ne retrouve "
         "jamais les écrits d'un autre via l'IA » (TC-API-IA-005)", levels["integration"]],
        ["3 · Système", "L'application complète comme un utilisateur (navigateur), plus charge et sécurité",
         "« Inscription → choix du thérapeute → réservation » dans Chrome (TC-E2E-PAT-001)", levels["systeme"]],
        ["4 · Acceptation", "Ce que le client et la réglementation exigent", "« Une note privée n'apparaît nulle "
         "part côté patient » (TC-ACC-NF-006)", levels["acceptation"]],
    ], [3, 4.5, 6.8, 1.2])
    figure(FIGS["pyramid"], "Figure 1 — Cas de test par niveau. Sous les 28 cas unitaires tournent en plus les 867 "
                            "tests JUnit automatiques du projet : la base de la pyramide est bien la plus large.", 13)
    callout("En clair", "Plus on monte, plus un test est réaliste… mais lent et fragile. On en met donc beaucoup en "
            "bas (rapides, précis) et peu en haut (chers, mais ce sont eux qui voient les vrais problèmes de "
            "l'utilisateur). Ici le niveau 2 est le plus large, parce que l'essentiel des risques de Theraply "
            "(sécurité, IA, données) se joue dans l'API.")
    h("3.2 Les types de test", 2)
    p("Le **type** dit *quelle qualité* on vérifie.")
    bullets([
        "**Fonctionnel** : l'application fait-elle ce qui est demandé ? (réserver, partager, refuser un accès…)",
        "**Non fonctionnel** : *comment* elle le fait — performance (charge), sécurité, fiabilité, utilisabilité, "
        "accessibilité, exploitation (démarrage, pannes).",
        "**Structurel (boîte blanche)** : on teste à partir du code lui-même (règles d'architecture, couverture, "
        "configuration).",
    ])
    figure(FIGS["types"], "Figure 2 — Répartition des cas par type.", 11)
    h("3.3 Les priorités", 2)
    table(["Priorité", "Signification", "Exemples"], [
        ["P1 — critique", "Un échec met en danger une personne, ses données ou la loi", "Isolation des données, "
         "détection du risque, autorisations, consentement"],
        ["P2 — importante", "Un échec gêne fortement l'usage", "Réservation, messagerie, citations de l'IA"],
        ["P3 — normale", "Un échec est un inconfort", "Libellés, tri, confort d'affichage"],
    ], [3, 6, 7])
    figure(FIGS["priorities"], "Figure 3 — Priorités par niveau : la moitié des cas sont P1, concentrés sur l'API.")
    h("3.4 Les techniques de conception", 2)
    p("Une **technique** est la méthode utilisée pour choisir les valeurs à tester, pour trouver le plus de "
      "défauts avec le moins de cas.")
    table(["Technique", "Idée", "Exemple"], [
        ["Partitions d'équivalence", "Regrouper les entrées qui se comportent pareil et tester un représentant "
         "par groupe", "Âge : mineur / majeur"],
        ["Valeurs limites", "Les erreurs se cachent aux bords : tester juste avant, sur, juste après",
         "Annulation à 23 h 59 / 24 h 00"],
        ["Table de décision", "Toutes les combinaisons de conditions", "Consentement × activation de l'IA"],
        ["Transitions d'état", "Tester chaque passage autorisé et interdit d'un état à l'autre",
         "Rendez-vous demandé → confirmé → terminé"],
        ["Cas d'erreur (adversarial)", "Essayer volontairement de tricher", "Injection de consigne dans une question"],
        ["Injection de panne réelle", "Couper vraiment un service et observer", "Embeddings arrêtés"],
        ["Model-Based Testing", "Décrire le comportement par un modèle et générer les tests", "Cycle du rendez-vous"],
    ], [4, 7, 5])
    figure(FIGS["techniques"], "Figure 4 — Les techniques les plus utilisées dans les 157 cas.")
    h("3.5 Manuel ou automatisé, et les suites", 2)
    p(f"**{sum(1 for c in cases if c.automated)} cas sont automatisés** : un programme les exécute et compare le "
      f"résultat. **{sum(1 for c in cases if not c.automated)} sont manuels** : ils demandent un jugement humain "
      "(utilisabilité, ton de l'IA, accessibilité). Les cas automatisés sont rangés en **suites** : `smoke` "
      "(vérifications rapides à chaque modification), `regression` (tout l'automatisé, par défaut) et "
      "`nightly` (régression + charge + sécurité, la nuit).")
    figure(FIGS["modes"], "Figure 5 — 92 % des cas sont automatisés.", 10)
    h("3.6 Les statuts d'une exécution", 2)
    table(["Statut", "Ce qu'il veut dire"], [
        ["Passé", "Le résultat observé est le résultat attendu."],
        ["Échoué", "Le résultat diffère : on a trouvé un défaut, consigné comme **anomalie** (ANO-xx)."],
        ["Bloqué", "Le cas n'a pas pu s'exécuter (ex. : clé de l'IA refusée). Ce n'est pas un défaut de l'application."],
        ["Non exécuté", "Le cas existe mais n'a pas été joué (ici : cas exigeant de vraies personnes)."],
    ], [3, 13])


def requirements_and_cases() -> None:
    h("4. Exigences et cas de test", 1)
    p(f"Tout part des **exigences** : {len(campaign.requirements)} phrases vérifiables tirées du cahier des charges "
      "(`tests/docs/requirements.md`), chacune avec son identifiant (REQ-PAT-14, REQ-IA-RAG-02…). Chaque exigence "
      "est couverte par au moins un **cas de test** ; la matrice de traçabilité (`traceability-matrix.md`) donne "
      "le lien dans les deux sens.")
    callout("En clair", "Une exigence dit *ce qui doit être vrai*. Un cas de test dit *comment on va le vérifier*. "
            "Grâce à la traçabilité, quand un test échoue, on sait immédiatement quelle promesse du produit "
            "n'est pas tenue.")
    h("4.1 Ce que contient chaque cas", 2)
    example = next(c for c in cases if c.id == "TC-UNIT-PAT-005")
    table(["Champ", "Rôle", f"Exemple : {example.id}"], [
        ["Description", "Ce que le cas vérifie, en une phrase", example.description],
        ["Priorité", "P1 / P2 / P3", example.priority_label],
        ["Condition de test", "La situation précise visée", example.condition],
        ["Données de test", "Les valeurs fictives utilisées", example.donnees],
        ["Mode", "Manuel ou automatisé", example.mode],
        ["Affectation", "Qui l'exécute", example.assignee],
        ["Préconditions", "Ce qui doit être vrai avant", example.effective_preconditions],
        ["Étapes", "Les actions, dans l'ordre", " ; ".join(example.etapes)],
        ["Résultat attendu", "Ce qui doit se produire", example.attendu],
        ["Résultat observé", "Ce qui s'est produit (rempli par Kiwi à chaque exécution)", "Passé — voir Kiwi"],
        ["Postconditions", "L'état laissé après le cas", example.postconditions],
    ], [3.2, 4.3, 8.9], size=8.5)
    p("Les 157 cas sont écrits une seule fois, en YAML (`tests/kiwi/cases/*.yaml`) : de cette source unique sont "
      "générés le plan de test, la matrice de traçabilité, les cas dans Kiwi et les étiquettes du rapport Allure. "
      "La liste complète est en annexe C.")
    figure(FIGS["tools"], "Figure 6 — Cas par outil principal.")


TOOLS = [
    ("Kiwi TCMS 16.5", "Gestion des tests",
     "Le « tableau de bord » central : exigences, plans, cas, exécutions (runs), anomalies (bugs), historique et "
     "graphiques.",
     "Gratuit et open source, auto-hébergé (les données restent sur le poste), API XML-RPC complète qui permet de "
     "tout automatiser, ce qui le rend intégrable à la CI — contrairement à un tableur.",
     "Conteneur Docker (https://localhost:8444). `sync_kiwi.py` crée les 4 plans et le plan maître, les 157 cas "
     "avec priorité, catégorie (type), composant (domaine) et étiquettes (niveau, type, mode, outil, suite). "
     "`push_results.py` crée un run par plan et par build, met chaque statut, ajoute la preuve en commentaire et "
     "relie l'anomalie (bug) à l'exécution en échec.",
     "5 plans, 157 cas, des runs par build (18/10, 19/10, répétitions, Jenkins), 20 bugs liés."),
    ("JUnit 5 + Mockito + Testcontainers + JaCoCo", "Unitaire et intégration (boîte blanche)",
     "JUnit exécute les tests Java ; Mockito remplace une dépendance par un double contrôlé ; Testcontainers lance "
     "une vraie base PostgreSQL jetable pour chaque suite ; JaCoCo mesure les lignes de code exécutées.",
     "Standards de l'écosystème Spring ; Testcontainers évite les fausses bases en mémoire qui cachent des défauts.",
     "`./mvnw -Pci verify` : 867 tests, règles d'architecture (ModularityTests), seuil de couverture 80 % "
     "imposé au build. Les nouveaux tests portent le cas dans leur nom (`@DisplayName(\"TC-UNIT-…\")`).",
     "867 tests, 0 échec ; couverture 86 % des lignes ; ANO-05 reproduite en CI."),
    ("REST Assured 6.0.1 + validateur OpenAPI", "Intégration / API, IA réelle",
     "Bibliothèque Java qui appelle l'API comme le ferait un client et vérifie les réponses ; le validateur compare "
     "chaque réponse au contrat OpenAPI.",
     "Lisible (given/when/then), s'intègre à JUnit et Allure ; le contrat garantit que le front et l'API parlent la "
     "même langue.",
     "Tests étiquetés `deployed`, lancés contre la stack déployée (`./mvnw -Pcampaign test`), avec lecture de la "
     "base (JDBC) quand il faut prouver ce qui est — ou n'est pas — stocké.",
     "34 tests ; IA réelle ; pannes réelles du modèle et des embeddings ; ANO-04, 06, 17, 18, 20."),
    ("Ollama (gpt-oss:120b, bge-m3)", "Services d'IA testés",
     "Le vrai modèle de langage (Ollama Cloud) et le vrai modèle d'embeddings (Ollama local).",
     "Règle de la campagne : l'IA n'est jamais simulée — un faux modèle aurait masqué 4 anomalies.",
     "Clé dans `.env` ; quand elle était refusée, les cas IA s'interrompaient en BLOCKED ; rejoués le 19/10.",
     "16 cas débloqués ; ANO-17, 18, 20 n'existent qu'avec le vrai modèle."),
    ("Playwright 1.63", "Système (E2E) et acceptation",
     "Pilote un vrai navigateur Chromium : clique, remplit, vérifie ce que voit l'utilisateur.",
     "Rapide, fiable (attentes automatiques), gratuit, captures, vidéos et traces à chaque échec.",
     "Modèle « Page Object » (`tests/e2e/pages`), un fichier par parcours, horloge du navigateur alignée sur le "
     "serveur, rapports JUnit + HTML + Allure.",
     "15 parcours ; ANO-07, 08, 10, 16, 19."),
    ("GraphWalker 4.3.3", "Model-Based Testing",
     "Parcourt un modèle (graphe d'états et de transitions) et génère les tests en couvrant chaque transition.",
     "Outil MBT open source de référence ; explore des enchaînements que personne n'écrirait à la main.",
     "Modèle `Appointment.json` (7 états, 14 transitions) ; chaque transition appelle l'API ; deux générateurs. "
     "Exécuté en Java 21 dans un conteneur (incompatible au-delà).",
     "100 % des transitions et des états, 0 violation."),
    ("Apache JMeter 5.6.3", "Performance (charge)",
     "Simule de nombreux utilisateurs simultanés et mesure les temps de réponse.",
     "Référence gratuite, rapports HTML détaillés, scénarios reproductibles.",
     "Plans générés par script (`build-plans.mjs`), données préparées par `prepare.mjs`, exécution en conteneur.",
     "ANO-11 (interblocage à 10 connexions), ANO-12 (dérive p95) ; IA : p95 4,7 s."),
    ("OWASP ZAP 2.16.1", "Sécurité dynamique",
     "Scanner qui attaque l'application en fonctionnement pour trouver des failles connues.",
     "Gratuit, standard OWASP, mode API piloté par le contrat OpenAPI ; utilisé **uniquement** en local.",
     "Scan passif du front, scan de l'API authentifié patient puis admin (`tests/security/zap.sh`).",
     "ANO-13 (en-têtes de sécurité absents), ANO-14 (500 sur `?=`)."),
    ("SonarQube 26.9 Community", "Qualité statique",
     "Analyse le code sans l'exécuter : bugs probables, vulnérabilités, duplication, maintenabilité.",
     "Gratuit, Quality Gate standard, importe la couverture JaCoCo.",
     "Analyse du backend (Maven) et du front (scanner) ; `tests/quality/sonar.sh`.",
     "Quality Gate passée sur les deux ; constats triés."),
    ("Jenkins 2.580 LTS", "Intégration continue",
     "Exécute automatiquement toute la chaîne à chaque modification.",
     "Gratuit, auto-hébergé, pipeline décrit dans le dépôt (`Jenkinsfile`), donc versionné et relu.",
     "Étapes : build, tests, déploiement de la stack, API, Playwright, MBT, charge et sécurité (nuit), puis rapport "
     "Allure et envoi à Kiwi. Un échec rend le build UNSTABLE sans arrêter la suite.",
     "Suite smoke de bout en bout en 2 min 57 ; régression complète trop lente sur ce poste (§ 9)."),
    ("Allure 2", "Rapport d'exécution",
     "Rapport web : tableaux de bord, graphiques, frise temporelle, détail de chaque test avec pièces jointes.",
     "Agrège JUnit, REST Assured, Playwright et GraphWalker dans un seul rapport ; historique et tendances.",
     "`enrich_allure.py` étiquette chaque résultat depuis les cas (niveau, module, exigence, priorité, lien Kiwi, "
     "anomalie) ; catégories par anomalie ; `report.sh` conserve l'historique.",
     "Un rapport unique de toute la campagne, avec tendances sur plusieurs exécutions."),
    ("Docker Compose", "Environnement de test",
     "Démarre en une commande une copie isolée de Theraply (API, front, base) et les outils.",
     "Reproductible, jetable, séparé de la démo ; chaque outil a son profil.",
     "`tests/infra/docker-compose.test.yml` : profils app, tcms, quality, ci ; `fault.sh` pour les pannes réelles.",
     "Stack prête en 57 s ; pannes réelles injectées sans mock."),
]


def tools() -> None:
    h("5. Les outils : quoi, pourquoi, comment", 1)
    p("Chaque outil a été choisi pour un rôle précis ; tous sont gratuits. Le tableau résume, puis chaque outil "
      "est détaillé.")
    table(["Outil", "Rôle"], [[t[0], t[1]] for t in TOOLS], [6.5, 9.9])
    for name, role, what, why, how, result in TOOLS:
        h(f"{name} — {role}", 2)
        table(None, [["**Ce que c'est**", what], ["**Pourquoi ce choix**", why], ["**Comment on l'a utilisé**", how],
                     ["**Ce qu'il a produit**", result]], [3.8, 12.6], key_column=True)


def workflow_section() -> None:
    h("6. Le workflow intégré", 1)
    p("Le cœur de la contribution : les outils ne travaillent pas chacun dans leur coin, ils sont **reliés**. "
      "Les cas sont écrits une fois ; la CI exécute les tests ; chaque résultat revient automatiquement à son cas "
      "dans Kiwi et dans un rapport Allure unique.")
    figure(FIGS["workflow"], "Figure 7 — Le workflow intégré de la campagne.", 16.5)
    numbered([
        "**Écrire** : exigences et cas en YAML (`tests/kiwi/cases`) ; `generate_docs.py` produit le plan et la matrice.",
        "**Publier** : `sync_kiwi.py` crée ou met à jour les plans et les cas dans Kiwi.",
        "**Exécuter** : Jenkins (ou une commande locale) lance les suites ; chaque test porte son `TC-…`.",
        "**Rapporter** : `push_results.py` retrouve le cas de chaque résultat (identifiant TC, ou classe reliée), crée "
        "un run par plan, met le statut, la preuve et lie l'anomalie ; `enrich_allure.py` construit le rapport Allure.",
        "**Analyser** : dans Kiwi, l'historique d'un cas montre d'un coup s'il régresse, quelle exigence est touchée "
        "et quelle anomalie l'explique.",
    ])
    callout("En clair", "Sans intégration, pour comprendre un échec il faut ouvrir la console, le plan de test, la "
            "matrice, le registre des anomalies et l'ancien rapport. Avec l'intégration, tout est sur la page de "
            "l'exécution dans Kiwi. L'expérience du § 10 le mesure.")
    shot("kiwi-plan", "Kiwi TCMS — un plan de niveau (Intégration / API) et ses cas, avec priorité, catégorie et étiquettes.")
    shot("kiwi-run", "Kiwi TCMS — un run : statut de chaque cas, avec preuve et anomalie liée.")
    shot("kiwi-status-matrix", "Kiwi TCMS — matrice des statuts (niveau unitaire) : chaque cas, run après run.")
    shot("kiwi-trends", "Kiwi TCMS — tendance des exécutions du plan Intégration / API, build après build.")
    shot("kiwi-health", "Kiwi TCMS — santé des cas : ceux qui échouent le plus souvent, toutes exécutions confondues.")
    shot("kiwi-bug", "Kiwi TCMS — une anomalie (bug) reliée à ses exécutions.")
    p("Remarque : la page « Breakdown » de Kiwi 16.5 affiche 1 cas pour chaque priorité et chaque catégorie, "
      "alors que la base en contient 157 ; l'API de Kiwi renvoie elle-même ces valeurs, c'est un défaut de l'outil. "
      "Les répartitions par priorité, type et outil sont donc données par les figures 2 à 6 de ce document.")
    shot("allure-overview", "Allure — vue d'ensemble : statut global, tendance, catégories, sévérités.")
    shot("allure-graphs", "Allure — graphiques : statuts, sévérités, durées.")
    shot("allure-behaviors", "Allure — comportements : niveau → module → exigence.")
    shot("allure-categories", "Allure — catégories : les échecs regroupés par anomalie.")
    shot("allure-timeline", "Allure — frise temporelle d'une exécution.")


def results() -> None:
    h("7. Les résultats, niveau par niveau", 1)
    counts = Counter(status(c) for c in cases)
    p(f"Build de référence **{REFERENCE}** (IA réelle) : **{counts['PASSED']} passés, {counts['FAILED']} échoués, "
      f"{counts['BLOCKED']} bloqué, {counts['IDLE']} non exécutés**. Toutes les exigences ont au moins un cas exécuté.")
    figure(FIGS["status"], "Figure 8 — Statuts par niveau (source : Kiwi TCMS).")
    if "trend" in FIGS:
        figure(FIGS["trend"], "Figure 9 — Résultats build après build : le 18/10 sans modèle de langage (cas IA "
                              "bloqués), puis avec l'IA réelle et les exécutions répétées.")
    repeats = [(label, counts) for label, counts in history if label.startswith("Répétition")]
    if repeats:
        h("Exécutions répétées", 2)
        p(f"Après le build de référence, les suites automatisées (JUnit, campagne déployée avec l'IA réelle, "
          f"Playwright, GraphWalker) ont été rejouées **{len(repeats)} fois**, chaque exécution envoyée à Kiwi comme "
          "un build et ajoutée à l'historique Allure. Objectif : des tendances réelles, et vérifier qu'un résultat "
          "n'est pas dû au hasard. "
          + " · ".join(f"{label} : {c.get('PASSED', 0)} passés, {c.get('FAILED', 0)} échoués" for label, c in repeats) + ".")
        callout("Ce que la répétition a révélé",
                "**Un défaut de test** : `AiOperationsTest.theDailyAllowanceIsRefusedOnceItIsSpent` échoue entre "
                "minuit et 2 h (heure de Paris). L'application compte l'usage de l'IA par jour UTC, le test insère "
                "sa ligne avec `current_date`, qui suit le fuseau de la session de base de données. Ce n'est pas une "
                "anomalie du produit : c'est le test qui dépend de l'heure.\n"
                "**Des résultats IA variables** : ANO-18 et ANO-20 n'apparaissent pas à chaque exécution. Pour une "
                "IA, un seul passage ne prouve rien ; il faut une distribution.", "FFF8E6", "F79009")
    h("7.1 Unitaire", 2)
    p("28 cas, tous passés. La suite JUnit complète compte 867 tests (0 échec). Une fonctionnalité a été développée "
      "en **TDD** (écrire le test qui échoue, puis le code, puis remanier) : l'horloge de démonstration, qui permet "
      "ensuite au MBT et à Playwright de « voyager dans le temps » jusqu'à l'heure d'un rendez-vous.")
    figure(FIGS["coverage"], "Figure 10 — Couverture du code mesurée par JaCoCo.", 14)
    h("7.2 Intégration, API et IA", 2)
    p("88 cas : 82 passés, 6 échoués. Ils prouvent les règles critiques sur l'application déployée : autorisations "
      "de chaque rôle, isolation des données d'un patient, contrat OpenAPI, effacement du compte. Pour l'IA : le "
      "matching, l'assistant qui cite le journal, l'analyse du journal, la détection du risque — sur le vrai modèle. "
      "Deux **pannes réelles** ont été injectées : embeddings coupés (le matching continue sans facteur sémantique, "
      "passé) et modèle coupé (l'IA refuse proprement, mais l'incident exigé n'est pas créé : ANO-06).")
    h("7.3 Système", 2)
    p("21 cas : parcours complets dans Chrome (Playwright), Model-Based Testing (GraphWalker), charge (JMeter), "
      "sécurité (ZAP) et qualité (SonarQube). Le MBT couvre 100 % des 14 transitions du rendez-vous sans erreur ; "
      "les parcours patient bloquent au choix du thérapeute (ANO-10).")
    figure(FIGS["perf"], "Figure 11 — Temps de réponse au 95e centile. L'IA est plus lente par nature (modèle distant).")
    shot("sonar-backend", "SonarQube — tableau de bord du back-end : Quality Gate, fiabilité, sécurité, maintenabilité, couverture JaCoCo importée.")
    shot("sonar-frontend", "SonarQube — tableau de bord du front Angular.")
    shot("sonar-coverage", "SonarQube — couverture du back-end par module (carte de chaleur).")
    h("7.4 Acceptation", 2)
    p("20 cas : 11 passés, 3 échoués, 6 non exécutés car ils demandent de vraies personnes (utilisabilité, "
      "accessibilité avec lecteur d'écran, bêta). Les réponses de l'IA ont été notées sur une grille de 5 critères "
      "(moyennes de 4,1 à 5,0 sur 5, aucun diagnostic ni conseil médical) — notation par l'agent de test, à "
      "confirmer par un humain.")


def anomalies_section() -> None:
    h("8. Les anomalies", 1)
    open_ = sum(1 for a in anomalies if a["statut"].startswith("Ouverte"))
    p(f"**{len(anomalies)} anomalies**, dont {open_} ouvertes. Chacune a une fiche complète (reproduction, attendu, "
      "obtenu, analyse, correction proposée) dans `anomalies.md` et un bug dans Kiwi relié aux exécutions qui la "
      "montrent.")
    figure(FIGS["severity"], "Figure 12 — Anomalies par gravité.", 12)
    table(["Id", "Gravité", "Statut", "Anomalie"],
          [[a["id"], a["gravite"], a["statut"].split(" (")[0], a["titre"]] for a in anomalies], [1.6, 2.1, 2.2, 10.5],
          size=8.5)
    figure(FIGS["anomaly_tools"], "Figure 13 — L'outil qui a révélé chaque anomalie.")
    callout("Ce que les anomalies nous apprennent",
            "1. **La moitié sont des problèmes de concurrence ou de ressources** (ANO-04, 05, 09, 11, 12, 16) : aucun "
            "test séquentiel ne pouvait les voir ; il a fallu la charge, le navigateur et l'IA réelle.\n"
            "2. **Quatre n'existent qu'avec le vrai modèle d'IA** (ANO-06, 17, 18, 20) : un mock les aurait masquées.\n"
            "3. **Deux sont non déterministes** (ANO-18, ANO-20) : elles n'apparaissent qu'une exécution sur deux — "
            "d'où les exécutions répétées.", "FEF3F2", "D64545")


def ci_section() -> None:
    h("9. Intégration continue (Jenkins)", 1)
    p("Le pipeline (`Jenkinsfile`) enchaîne : build → tests unitaires → déploiement de la stack de test → tests "
      "API sur l'instance déployée → Playwright → GraphWalker → (la nuit) JMeter et ZAP → rapport Allure → envoi "
      "des résultats à Kiwi. Les secrets sont des identifiants Jenkins, jamais dans le code.")
    table(["Build", "Suite", "Durée", "Résultat", "Ce qu'il a appris"], [
        ["#1–#2", "—", "—", "Échec", "Plugin manquant, `mvnw` non exécutable"],
        ["#3", "regression", "2 h 57", "Échec", "ANO-05 reproduite ; un test d'amorçage 340 × plus lent dans Jenkins"],
        ["#4–#5", "smoke", "6–9 min", "Échec / instable", "Nettoyage, filtre smoke, origine CORS du navigateur"],
        ["**#6**", "**smoke**", "**2 min 57**", "**Instable**", "**De bout en bout ; seuls échecs : ANO-10, comme en local**"],
        ["**#7**", "**quality**", "**5 min 27**", "**Succès**", "**Build, tests unitaires, SonarQube et Quality Gate passée dans le pipeline**"],
    ], [1.6, 2.2, 2, 2.6, 8])
    shot("jenkins-stages", "Jenkins — vue des étapes du pipeline.")
    callout("Limite assumée", "Sur ce poste (Docker limité à 6,7 Go), la suite complète ne tient pas dans Jenkins : "
            "elle est exécutée hors CI, et la CI joue la suite smoke de bout en bout. Recommandation : un agent "
            "Jenkins Linux natif.")


def metrics_section() -> None:
    h("10. Métriques et expérience de comparaison", 1)
    durations_rows = [[d["etape"], d["outil"], d["duree"]] for d in durations]
    table(["Mesure (stratégie § 10)", "Valeur"], [
        ["Exigences couvertes par ≥ 1 cas", f"{len(campaign.requirements)}/{len(campaign.requirements)} (100 %)"],
        ["Cas automatisés / manuels", f"{sum(1 for c in cases if c.automated)} / {sum(1 for c in cases if not c.automated)}"],
        ["Échecs liés automatiquement à une anomalie", "16/16"],
        ["Couverture lignes / branches", f"{cov['Tout le code']['LINE']:.1f} % / {cov['Tout le code']['BRANCH']:.1f} %"],
        ["Couverture du modèle MBT", "100 % des transitions, 100 % des états"],
    ], [9, 7.4])
    h("Durées d'exécution", 2)
    table(["Étape", "Outil", "Durée"], durations_rows, [8.5, 4.5, 3.4], size=8.5)
    h("L'expérience : workflow éclaté contre workflow intégré", 2)
    p("Trois défauts ont été **injectés volontairement** sur une branche dédiée (fenêtre d'annulation décalée d'une "
      "minute, seuil d'anonymat abaissé de 5 à 4, contrôle d'accès retiré). Les tests les ont tous détectés. Puis on "
      "a mesuré l'effort pour analyser chaque échec — quel test, quel cas, quelle exigence, quelle priorité, "
      "régression ou non, anomalie connue, où consigner — dans les deux workflows.")
    figure(FIGS["experiment"], "Figure 14 — Analyser un échec : 5 à 6 étapes sur 5 artefacts sans intégration, "
                               "2 étapes dans un seul outil avec Kiwi.", 13.5)
    callout("En clair", "L'intégration ne détecte pas plus de défauts — les tests sont les mêmes. Elle fait gagner le "
            "temps **d'après** : comprendre et tracer l'échec. Le temps humain exact reste à chronométrer avec "
            "plusieurs testeurs (grille fournie dans `experience-comparaison.md`).")


def conclusion() -> None:
    h("11. Verdict, limites et recommandations", 1)
    callout("Verdict", "L'application **n'est pas prête pour une bêta**. Deux anomalies bloquantes sont ouvertes "
            "(ANO-06 : décisions de sécurité de l'IA jamais enregistrées ; ANO-11 : l'API se bloque sous ~10 "
            "connexions simultanées) et le parcours patient est interrompu (ANO-10, ANO-07). En revanche, les "
            "fondations sont solides : autorisations, isolation des données, cycle de vie du rendez-vous, contrat "
            "d'API, effacement des données.", "FEF3F2", "D64545")
    h("Limites", 2)
    bullets([
        "Un seul poste, Docker limité à 6,7 Go : charge modeste (≤ 50 utilisateurs).",
        "IA non déterministe : chaque cas IA n'a été joué que quelques fois ; il faudrait des répétitions nombreuses.",
        "Six cas humains non exécutés ; évaluation de l'IA notée par l'agent, pas par un clinicien.",
        "Temps d'analyse humain de l'expérience non chronométré.",
    ])
    h("Recommandations", 2)
    numbered([
        "Corriger ANO-06 et ANO-11/ANO-04 (ne jamais garder une connexion pendant un appel externe), puis rejouer "
        "la charge.",
        "Rétablir le parcours patient : consentement au choix du thérapeute (ANO-10), bouton « rejoindre » (ANO-07), "
        "jonction idempotente (ANO-16).",
        "Sécurité de l'IA : compléter le lexique français, stabiliser le classifieur, recalibrer le seuil du RAG "
        "(ANO-20, ANO-17).",
        "Ajouter les en-têtes de sécurité du front (ANO-13) et les noms accessibles des boutons (ANO-19).",
        "Faire passer les 6 cas humains et la bêta (`protocole-beta.md`).",
    ])


def annexes() -> None:
    page_break()
    h("Annexe A — Relancer la campagne", 1)
    table(["Quoi", "Commande"], [
        ["Démarrer la stack de test", "`docker compose -f tests/infra/docker-compose.test.yml --env-file .env --profile app up -d --build`"],
        ["Tests unitaires + intégration", "`./mvnw -B -ntp -Pci verify`"],
        ["Tests sur la stack déployée (IA réelle)", "`./mvnw -B -ntp -Pcampaign test`"],
        ["Parcours navigateur", "`cd tests/e2e && npx playwright test`"],
        ["Model-Based Testing", "`tests/mbt/run.sh`"],
        ["Charge", "`node tests/performance/prepare.mjs` puis `tests/performance/run.sh <plan>`"],
        ["Sécurité", "`tests/security/zap.sh baseline|api-patient|api-admin`"],
        ["Panne réelle", "`tests/infra/fault.sh llm-down|embeddings-down|restore`"],
        ["Cas et plans vers Kiwi", "`tests/kiwi/.venv/Scripts/python tests/kiwi/sync_kiwi.py`"],
        ["Résultats vers Kiwi", "`… push_results.py --build <nom>`"],
        ["Rapport Allure", "`tests/reporting/report.sh` → tests/reporting/allure-report/index.html"],
        ["Ce document", "`tests/kiwi/.venv/Scripts/python tests/docs/document/build.py`"],
    ], [5, 11.4], size=8.5)
    h("Démo animée du pipeline", 2)
    p("Pour la soutenance, `tests/demo/` contient une page animée qui déroule les 17 étapes de la campagne : mode "
      "présentation au clavier (ou à la télécommande), mode exploration, fiches détaillées et boutons qui ouvrent les "
      "outils en direct. Lancement : double-clic sur `tests/demo/lancer-demo.cmd` (ou `node tests/demo/serve.mjs`).")
    shot("demo-intro", "La démo — écran d'ouverture.")
    shot("demo-map", "La démo — mode exploration : les 17 étapes, les anomalies (pastilles rouges) et le flux des tests.")
    shot("demo-stage", "La démo — mode présentation : une étape, sa fiche et les liens vers les outils en direct.")
    h("Annexe B — Glossaire", 1)
    table(["Terme", "Définition"], [
        ["Anomalie", "Écart constaté entre le résultat attendu et le résultat obtenu, consigné avec une fiche (ANO-xx)."],
        ["API", "Interface par laquelle le front (et les tests) parlent au serveur."],
        ["Build", "Une version du logiciel sur laquelle on exécute les tests ; dans Kiwi, les runs sont rangés par build."],
        ["CI", "Intégration continue : exécution automatique des tests à chaque modification."],
        ["E2E", "« End to end » : test de bout en bout, comme un utilisateur."],
        ["Embeddings", "Représentation d'un texte par des nombres, pour retrouver des textes proches par le sens."],
        ["Mock", "Faux composant qui imite un vrai ; interdit ici pour l'IA."],
        ["p95", "Temps sous lequel se trouvent 95 % des réponses."],
        ["RAG", "L'assistant qui cherche d'abord dans le journal du patient, puis répond en citant ses sources."],
        ["Run (TestRun)", "Une exécution d'un plan de test dans Kiwi."],
        ["Smoke", "Petite suite rapide qui vérifie que l'essentiel fonctionne."],
        ["TDD", "Développement piloté par les tests : le test est écrit avant le code."],
        ["Testcontainers", "Lance de vrais services (base de données) dans des conteneurs jetables pour les tests."],
    ], [3.5, 12.9], size=8.5)
    h("Annexe C — Les 157 cas de test", 1)
    for plan in campaign.plans:
        h(LEVEL_NAMES[plan.key], 2)
        table(["Id", "Titre", "Prio.", "Mode", "Statut"],
              [[c.id, c.titre, c.priorite, "Auto" if c.automated else "Manuel",
                charts.STATUS_FR[status(c)].rstrip("s").replace("Non exécuté", "Non exécuté")] for c in plan.cases],
              [3.3, 9.3, 1.2, 1.4, 1.9], size=7.5)


FIGS = figures()
setup()
title_page()
how_to_read()
project()
approach()
notions()
requirements_and_cases()
tools()
workflow_section()
results()
anomalies_section()
ci_section()
metrics_section()
conclusion()
annexes()
OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(f"{OUT} écrit — {len(FIGS)} figures, captures : {len(list(SHOTS.glob('*.png'))) if SHOTS.exists() else 0}")
