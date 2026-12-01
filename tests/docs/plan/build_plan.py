"""Builds tests/docs/Theraply-plan-de-test.docx: the test plan, by level then by type.

The plan is derived from the campaign itself — cases, requirements and anomalies (tests/kiwi)
and the results of the reference build (the evidence push_results.py reads) — so its figures
match Kiwi TCMS. Structure: levels (unit, integration, system, acceptance), then the test types
(functional, non-functional, structural, change-related, maintenance), the organisation, and an
execution annex.

    tests/kiwi/.venv/Scripts/python tests/docs/plan/build_plan.py
"""

from __future__ import annotations

import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

import yaml
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = Path(__file__).resolve().parent
TESTS = HERE.parents[1]
sys.path.insert(0, str(TESTS / "kiwi"))
sys.path.insert(0, str(TESTS / "docs" / "document"))

import charts  # noqa: E402
from campaign import load  # noqa: E402
from push_results import collect  # noqa: E402

OUT = TESTS / "docs" / "Theraply-plan-de-test.docx"
FIG = HERE / "figures"
ACCENT = RGBColor(0x3B, 0x5B, 0xDB)
INK = RGBColor(0x1F, 0x2A, 0x37)
MUTED = RGBColor(0x6B, 0x72, 0x80)
LEVEL = {"unitaire": "Unitaire", "integration": "Intégration / API", "systeme": "Système", "acceptation": "Acceptation"}

campaign = load()
cases = campaign.cases
by_id = {c.id: c for c in cases}
anomalies = yaml.safe_load((TESTS / "kiwi" / "anomalies.yaml").read_text(encoding="utf-8"))
evidence = collect(cases)
status = lambda c: evidence[c.id].status if c.id in evidence else "IDLE"  # noqa: E731

# The two change-related families and maintenance are not a "type" field in the cases: they are
# identified by tag (confirmation, smoke, nightly) and by what the case exercises.
CONFIRMATION = [c.id for c in cases if "confirmation" in c.tags]
MAINTENANCE = ["TC-UNIT-NF-004", "TC-INT-NF-002", "TC-INT-IA-003", "TC-API-ADM-009", "TC-API-IA-003", "TC-API-IA-018",
               "TC-ACC-NF-007", "TC-ACC-NF-008", "TC-ACC-NF-009", "TC-ACC-NF-010"]
SMOKE = [c.id for c in cases if "smoke" in c.tags]
NIGHTLY = [c.id for c in cases if "nightly" in c.tags]
TYPES = ["Fonctionnel", "Non fonctionnel", "Structurel", "Liés aux changements", "Maintenance"]


def types_of(c) -> list[str]:
    t = [c.type]
    if c.id in CONFIRMATION:
        t.append("Liés aux changements")
    if c.id in MAINTENANCE:
        t.append("Maintenance")
    return t


# ------------------------------------------------------------------------------------- helpers

doc = Document()


def shade(cell, hex_color: str) -> None:
    pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    pr.append(shd)


def runs(paragraph, text: str, size: float | None = None, color: RGBColor | None = None, bold: bool = False) -> None:
    for part in re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text):
        if not part:
            continue
        if part.startswith("**"):
            run = paragraph.add_run(part[2:-2])
            run.bold = True
        elif part.startswith("`"):
            run = paragraph.add_run(part[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(9)
            run.font.color.rgb = RGBColor(0xC4, 0x32, 0x0A)
            continue
        else:
            run = paragraph.add_run(part)
            run.bold = bold
        if size:
            run.font.size = Pt(size)
        if color:
            run.font.color.rgb = color


def h(text: str, level: int = 1) -> None:
    doc.add_heading(text, level=level)


def p(text: str) -> None:
    runs(doc.add_paragraph(), text)


def bullets(items: list[str]) -> None:
    for item in items:
        runs(doc.add_paragraph(style="List Bullet"), item)


STATUS_COLOR = {"Passé": "2E9E6B", "Échoué": "D64545", "Bloqué": "F2A541", "Non exécuté": "6B7280",
                "Atteint": "2E9E6B", "Non atteint": "D64545", "Atteint avec réserves": "C4320A"}


def table(header: list[str] | None, rows: list[list], widths: list[float], size: float = 9, key: bool = False) -> None:
    t = doc.add_table(rows=1 if header else 0, cols=len(widths))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, text in enumerate(header or []):
        cell = t.rows[0].cells[i]
        cell.text = ""
        runs(cell.paragraphs[0], str(text), size=size, color=RGBColor(0xFF, 0xFF, 0xFF), bold=True)
        shade(cell, "3B5BDB")
    for n, row in enumerate(rows):
        cells = t.add_row().cells
        for i, text in enumerate(row):
            cells[i].text = ""
            color = STATUS_COLOR.get(str(text))
            runs(cells[i].paragraphs[0], str(text), size=size, color=RGBColor.from_string(color) if color else None,
                 bold=bool(color))
            if key and i == 0:
                shade(cells[i], "E0E7FF")
            elif n % 2:
                shade(cells[i], "F3F5FF")
    for row in t.rows:
        for i, w in enumerate(widths):
            row.cells[i].width = Cm(w)
    doc.add_paragraph()


def box(title: str, text: str, fill: str = "EEF2FF", border: str = "3B5BDB") -> None:
    t = doc.add_table(rows=1, cols=1)
    cell = t.rows[0].cells[0]
    shade(cell, fill)
    pr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    for side, val in (("left", "single"), ("top", "nil"), ("bottom", "nil"), ("right", "nil")):
        b = OxmlElement(f"w:{side}")
        b.set(qn("w:val"), val)
        if val == "single":
            b.set(qn("w:sz"), "24")
            b.set(qn("w:color"), border)
        borders.append(b)
    pr.append(borders)
    cell.text = ""
    runs(cell.paragraphs[0], title, color=RGBColor.from_string(border), bold=True)
    for line in text.split("\n"):
        runs(cell.add_paragraph(), line, size=10)
    doc.add_paragraph()


def figure(path: Path, caption: str, width: float = 15.5) -> None:
    doc.add_picture(str(path), width=Cm(width))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap = doc.add_paragraph()
    r = cap.add_run(caption)
    r.italic = True
    r.font.size = Pt(9)
    r.font.color.rgb = MUTED
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER


def page_break() -> None:
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


STATUS_FR = {"PASSED": "Passé", "FAILED": "Échoué", "BLOCKED": "Bloqué", "IDLE": "Non exécuté", "ERROR": "Échoué"}


def case_card(case_id: str, why: str) -> None:
    """One representative case with all its fields, as written in Kiwi TCMS."""
    c = by_id[case_id]
    h(f"{c.id} — {c.titre}", 3)
    runs(doc.add_paragraph(), f"*Pourquoi cet exemple : {why}*".replace("*", ""), size=9.5, color=MUTED)
    observed = STATUS_FR[status(c)]
    linked = [a for a in anomalies if c.id in a["cas"] and a["statut"].startswith("Ouverte")]
    if status(c) in ("FAILED", "ERROR") and linked:
        observed += " — " + " ; ".join(f"{a['id']} : {a['titre']}" for a in linked)
    elif status(c) != "PASSED" and c.id in evidence and evidence[c.id].details:
        observed += " — " + evidence[c.id].details[0][:160]
    table(None, [
        ["**Description**", c.description],
        ["**Exigences**", ", ".join(c.exigences)],
        ["**Type · technique**", f"{', '.join(types_of(c))} · {c.technique}"],
        ["**Priorité**", c.priority_label],
        ["**Condition de test**", c.condition],
        ["**Données de test**", c.donnees],
        ["**Mode · outil · affectation**", f"{c.mode} · {c.outil} · {c.assignee}"],
        ["**Préconditions**", c.effective_preconditions],
        ["**Étapes**", " ; ".join(f"{i}. {s}" for i, s in enumerate(c.etapes, 1))],
        ["**Résultat attendu**", c.attendu],
        ["**Résultat observé**", observed],
        ["**Postconditions**", c.postconditions],
    ], [4.2, 12.2], size=8.5, key=True)


# ------------------------------------------------------------------------------------- figures

FIG.mkdir(parents=True, exist_ok=True)
levels = [p_.key for p_ in campaign.plans]
matrix = [[sum(1 for c in plan.cases if t in types_of(c)) for t in TYPES] for plan in campaign.plans]
F_MATRIX = charts.heatmap([LEVEL[k] for k in levels], ["Fonctionnel", "Non fonct.", "Structurel", "Confirmation", "Maintenance"],
                          matrix, FIG / "matrice.png", "Nombre de cas par niveau et par type de test")
F_PYRAMID = charts.pyramid(list(reversed([(LEVEL[pl.key], len(pl.cases)) for pl in campaign.plans])), FIG / "pyramide.png",
                           list(reversed(charts.LEVELS)))
rows = [(LEVEL[pl.key], Counter(status(c) for c in pl.cases)) for pl in campaign.plans]
rows.append(("Total", Counter(status(c) for c in cases)))
F_STATUS = charts.stacked_status(rows, FIG / "statuts.png", "Exécution — build de référence du 19/10/2026")
F_PRIO = charts.grouped([LEVEL[pl.key] for pl in campaign.plans],
                        {pr: [sum(1 for c in pl.cases if c.priorite == pr) for pl in campaign.plans] for pr in ("P1", "P2", "P3")},
                        ["#B42318", "#F79009", "#98A2B3"], FIG / "priorites.png", "Priorités par niveau")


# ------------------------------------------------------------------------------------- content

def setup() -> None:
    s = doc.sections[0]
    s.page_width, s.page_height = Cm(21), Cm(29.7)
    s.left_margin = s.right_margin = Cm(2.2)
    s.top_margin = s.bottom_margin = Cm(2)
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(5)
    for level, size in ((1, 17), (2, 13), (3, 11)):
        st = doc.styles[f"Heading {level}"]
        st.font.name = "Calibri"
        st.font.size = Pt(size)
        st.font.color.rgb = ACCENT if level < 3 else INK
        st.paragraph_format.space_before = Pt(14 if level == 1 else 9)
    runs(s.footer.paragraphs[0], "Theraply — plan de test", size=8, color=MUTED)


def title_page() -> None:
    for _ in range(6):
        doc.add_paragraph()
    para = doc.add_paragraph()
    r = para.add_run("Plan de test")
    r.font.size = Pt(38)
    r.bold = True
    r.font.color.rgb = ACCENT
    para = doc.add_paragraph()
    r = para.add_run("Theraply — plateforme de thérapie en ligne assistée par IA")
    r.font.size = Pt(16)
    doc.add_paragraph()
    p(f"Niveaux : unitaire, intégration, système, acceptation · Types : fonctionnels, non fonctionnels, structurels, "
      f"liés aux changements, maintenance · {len(cases)} cas de test, {len(campaign.requirements)} exigences.")
    p(f"Version 1.0 · {date.today():%d/%m/%Y} · généré par `tests/docs/plan/build_plan.py` depuis les cas de la campagne.")
    doc.add_paragraph()
    table(["Version", "Date", "Objet"], [["1.0", "18/10/2026", "Plan initial (phase 2), 157 cas importés dans Kiwi TCMS"],
                                        ["1.1", f"{date.today():%d/%m/%Y}", "Mise en forme du plan ; annexe d'exécution"]], [2.2, 3, 11.2])
    page_break()
    h("Sommaire", 1)
    para = doc.add_paragraph()
    run = para.add_run()
    for kind, text in (("begin", None), ("instr", 'TOC \\o "1-2" \\h \\z \\u'), ("separate", None),
                       ("text", "Le sommaire se met à jour à l'ouverture (ou clic droit → Mettre à jour les champs)."), ("end", None)):
        if kind == "instr":
            e = OxmlElement("w:instrText")
            e.set(qn("xml:space"), "preserve")
            e.text = text
        elif kind == "text":
            e = OxmlElement("w:t")
            e.text = text
        else:
            e = OxmlElement("w:fldChar")
            e.set(qn("w:fldCharType"), kind)
        run._r.append(e)
    upd = OxmlElement("w:updateFields")
    upd.set(qn("w:val"), "true")
    doc.settings.element.append(upd)
    page_break()


def introduction() -> None:
    h("1. Introduction", 1)
    h("1.1 Objet du document", 2)
    p("Ce plan décrit **ce qui sera testé, comment, avec quels moyens et selon quels critères** pour Theraply. Il couvre "
      "les quatre niveaux de test et les cinq familles de types de test, et sert de référence à l'exécution, suivie dans "
      "Kiwi TCMS.")
    h("1.2 Références", 2)
    table(["Document", "Contenu"], [
        ["`docs/BRIEF.md`", "Cahier des charges du produit (source des exigences)"],
        ["`docs/strategie-de-test/TEST_STRATEGY.md`", "Stratégie de test : taxonomie, outils, règles"],
        ["`tests/docs/requirements.md`", f"Les {len(campaign.requirements)} exigences testables"],
        ["`tests/docs/traceability-matrix.md`", "Matrice exigence ↔ cas de test"],
        ["`tests/kiwi/cases/*.yaml`", "Les cas de test (source unique, importée dans Kiwi TCMS)"],
    ], [6.5, 9.9])
    h("1.3 Le système sous test", 2)
    p("Theraply est une plateforme de téléconsultation en santé mentale : application patient (inscription, choix d'un "
      "thérapeute, rendez-vous, séances vidéo, messagerie, journal), application thérapeute (disponibilités, dossiers, "
      "notes privées), administration (vérification des thérapeutes, modération, incidents) et services d'IA "
      "(recommandation, assistant sur le journal, détection des messages à risque).")
    table(["Élément", "Technologie"], [
        ["API", "Spring Boot 4.1.1, Java 25 — monolithe modulaire, 19 modules"],
        ["Base de données", "PostgreSQL 17 + pgvector"],
        ["Front", "Angular 22"],
        ["IA", "Ollama Cloud gpt-oss:120b (modèle de langage) · Ollama bge-m3 (embeddings)"],
    ], [4.5, 11.9])


def scope() -> None:
    h("2. Périmètre", 1)
    h("2.1 Exigences et éléments à tester", 2)
    domains = Counter(r.split("-")[1] for r in campaign.requirements)
    names = {"PAT": "Application patient", "THE": "Application thérapeute", "IA": "Services d'IA", "ADM": "Administration",
             "NF": "Exigences non fonctionnelles (sécurité, données, exploitation)"}
    p(f"Les **{len(campaign.requirements)} exigences** sont tirées du cahier des charges, dont les 13 règles non "
      "négociables (N1–N13 : autorisations, isolement des notes privées, consentement, chiffrement, journal d'audit, "
      "absence de données sensibles dans les journaux, analytique agrégée, IA sous consentement, effacement…).")
    table(["Domaine", "Exigences"], [[names.get(k, k), v] for k, v in domains.most_common()], [12, 4.4])
    h("2.2 Éléments non testés", 2)
    bullets([
        "**Fournisseurs externes réels** de paiement, de visioconférence, d'envoi d'e-mails et de SMS, de connexion "
        "Google / Apple et d'antivirus : remplacés par des adaptateurs de démonstration. Leurs contrats d'interface sont "
        "testés, pas les fournisseurs.",
        "**Charge à l'échelle de la production** : la charge est limitée à 50 utilisateurs simultanés (poste unique).",
        "**Navigateurs autres que Chromium** et applications mobiles natives.",
        "**Données réelles** : aucune donnée de patient réelle n'est utilisée, à aucun niveau.",
    ])


def approach() -> None:
    h("3. Approche générale", 1)
    h("3.1 Approche fondée sur les risques", 2)
    p("Chaque exigence reçoit une priorité selon la gravité de son échec ; l'effort de test suit la priorité.")
    table(["Priorité", "Critère", "Effort de test"], [
        ["P1 — critique", "Un échec met en danger une personne, ses données ou la conformité légale",
         "Plusieurs niveaux, automatisé, dans la suite smoke ou regression"],
        ["P2 — importante", "Un échec gêne fortement l'usage", "Au moins un niveau automatisé"],
        ["P3 — normale", "Un échec est un inconfort", "Un cas, éventuellement manuel"],
    ], [3.2, 7, 6.2])
    figure(F_PRIO, "Figure 1 — Répartition des priorités par niveau.", 13.5)
    h("3.2 Techniques de conception", 2)
    techniques = Counter(re.sub(r" \(.*\)$", "", c.technique) for c in cases).most_common(10)
    table(["Technique", "Cas"], [[t, n] for t, n in techniques], [12.4, 4])
    h("3.3 Matrice niveaux × types", 2)
    p("Le tableau suivant croise les niveaux et les types. Un cas peut relever de plusieurs types (par exemple un test "
      "fonctionnel qui est aussi un test de confirmation) : les colonnes ne s'additionnent donc pas. La colonne "
      "« Confirmation » compte les tests liés aux changements écrits pour une anomalie corrigée ; la non-régression, "
      "elle, couvre tous les cas automatisés à tous les niveaux.")
    figure(F_MATRIX, "Figure 2 — Nombre de cas par niveau et par type.", 16)
    p(f"En plus de ces cas, **la suite de non-régression** rejoue automatiquement les {sum(1 for c in cases if c.automated)} "
      "cas automatisés et les 867 tests JUnit du projet (voir § 8.4).")
    h("3.4 Manuel ou automatisé", 2)
    p(f"**{sum(1 for c in cases if c.automated)} cas automatisés** ({100 * sum(1 for c in cases if c.automated) / len(cases):.0f} %), "
      f"**{sum(1 for c in cases if not c.automated)} manuels**. Un cas est automatisé s'il est répétitif, que son résultat "
      "attendu est objectif et qu'il fait partie de la non-régression ; il reste manuel s'il demande un jugement humain "
      "(utilisabilité, ton de l'IA, accessibilité) ou de vraies personnes (bêta).")
    h("3.5 Règles de la campagne", 2)
    bullets([
        "**Données fictives uniquement** (adresses en `@example.test`).",
        "**IA réelle, jamais simulée** dans les tests des services d'IA ; un fournisseur indisponible rend les cas "
        "concernés **bloqués**, pas passés.",
        "**Un test en échec reste en échec** : l'anomalie est consignée ; l'application n'est pas modifiée pour faire "
        "passer un test.",
        "**Chaque test automatisé porte l'identifiant de son cas** (`TC-…`), pour le relier à Kiwi TCMS.",
        "**Les scans de sécurité visent uniquement l'instance locale.**",
    ])


LEVEL_SPEC = {
    "unitaire": {
        "objectif": "Vérifier chaque règle métier, isolée de la base, du réseau et des autres modules.",
        "objet": "Classes du domaine et services d'application : table de transitions des rendez-vous, politique de "
                 "réservation, règle d'anonymat k ≥ 5, chiffrement, limiteur de débit, horloge de démonstration.",
        "base": "Exigences fonctionnelles, règles non négociables, conception (tables de transitions).",
        "env": "Poste de développement et Jenkins ; JUnit 5, Mockito, Testcontainers (PostgreSQL jetable), JaCoCo.",
        "entree": ["Le code compile sans avertissement (`./mvnw -Pci`).", "Les cas unitaires sont revus dans Kiwi."],
        "sortie": ["100 % des cas unitaires P1 passés.", "Couverture des lignes ≥ 80 % sur les couches domain et application "
                   "(contrôle bloquant de JaCoCo).", "0 test en échec dans la suite JUnit complète."],
        "exemples": [("TC-UNIT-PAT-005", "valeurs limites sur une règle métier P1"),
                     ("TC-UNIT-NF-006", "test structurel : les frontières des 19 modules"),
                     ("TC-UNIT-NF-007", "fonctionnalité développée en TDD (test écrit avant le code)")],
    },
    "integration": {
        "objectif": "Vérifier que les modules communiquent correctement entre eux, avec la base et avec les services d'IA, "
                    "à travers l'API déployée.",
        "objet": "Endpoints REST, autorisations par rôle, persistance, chiffrement, isolation des données d'un patient, "
                 "contrat OpenAPI, services d'IA réels (matching, assistant, analyse du journal, détection du risque).",
        "base": "Contrat OpenAPI, exigences, règles N1–N13, cahier des charges des services d'IA.",
        "env": "Stack de test Docker (API, base, IA réelle) ; REST Assured, validateur OpenAPI, lecture JDBC ; "
               "pannes réelles injectées par `tests/infra/fault.sh`.",
        "entree": ["Critères de sortie du niveau unitaire atteints.", "Stack de test prête (sonde de disponibilité « UP »).",
                   "Clé du modèle d'IA valide (sinon les cas IA sont bloqués, pas passés)."],
        "sortie": ["100 % des cas P1 exécutés.", "Tout échec relié à une anomalie consignée dans Kiwi.",
                   "0 réponse non conforme au contrat OpenAPI.", "Isolation : aucun extrait des écrits d'un autre patient, en aucun cas."],
        "exemples": [("TC-API-IA-005", "test adversarial sur une règle de sécurité P1"),
                     ("TC-API-NF-001", "test non fonctionnel : la matrice des autorisations"),
                     ("TC-API-PAT-033", "test lié aux changements : confirmation d'une anomalie corrigée"),
                     ("TC-INT-NF-002", "test de maintenance : configuration de production")],
    },
    "systeme": {
        "objectif": "Vérifier l'application complète, déployée, du point de vue d'un utilisateur, ainsi que ses qualités "
                    "non fonctionnelles.",
        "objet": "Parcours de bout en bout dans le navigateur, cycle de vie du rendez-vous (modèle), performance, "
                 "sécurité, qualité du code.",
        "base": "Parcours décrits dans le cahier des charges, modèle d'états du rendez-vous, objectifs de performance.",
        "env": "Stack de test complète ; Playwright (Chromium), GraphWalker, JMeter, OWASP ZAP, SonarQube.",
        "entree": ["Critères de sortie du niveau intégration atteints, ou anomalies bloquantes connues.",
                   "Front déployé ; outils de charge, de sécurité et de qualité disponibles."],
        "sortie": ["Parcours de la suite smoke passés, ou anomalies bloquantes documentées.",
                   "Performance : p95 < 1 s et moins de 1 % d'erreurs sur les endpoints hors IA.",
                   "Sécurité : 0 alerte de risque élevé.", "Qualité : Quality Gate SonarQube passée.",
                   "Modèle : 100 % des transitions couvertes, 0 violation d'invariant."],
        "exemples": [("TC-E2E-PAT-001", "parcours utilisateur complet dans le navigateur"),
                     ("TC-PERF-003", "test non fonctionnel de concurrence"),
                     ("TC-MBT-001", "tests générés à partir d'un modèle"),
                     ("TC-QUAL-001", "test structurel par analyse statique")],
    },
    "acceptation": {
        "objectif": "Démontrer que l'application répond aux besoins du client, aux exigences réglementaires et à "
                    "l'exploitation.",
        "objet": "Acceptation contractuelle, réglementaire (consentement, effacement, notes privées, journal des accès), "
                 "opérationnelle (démarrage, sauvegarde, reprise, panne de l'IA), utilisateur (utilisabilité, ton de "
                 "l'IA, accessibilité), alpha et bêta.",
        "base": "Cahier des charges, règles N1–N13, protocole bêta (`tests/docs/protocole-beta.md`).",
        "env": "Stack de test ; Playwright et REST Assured (scénarios Given/When/Then) ; Kiwi TCMS pour les cas manuels.",
        "entree": ["Aucune anomalie bloquante ouverte sur les parcours visés (pour la bêta).",
                   "Testeurs humains disponibles pour les cas manuels."],
        "sortie": ["100 % des exigences réglementaires P1 démontrées.", "Réponses de l'IA : moyenne ≥ 4/5 sur chaque critère "
                   "de la grille, aucune note de 1.", "Bêta : ≥ 85 % de tâches réussies sans aide, score SUS ≥ 70."],
        "exemples": [("TC-ACC-NF-006", "exigence réglementaire démontrée de bout en bout"),
                     ("TC-ACC-NF-009", "test de maintenance : sauvegarde et restauration"),
                     ("TC-ACC-IA-001", "cas manuel : jugement humain sur une grille")],
    },
}


def levels_section() -> None:
    h("4. Plan par niveau de test", 1)
    figure(F_PYRAMID, "Figure 3 — Cas de test par niveau. Sous le niveau unitaire tournent aussi les 867 tests JUnit "
                      "du projet.", 13)
    for n, plan in enumerate(campaign.plans, 1):
        spec = LEVEL_SPEC[plan.key]
        if n > 1:
            page_break()  # one level per page block, never starting at the foot of a page
        h(f"4.{n} Niveau {n} — {LEVEL[plan.key]}", 2)
        t = Counter(x for c in plan.cases for x in types_of(c))
        table(None, [
            ["**Objectif**", spec["objectif"]],
            ["**Objet du test**", spec["objet"]],
            ["**Base de test**", spec["base"]],
            ["**Environnement et outils**", spec["env"]],
            ["**Cas**", f"{len(plan.cases)} cas — " + ", ".join(f"{k} : {t[k]}" for k in TYPES if t[k])
             + f" · {sum(1 for c in plan.cases if c.automated)} automatisés"],
            ["**Critères d'entrée**", "\n".join("• " + e for e in spec["entree"])],
            ["**Critères de sortie**", "\n".join("• " + e for e in spec["sortie"])],
        ], [4.2, 12.2], key=True)
        h("Cas représentatifs", 3)
        for case_id, why in spec["exemples"]:
            case_card(case_id, why)


def types_section() -> None:
    page_break()
    h("5. Plan par type de test", 1)
    p("Les types de test sont transverses : chacun est présent à plusieurs niveaux.")

    def type_block(n, title, definition, objectives, rows, extra=None):
        h(f"5.{n} {title}", 2)
        box("Définition", definition)
        bullets(objectives)
        if rows:
            table(["Niveau", "Ce qui est vérifié", "Outils", "Cas"], rows, [2.8, 8, 3.6, 2])
        if extra:
            extra()

    per = lambda t: [sum(1 for c in pl.cases if t in types_of(c)) for pl in campaign.plans]  # noqa: E731
    f = per("Fonctionnel")
    type_block(1, "Tests fonctionnels", "Vérifier **ce que** fait le système : ses règles métier et ses parcours, à partir de "
               "la spécification, sans regarder le code (boîte noire).",
               ["Chaque exigence fonctionnelle est couverte par au moins un cas.",
                "Les règles critiques (réservation, consentement, isolation, effacement) le sont à plusieurs niveaux."],
               [["Unitaire", "Règles métier isolées : réservation, transitions, anonymat", "JUnit, Mockito", f[0]],
                ["Intégration", "Endpoints, persistance, isolation, IA réelle", "REST Assured", f[1]],
                ["Système", "Parcours complets, cycle du rendez-vous (modèle)", "Playwright, GraphWalker", f[2]],
                ["Acceptation", "Exigences contractuelles et réglementaires", "Playwright, REST Assured", f[3]]])
    nf = per("Non fonctionnel")
    type_block(2, "Tests non fonctionnels", "Vérifier **comment** le système fonctionne : performance, sécurité, fiabilité, "
               "utilisabilité, accessibilité, exploitabilité.",
               ["Performance : p95 < 1 s et < 1 % d'erreurs hors IA ; mesure de l'IA sur le vrai modèle.",
                "Sécurité : autorisations par rôle, chiffrement, en-têtes, aucune donnée sensible dans les journaux ou les URL.",
                "Fiabilité : comportement face aux pannes réelles des fournisseurs d'IA.",
                "Utilisabilité et accessibilité : cas manuels avec de vrais testeurs."],
               [["Unitaire", "Chiffrement, limiteur de débit, garde de production", "JUnit", nf[0]],
                ["Intégration", "Matrice d'autorisations, journaux sans contenu, pannes réelles", "REST Assured, fault.sh", nf[1]],
                ["Système", "Charge, concurrence, endurance, scans de sécurité", "JMeter, OWASP ZAP", nf[2]],
                ["Acceptation", "Exploitation, utilisabilité, ton de l'IA, accessibilité", "Kiwi (manuel)", nf[3]]])
    st = per("Structurel")
    type_block(3, "Tests structurels", "Vérifier le système **à partir de son code** (boîte blanche) : couverture, "
               "architecture, analyse statique.",
               ["Couverture des lignes ≥ 80 % sur les couches domain et application, mesurée par JaCoCo et bloquante.",
                "Frontières des 19 modules respectées (aucune dépendance interdite).",
                "Quality Gate SonarQube passée sur le back-end et le front."],
               [["Unitaire", "Frontières de modules, toString des types sensibles, messages d'erreur", "JUnit (règles)", st[0]],
                ["Système", "Analyse statique avec couverture importée", "SonarQube, JaCoCo", st[2]]])
    ch = per("Liés aux changements")

    def change_extra():
        table(["Suite", "Contenu", "Déclenchement", "Durée"], [
            ["smoke", f"{len(SMOKE)} cas critiques (tag `smoke`) + tests unitaires essentiels", "À chaque modification", "≈ 3 min"],
            ["regression", f"Les {sum(1 for c in cases if c.automated)} cas automatisés + 867 tests JUnit", "Par défaut dans Jenkins", "≈ 15 min hors CI"],
            ["nightly", f"regression + {len(NIGHTLY)} cas de charge, sécurité et modèle (tag `nightly`)", "La nuit", "≈ 40 min"],
            ["quality", "Build + tests unitaires + analyse SonarQube et Quality Gate", "Sur demande", "≈ 5 min"],
        ], [2.4, 8, 3.6, 2.4])
        p("**Confirmation** : chaque anomalie corrigée reçoit un test qui la reproduit ; il doit échouer avant la correction "
          "et passer après, puis il rejoint la suite de non-régression. Cas concernés : "
          + ", ".join(f"`{x}`" for x in CONFIRMATION) + ".")
        p("**Analyse d'impact** : grâce à la matrice de traçabilité, une modification d'une exigence désigne les cas à "
          "rejouer ; la suite regression les rejoue tous de toute façon.")
    type_block(4, "Tests liés aux changements (confirmation et non-régression)",
               "**Confirmation** (re-test) : l'anomalie corrigée l'est-elle vraiment ? **Non-régression** : après une "
               "modification, ce qui fonctionnait fonctionne-t-il encore ?",
               ["Toute la suite automatisée est la suite de non-régression, exécutée par Jenkins.",
                "Toute anomalie corrigée reçoit un test de confirmation, qui devient un test de non-régression.",
                "Les cas de l'IA, non déterministe, sont rejoués plusieurs fois pour distinguer un défaut stable d'un défaut "
                "intermittent."],
               [["Intégration", "Confirmations d'anomalies corrigées (ANO-01, ANO-02, ANO-03)", "REST Assured, JUnit", ch[1]],
                ["Acceptation", "Confirmation réglementaire : effacement du compte", "Playwright, REST Assured", ch[3]]],
               change_extra)
    mt = per("Maintenance")
    type_block(5, "Tests de maintenance", "Vérifier que le système reste correct **après une évolution de son environnement "
               "ou de sa configuration** : migration de données, changement de configuration ou de fournisseur, montée de "
               "version, sauvegarde et restauration, redémarrage, reprise après panne.",
               ["Les migrations de base (Flyway, uniquement vers l'avant) s'exécutent depuis une base vide à chaque suite "
                "de tests et à chaque démarrage à froid.",
                "Un changement de configuration (fournisseurs d'IA réels, profil de production) est vérifié au démarrage.",
                "Sauvegarde, restauration, redémarrage et reprise après panne réelle d'un fournisseur sont testés.",
                "Une montée de version d'outil ou de dépendance est validée par la suite regression complète."],
               [["Unitaire", "Garde de production (aucun composant de démonstration en production)", "JUnit", mt[0]],
                ["Intégration", "Démarrage avec les adaptateurs réels, profil prod, réindexation, pannes réelles", "JUnit, REST Assured, fault.sh", mt[1]],
                ["Acceptation", "Démarrage à froid, sauvegarde/restauration, redémarrage, dégradation propre", "Kiwi, scripts", mt[3]]])


def organisation() -> None:
    h("6. Environnement et outils", 1)
    table(["Outil", "Rôle", "Niveaux"], [
        ["Kiwi TCMS 16.5", "Gestion des tests : exigences, plans, cas, exécutions, anomalies", "Tous"],
        ["JUnit 5 · Mockito · Testcontainers", "Tests unitaires et d'intégration, base PostgreSQL jetable", "Unitaire, intégration"],
        ["JaCoCo", "Couverture du code", "Unitaire"],
        ["REST Assured + validateur OpenAPI", "Tests d'API sur l'application déployée", "Intégration, acceptation"],
        ["Playwright 1.63", "Parcours dans un vrai navigateur", "Système, acceptation"],
        ["GraphWalker 4.3.3", "Tests générés à partir d'un modèle", "Système"],
        ["Apache JMeter 5.6.3", "Charge, concurrence, endurance", "Système"],
        ["OWASP ZAP 2.16.1", "Scans de sécurité (instance locale uniquement)", "Système"],
        ["SonarQube 26.9", "Analyse statique, Quality Gate", "Système (structurel)"],
        ["Jenkins 2.580", "Intégration continue : exécution et envoi des résultats à Kiwi", "Tous"],
        ["Allure 2", "Rapport d'exécution unique", "Tous"],
        ["Docker Compose", "Stack de test isolée, pannes réelles", "Intégration à acceptation"],
    ], [5, 8.4, 3])
    h("7. Gestion des anomalies", 1)
    p("Toute différence entre le résultat attendu et le résultat observé devient une **anomalie** (ANO-xx), consignée avec "
      "sa reproduction, l'attendu, l'obtenu, l'analyse et la correction proposée, puis créée comme bug dans Kiwi TCMS et "
      "reliée aux exécutions qui la montrent.")
    table(["Gravité", "Définition"], [
        ["Bloquante", "Empêche une fonction critique ou met en danger une personne ou ses données ; bloque la mise en production"],
        ["Majeure", "Une fonction importante est dégradée, sans contournement simple"],
        ["Mineure", "Gêne limitée, contournement possible"],
    ], [3, 13.4])
    p("Cycle de vie : **Ouverte → Corrigée → Confirmée** (le test de confirmation passe) ; une anomalie corrigée dont le "
      "test échoue de nouveau est rouverte.")
    h("8. Critères globaux", 1)
    h("8.1 Suspension et reprise", 2)
    bullets([
        "**Suspension** d'un niveau si une anomalie bloquante empêche d'exécuter plus de 30 % de ses cas, ou si "
        "l'environnement est indisponible (stack arrêtée, clé du modèle d'IA refusée).",
        "**Reprise** après correction et confirmation de l'anomalie, ou retour de l'environnement ; les cas concernés sont "
        "rejoués intégralement.",
    ])
    h("8.2 Critères de fin de campagne", 2)
    bullets([
        "Critères de sortie des quatre niveaux atteints.",
        "Aucune anomalie bloquante ouverte ; les majeures sont corrigées ou acceptées par écrit.",
        "Chaque exigence a au moins un cas exécuté.",
    ])
    h("9. Livrables", 1)
    table(["Livrable", "Emplacement"], [
        ["Plan de test (ce document) et plan détaillé des cas", "`tests/docs/Theraply-plan-de-test.docx`, `tests/docs/test-plan.md`"],
        ["Exigences et matrice de traçabilité", "`tests/docs/requirements.md`, `traceability-matrix.md`"],
        ["Cas de test, exécutions et anomalies", "Kiwi TCMS (plan maître n° 1)"],
        ["Tests automatisés", "`src/test/java`, `tests/e2e`, `tests/mbt`, `tests/performance`, `tests/security`"],
        ["Rapports par phase, registre des anomalies, métriques, bilan", "`tests/docs/reports/`"],
        ["Rapport d'exécution", "Allure (`tests/reporting/report.sh`)"],
    ], [7.4, 9])
    h("10. Planning et rôles", 1)
    table(["Phase", "Activité", "Niveau / type"], [
        ["0 — Découverte", "Lecture du code et du cahier des charges, analyse des risques", "—"],
        ["1 — Infrastructure", "Stack de test, Kiwi, SonarQube, Jenkins", "—"],
        ["2 — Plan de test", "Exigences, cas, traçabilité, import dans Kiwi", "Tous"],
        ["3 — Unitaire + TDD", "Règles métier, fonctionnalité développée en TDD", "Unitaire · fonctionnel, structurel"],
        ["4–5 — Intégration et IA", "API déployée, IA réelle, pannes réelles", "Intégration · fonctionnel, non fonctionnel, maintenance"],
        ["6 — Système", "Parcours dans le navigateur", "Système · fonctionnel"],
        ["7 — Non fonctionnel", "Charge, sécurité, qualité du code", "Système · non fonctionnel, structurel"],
        ["8 — Model-Based Testing", "Tests générés du cycle du rendez-vous", "Système · fonctionnel"],
        ["9 — Intégration continue", "Pipeline Jenkins, suites smoke / regression / nightly / quality", "Changements (non-régression)"],
        ["10 — Synthèse", "Métriques, expérience de comparaison, bilan", "—"],
    ], [3.8, 7.2, 5.4])
    table(["Rôle", "Responsabilités"], [
        ["Responsable des tests", "Rédaction du plan et des cas, automatisation, exécution, suivi dans Kiwi, rapports"],
        ["Équipe de développement", "Correction des anomalies, revue des tests de confirmation"],
        ["Testeurs humains", "Cas manuels : utilisabilité, accessibilité, évaluation des réponses de l'IA, bêta"],
        ["Responsable produit / encadrant", "Validation du plan et des critères, décision de mise en bêta"],
    ], [4.5, 11.9])
    h("11. Risques du projet de test", 1)
    table(["Risque", "Conséquence", "Réponse prévue"], [
        ["IA non déterministe", "Un passage unique ne prouve rien", "Rejouer les cas d'IA plusieurs fois ; tester les propriétés, pas le texte exact"],
        ["Fournisseur d'IA indisponible ou clé refusée", "Cas d'IA non exécutables", "Les marquer bloqués, jamais simulés ; les rejouer dès le retour"],
        ["Ressources limitées (un poste, 6,7 Go pour Docker)", "Pas de charge à grande échelle ; CI lente", "Charge modeste ; outils lancés un par un ; mémoire bornée"],
        ["Base de test partagée entre les cas", "Interférences entre cas", "Données propres à chaque cas (identifiant unique)"],
        ["Tests dépendant de l'heure ou du fuseau", "Échecs intermittents", "Horloge injectée et horloge de démonstration ; analyse des échecs intermittents"],
        ["Données sensibles", "Fuite de données de santé", "Données fictives uniquement ; contrôle des journaux"],
    ], [4.4, 4.4, 7.6])


def execution_annex() -> None:
    page_break()
    h("Annexe A — Bilan d'exécution", 1)
    counts = Counter(status(c) for c in cases)
    p(f"Build de référence du 19/10/2026, IA réelle : **{counts['PASSED']} passés, {counts['FAILED'] + counts['ERROR']} échoués, "
      f"{counts['BLOCKED']} bloqué, {counts['IDLE']} non exécutés** (cas humains). Détail dans Kiwi TCMS et `tests/docs/reports/`.")
    figure(F_STATUS, "Figure 4 — Résultats par niveau.", 15.5)
    table(["Niveau", "Critères de sortie", "Résultat"], [
        ["Unitaire", "28/28 cas passés ; couverture 86 % (seuil 80 %) ; suite JUnit sans échec", "Atteint"],
        ["Intégration / API", "82/88 passés ; les 6 échecs sont reliés à des anomalies ; contrat OpenAPI respecté ; isolation tenue",
         "Atteint avec réserves"],
        ["Système", "MBT 14/14, Quality Gate passée, 0 alerte élevée ; mais concurrence en échec (ANO-11) et parcours patient "
         "interrompu (ANO-10, ANO-07)", "Non atteint"],
        ["Acceptation", "Exigences réglementaires démontrées, grille IA ≥ 4/5 ; parcours contractuel en échec ; 6 cas humains "
         "non exécutés", "Non atteint"],
    ], [3.2, 10.4, 2.8])
    sev = Counter(a["gravite"] for a in anomalies)
    fixed = sum(1 for a in anomalies if a["statut"].startswith("Corrigée"))
    p(f"**{len(anomalies)} anomalies** : {sev['Bloquante']} bloquantes, {sev['Majeure']} majeures, {sev['Mineure']} mineures ; "
      f"{fixed} corrigées et confirmées. Critère de fin de campagne **non atteint** : deux anomalies bloquantes restent "
      "ouvertes (ANO-06, ANO-11).")
    table(["Id", "Gravité", "Statut", "Anomalie"],
          [[a["id"], a["gravite"], a["statut"].split(" (")[0], a["titre"]] for a in anomalies], [1.7, 2.2, 2.3, 10.2], size=8)


def case_list() -> None:
    page_break()
    h("Annexe B — Liste des cas de test", 1)
    p("Légende des types : F = fonctionnel, NF = non fonctionnel, S = structurel, C = lié aux changements (confirmation), "
      "M = maintenance. Statut : build de référence du 19/10/2026.")
    short = {"Fonctionnel": "F", "Non fonctionnel": "NF", "Structurel": "S", "Liés aux changements": "C", "Maintenance": "M"}
    for plan in campaign.plans:
        h(LEVEL[plan.key], 2)
        table(["Id", "Titre", "Types", "Prio.", "Mode", "Statut"],
              [[c.id, c.titre, " · ".join(short[t] for t in types_of(c)), c.priorite, "Auto" if c.automated else "Manuel",
                STATUS_FR[status(c)]] for c in plan.cases], [3.2, 8.1, 1.5, 1.1, 1.3, 1.9], size=7.5)


def traceability() -> None:
    page_break()
    h("Annexe C — Traçabilité exigences → cas", 1)
    table(["Exigence", "Cas de test"], [[r, ", ".join(c.id for c in campaign.cases_for(r))] for r in campaign.requirements],
          [3.2, 13.2], size=7.5)


setup()
title_page()
introduction()
scope()
approach()
levels_section()
types_section()
organisation()
execution_annex()
case_list()
traceability()
doc.save(OUT)
print(f"{OUT} écrit")
