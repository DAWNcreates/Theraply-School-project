"""Computes the campaign metrics of TEST_STRATEGY.md §10 and writes tests/docs/reports/metrics.md.

Inputs: the campaign (cases, requirements), the evidence push_results.py would send to Kiwi,
the anomaly register, measured durations (tests/kiwi/durations.yaml), JaCoCo and GraphWalker
outputs, and the size of each tool's configuration in the repository.

    tests/kiwi/.venv/Scripts/python tests/kiwi/metrics.py
"""

from __future__ import annotations

import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

import yaml

from campaign import KIWI_DIR, TESTS_DIR, load
from push_results import collect

ROOT = TESTS_DIR.parent
OUT = TESTS_DIR / "docs" / "reports" / "metrics.md"

TOOL_FILES = {
    "Kiwi TCMS (import, push, docs)": ["tests/kiwi/*.py", "tests/kiwi/*.yaml", "tests/kiwi/cases/*.yaml"],
    "JUnit 5 / REST Assured (campagne déployée)": ["src/test/java/com/theraply/campaign/*.java"],
    "Playwright": ["tests/e2e/*.ts", "tests/e2e/lib/*.ts", "tests/e2e/pages/*.ts", "tests/e2e/specs/*.ts"],
    "GraphWalker": ["tests/mbt/pom.xml", "tests/mbt/run.sh", "tests/mbt/src/**/*.java", "tests/mbt/src/**/*.json"],
    "JMeter": ["tests/performance/*.mjs", "tests/performance/run.sh"],
    "OWASP ZAP": ["tests/security/zap.sh"],
    "SonarQube": ["tests/quality/sonar.sh"],
    "Jenkins": ["Jenkinsfile", "tests/infra/jenkins/*"],
    "Docker Compose (infra de test)": ["tests/infra/docker-compose.test.yml", "tests/infra/fault.sh"],
}


def lines(patterns: list[str]) -> tuple[int, int]:
    files = {p for pattern in patterns for p in ROOT.glob(pattern) if p.is_file()}
    return len(files), sum(len(p.read_text(encoding="utf-8", errors="ignore").splitlines()) for p in files)


def level_of(case_id: str) -> str:
    kind = case_id.split("-")[1]
    return {"UNIT": "Unitaire", "API": "Intégration / API", "INT": "Intégration / API", "E2E": "Système",
            "MBT": "Système", "PERF": "Système", "SEC": "Système", "QUAL": "Système", "ACC": "Acceptation"}[kind]


def main() -> None:
    campaign = load()
    evidence = collect(campaign.cases)
    anomalies = yaml.safe_load((KIWI_DIR / "anomalies.yaml").read_text(encoding="utf-8"))
    durations = yaml.safe_load((KIWI_DIR / "durations.yaml").read_text(encoding="utf-8"))
    out: list[str] = ["# Métriques de la campagne", "",
                      "> Généré par `tests/kiwi/metrics.py` (stratégie §10). Sources : cas et exigences "
                      "(`tests/kiwi`), résultats (Allure, Surefire, Playwright, GraphWalker, "
                      "`results-extra.yaml`), registre des anomalies, durées mesurées, JaCoCo.", ""]

    # 1. Requirements coverage
    executed = {c.id for c in campaign.cases if c.id in evidence and evidence[c.id].status != "BLOCKED"}
    req_any = [r for r in campaign.requirements if campaign.cases_for(r)]
    req_exec = [r for r in campaign.requirements if any(c.id in executed for c in campaign.cases_for(r))]
    req_pass = [r for r in campaign.requirements
                if campaign.cases_for(r) and all(evidence.get(c.id) and evidence[c.id].status == "PASSED"
                                                  for c in campaign.cases_for(r) if c.id in executed)
                and any(c.id in executed for c in campaign.cases_for(r))]
    total = len(campaign.requirements)
    out += ["## 1. Couverture des exigences", "",
            "| Mesure | Valeur |", "|---|---|",
            f"| Exigences couvertes par au moins un cas | {len(req_any)}/{total} ({100 * len(req_any) / total:.0f} %) |",
            f"| Exigences dont au moins un cas a été exécuté | {len(req_exec)}/{total} ({100 * len(req_exec) / total:.0f} %) |",
            f"| Exigences dont tous les cas exécutés sont passés | {len(req_pass)}/{total} ({100 * len(req_pass) / total:.0f} %) |",
            ""]

    # 2. Manual vs automated, and statuses
    by_mode = Counter(c.mode for c in campaign.cases)
    statuses = Counter(evidence[c.id].status if c.id in evidence else "IDLE" for c in campaign.cases)
    out += ["## 2. Cas manuels et automatisés, statuts", "",
            f"{len(campaign.cases)} cas : **{by_mode['Automatisé']} automatisés** "
            f"({100 * by_mode['Automatisé'] / len(campaign.cases):.0f} %) et **{by_mode['Manuel']} manuels**.", "",
            "| Niveau | Cas | Passés | Échoués | Bloqués | Non exécutés |", "|---|---|---|---|---|---|"]
    for plan in campaign.plans:
        s = Counter(evidence[c.id].status if c.id in evidence else "IDLE" for c in plan.cases)
        out.append(f"| {plan.name.split(': ', 1)[-1]} | {len(plan.cases)} | {s['PASSED']} | "
                   f"{s['FAILED'] + s['ERROR']} | {s['BLOCKED']} | {s['IDLE']} |")
    out.append(f"| **Total** | **{len(campaign.cases)}** | **{statuses['PASSED']}** | "
               f"**{statuses['FAILED'] + statuses['ERROR']}** | **{statuses['BLOCKED']}** | **{statuses['IDLE']}** |")
    out.append("")

    # 3. Durations
    out += ["## 3. Durées d'exécution", "", "| Étape | Outil | Durée |", "|---|---|---|"]
    for item in durations:
        out.append(f"| {item['etape']} | {item['outil']} | {item['duree']} |")
    out.append("")

    # 4. Anomalies by level and tool
    by_level: dict[str, Counter] = defaultdict(Counter)
    by_tool: Counter = Counter()
    for a in anomalies:
        first = a["cas"][0]
        by_level[level_of(first)][a["gravite"]] += 1
        by_tool[a.get("outil") or a["trouvee_par"].split("—")[-1].strip()[:60]] += 1
    out += ["## 4. Anomalies par niveau et par outil", "",
            f"{len(anomalies)} anomalies, dont {sum(1 for a in anomalies if a['statut'].startswith('Ouverte'))} ouvertes.", "",
            "| Niveau (premier cas lié) | Bloquantes | Majeures | Mineures | Total |", "|---|---|---|---|---|"]
    for level in ["Unitaire", "Intégration / API", "Système", "Acceptation"]:
        c = by_level.get(level, Counter())
        out.append(f"| {level} | {c['Bloquante']} | {c['Majeure']} | {c['Mineure']} | {sum(c.values())} |")
    out += ["", "| Révélée par | Anomalies |", "|---|---|"]
    for tool, n in by_tool.most_common():
        out.append(f"| {tool} | {n} |")
    out.append("")

    # 5. Failures automatically linked
    failed = [c for c in campaign.cases if c.id in evidence and evidence[c.id].status in ("FAILED", "ERROR")]
    with_anomaly = [c for c in failed if any(c.id in a["cas"] for a in anomalies)]
    explicit = [c for c in failed if evidence[c.id].source.startswith("tests nommés")]
    out += ["## 5. Échecs reliés automatiquement", "", "| Mesure | Valeur |", "|---|---|",
            f"| Cas en échec | {len(failed)} |",
            f"| … dont l'échec est rattaché à son cas par l'identifiant TC du test (Allure / JUnit / Playwright) | {len(explicit)}/{len(failed)} |",
            f"| … dont l'échec est lié à une anomalie du registre (bug Kiwi) | {len(with_anomaly)}/{len(failed)} |",
            ""]

    # 6. Integration effort
    out += ["## 6. Effort d'intégration des outils", "", "| Outil | Fichiers | Lignes |", "|---|---|---|"]
    for tool, patterns in TOOL_FILES.items():
        files, count = lines(patterns)
        out.append(f"| {tool} | {files} | {count} |")
    out.append("")

    # 7. Code and model coverage
    jacoco = ROOT / "target" / "site" / "jacoco" / "jacoco.csv"
    if jacoco.exists():
        rows = list(csv.DictReader(jacoco.open(encoding="utf-8")))
        def ratio(filter_, covered, missed):
            c = sum(int(r[covered]) for r in rows if filter_(r)); m = sum(int(r[missed]) for r in rows if filter_(r))
            return f"{100 * c / (c + m):.1f} %" if c + m else "—"
        out += ["## 7. Couverture du code et du modèle", "", "| Périmètre | Lignes | Branches | Instructions |", "|---|---|---|---|"]
        for label, f in [("Tout le code", lambda r: True), ("Couche domain", lambda r: r["PACKAGE"].endswith(".domain")),
                         ("Couche application (services)", lambda r: r["PACKAGE"].endswith(".application"))]:
            out.append(f"| {label} | {ratio(f, 'LINE_COVERED', 'LINE_MISSED')} | {ratio(f, 'BRANCH_COVERED', 'BRANCH_MISSED')} | "
                       f"{ratio(f, 'INSTRUCTION_COVERED', 'INSTRUCTION_MISSED')} |")
    for name in ("edge-coverage", "random"):
        stats = ROOT / "tests" / "mbt" / "target" / f"mbt-{name}.json"
        if stats.exists():
            s = json.loads(stats.read_text(encoding="utf-8"))
            out.append(f"| Modèle MBT ({name}) | arêtes {s['edgeCoverage']} % ({s['totalNumberOfVisitedEdges']}/{s['totalNumberOfEdges']}) "
                       f"| sommets {s['vertexCoverage']} % ({s['totalNumberOfVisitedVertices']}/{s['totalNumberOfVertices']}) | — |")
    out.append("")
    OUT.write_text("\n".join(out), encoding="utf-8", newline="\n")
    print(f"metrics.md écrit — statuts {dict(statuses)}")


if __name__ == "__main__":
    main()
