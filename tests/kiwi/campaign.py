"""Loads and validates the test campaign: tests/kiwi/plans.yaml + tests/kiwi/cases/*.yaml.

The YAML files are the single source of truth. generate_docs.py and sync_kiwi.py both start
here, so the documents and Kiwi TCMS can never disagree, and a case that breaks a rule stops
both of them before anything is written.
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

import yaml

KIWI_DIR = Path(__file__).resolve().parent
TESTS_DIR = KIWI_DIR.parent
REQUIREMENTS_FILE = TESTS_DIR / "docs" / "requirements.md"

ID_PATTERN = re.compile(r"^TC-(UNIT|INT|API|E2E|ACC|PERF|SEC|QUAL|MBT)(-(PAT|THE|IA|ADM|NF))?-\d{3}$")
REQ_PATTERN = re.compile(r"\|\s*(REQ-[A-Z]+(?:-[A-Z]+)?-\d{2})\s*\|")
TYPES = {"Fonctionnel", "Non fonctionnel", "Structurel"}
MODES = {"Automatisé", "Manuel"}
PRIORITIES = {"P1", "P2", "P3"}
EXTRA_TAGS = {"smoke", "nightly", "confirmation"}
REQUIRED = (
    "id", "titre", "description", "exigences", "type", "technique", "condition", "priorite",
    "mode", "outil", "donnees", "etapes", "attendu", "postconditions",
)
PRIORITY_LABELS = {"P1": "Haute", "P2": "Moyenne", "P3": "Basse"}
OBSERVED_PLACEHOLDER = (
    "À renseigner à l'exécution : statut et constat saisis sur l'exécution du cas dans le "
    "TestRun Kiwi (un cas peut avoir plusieurs exécutions, une par build)."
)

DEFAULT_JUSTIFICATION = (
    "Répétitif, résultat attendu objectif et stable, données contrôlables : fait partie de la "
    "suite de non-régression."
)

DOMAINS = {
    "REQ-PAT": "Application patient",
    "REQ-THE": "Application thérapeute",
    "REQ-IA": "Services IA",
    "REQ-ADM": "Administration",
    "REQ-NF": "Transverse",
}


@dataclass
class Case:
    id: str
    titre: str
    description: str
    exigences: list[str]
    type: str
    technique: str
    condition: str
    priorite: str
    mode: str
    outil: str
    donnees: str
    etapes: list[str]
    attendu: str
    postconditions: str
    plan: "Plan"
    preconditions: str | None = None
    justification: str | None = None
    existant: str | None = None
    affectation: str | None = None
    tags: list[str] = field(default_factory=list)

    @property
    def automated(self) -> bool:
        return self.mode == "Automatisé"

    @property
    def priority_label(self) -> str:
        """Haute / Moyenne / Basse, with the Kiwi code: « Haute (P1) »."""
        return f"{PRIORITY_LABELS[self.priorite]} ({self.priorite})"

    @property
    def assignee(self) -> str:
        return self.affectation or self.plan.assignee

    @property
    def summary(self) -> str:
        # Kiwi HTML-escapes a straight apostrophe in titles (d&#x27;un); the typographic one is
        # stored as typed.
        return f"{self.id} — {self.titre}".replace("'", "’")

    @property
    def domain(self) -> str:
        first = self.exigences[0]
        return next(label for prefix, label in DOMAINS.items() if first.startswith(prefix + "-"))

    @property
    def effective_preconditions(self) -> str:
        return (self.preconditions or self.plan.preconditions).strip()

    @property
    def effective_justification(self) -> str:
        return (self.justification or DEFAULT_JUSTIFICATION).strip()

    @property
    def all_tags(self) -> list[str]:
        """Level, type, mode, tool and suite tags (stratégie §6: smoke / regression / nightly)."""
        tags = [self.plan.key, slug(self.type), "automatise" if self.automated else "manuel"]
        tags.append("outil-" + slug(self.outil.split(" (")[0].split(" + ")[0]))
        tags += self.tags
        if self.automated and "nightly" not in self.tags:
            tags.append("regression")
        return sorted(set(tags))


@dataclass
class Plan:
    key: str
    name: str
    type: str
    text: str
    preconditions: str
    assignee: str
    cases: list[Case] = field(default_factory=list)


@dataclass
class Campaign:
    product: str
    classification: str
    version: str
    build: str
    master_name: str
    master_type: str
    master_text: str
    plans: list[Plan]
    requirements: list[str]

    @property
    def cases(self) -> list[Case]:
        return [case for plan in self.plans for case in plan.cases]

    def cases_for(self, requirement: str) -> list[Case]:
        return [case for case in self.cases if requirement in case.exigences]


def slug(text: str) -> str:
    table = str.maketrans("éèêàâîïôûùç", "eeeaaiiouuc")
    return re.sub(r"[^a-z0-9]+", "-", text.lower().translate(table)).strip("-")


def load() -> Campaign:
    requirements = REQ_PATTERN.findall(REQUIREMENTS_FILE.read_text(encoding="utf-8"))
    config = yaml.safe_load((KIWI_DIR / "plans.yaml").read_text(encoding="utf-8"))
    plans = []
    errors: list[str] = []
    for spec in config["plans"]:
        plan = Plan(
            spec["cle"], spec["nom"], spec["type"], spec["texte"].strip(), spec["preconditions"],
            spec.get("affectation", config["affectation"]),
        )
        for raw in yaml.safe_load((KIWI_DIR / spec["fichier"]).read_text(encoding="utf-8")) or []:
            missing = [key for key in REQUIRED if not raw.get(key)]
            if missing:
                errors.append(f"{raw.get('id', '?')}: champs manquants {missing}")
                continue
            plan.cases.append(Case(plan=plan, **raw))
        plans.append(plan)

    campaign = Campaign(
        product=config["produit"],
        classification=config["classification"],
        version=str(config["version"]),
        build=str(config["build"]),
        master_name=config["plan_maitre"]["nom"],
        master_type=config["plan_maitre"]["type"],
        master_text=config["plan_maitre"]["texte"].strip(),
        plans=plans,
        requirements=requirements,
    )
    errors += validate(campaign)
    if errors:
        print("La campagne ne respecte pas les règles :", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        sys.exit(1)
    return campaign


def validate(campaign: Campaign) -> list[str]:
    errors = []
    seen: set[str] = set()
    known = set(campaign.requirements)
    for case in campaign.cases:
        if case.id in seen:
            errors.append(f"{case.id}: identifiant en double")
        seen.add(case.id)
        if not ID_PATTERN.match(case.id):
            errors.append(f"{case.id}: identifiant hors nomenclature TC-<NIVEAU>-<DOMAINE>-<n°>")
        if case.type not in TYPES:
            errors.append(f"{case.id}: type inconnu « {case.type} »")
        if case.mode not in MODES:
            errors.append(f"{case.id}: mode inconnu « {case.mode} »")
        if case.priorite not in PRIORITIES:
            errors.append(f"{case.id}: priorité inconnue « {case.priorite} »")
        if not case.automated and not case.justification:
            errors.append(f"{case.id}: un cas manuel doit justifier pourquoi il n'est pas automatisé")
        for tag in case.tags:
            if tag not in EXTRA_TAGS:
                errors.append(f"{case.id}: étiquette inconnue « {tag} »")
        for requirement in case.exigences:
            if requirement not in known:
                errors.append(f"{case.id}: exigence inconnue {requirement}")
    for requirement in campaign.requirements:
        if not campaign.cases_for(requirement):
            errors.append(f"{requirement}: aucune exigence ne doit rester sans cas de test")
    return errors
