"""Builds one Allure results directory for the whole campaign, labelled from the campaign itself.

Every result from JUnit, the deployed campaign, GraphWalker and Playwright is copied into one
directory and given, from tests/kiwi/cases/*.yaml:
  epic / parentSuite = test level · feature = module · story = each requirement covered ·
  severity = case priority (P1 critical, P2 normal, P3 minor) · tags = type, tool, mode ·
  links = the case in Kiwi TCMS (tms) and each anomaly behind it (issue, its Kiwi bug).
Results that belong to no case (existing JUnit tests not linked to one) are labelled by module.
Then categories.json, environment.properties and executor.json are added, and the previous
report's history/ is copied in so Allure can draw its trend charts.

    tests/kiwi/.venv/Scripts/python tests/kiwi/enrich_allure.py --out tests/reporting/allure-results \
        [--history tests/reporting/allure-report/history] [--build "Run 2"] [--offline]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
from collections import defaultdict
from pathlib import Path

import yaml

from campaign import KIWI_DIR, TESTS_DIR, load
from push_results import TC

ROOT = TESTS_DIR.parent
SOURCES = [
    ROOT / "target" / "allure-results",
    ROOT / "tests" / "mbt" / "target" / "allure-results",
    ROOT / "tests" / "e2e" / "rapports" / "allure-results",
]
SEVERITY = {"P1": "critical", "P2": "normal", "P3": "minor"}
LEVEL = {"unitaire": "1 · Unitaire", "integration": "2 · Intégration / API", "systeme": "3 · Système",
         "acceptation": "4 · Acceptation"}


def kiwi_links(offline: bool) -> tuple[dict[str, str], dict[str, str]]:
    """TC id → Kiwi case URL and ANO id → Kiwi bug URL (empty when Kiwi is not reachable)."""
    if offline:
        return {}, {}
    try:
        from sync_kiwi import connect, read_env

        env = read_env()
        rpc = connect(env)
        base = env["KIWI_URL"].split("/xml-rpc")[0]
        cases = {c["summary"].split(" — ")[0]: f"{base}/case/{c['id']}/" for c in rpc.TestCase.filter({})}
        bugs = {b["summary"].split(" — ")[0]: f"{base}/bugs/{b['pk']}/" for b in rpc.Bug.filter({})}
        return cases, bugs
    except Exception as e:  # noqa: BLE001 — the report must still build without Kiwi
        print(f"Kiwi injoignable ({type(e).__name__}) : liens Kiwi omis")
        return {}, {}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--history", type=Path)
    parser.add_argument("--build", default="Campagne locale")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()

    campaign = load()
    by_id = {c.id: c for c in campaign.cases}
    by_class: dict[str, list] = defaultdict(list)
    for case in campaign.cases:
        for cls in (case.existant or "").split(","):
            if cls.strip():
                by_class[cls.strip().split(" ")[0]].append(case)
    anomalies = yaml.safe_load((KIWI_DIR / "anomalies.yaml").read_text(encoding="utf-8"))
    anomalies_of: dict[str, list[dict]] = defaultdict(list)
    for a in anomalies:
        for case_id in a["cas"]:
            anomalies_of[case_id].append(a)
    case_urls, bug_urls = kiwi_links(args.offline)

    shutil.rmtree(args.out, ignore_errors=True)
    args.out.mkdir(parents=True)
    counts = defaultdict(int)
    for source in SOURCES:
        if not source.exists():
            continue
        for path in source.iterdir():
            if not path.is_file():
                continue
            if not path.name.endswith("-result.json"):
                shutil.copy2(path, args.out / path.name)  # attachments, containers
                continue
            result = json.loads(path.read_text(encoding="utf-8"))
            labels = [l for l in result.get("labels", [])
                      if l["name"] not in ("epic", "feature", "story", "severity", "parentSuite")]
            links = [l for l in result.get("links", []) if l.get("type") != "tms"]
            ids = {l["name"] for l in result.get("links", []) if l.get("type") == "tms"}
            ids |= set(TC.findall(result.get("name", "")))
            test_class = next((l["value"] for l in labels if l["name"] == "testClass"), "")
            cases = [by_id[i] for i in sorted(ids) if i in by_id]
            if not cases and test_class:
                cases = by_class.get(test_class.split(".")[-1], [])
            if cases:
                counts["reliés à un cas"] += 1
                lead = cases[0]
                labels += [{"name": "epic", "value": LEVEL.get(lead.plan.key, lead.plan.key)},
                           {"name": "parentSuite", "value": LEVEL.get(lead.plan.key, lead.plan.key)},
                           {"name": "feature", "value": lead.domain},
                           {"name": "severity", "value": SEVERITY.get(lead.priorite, "normal")}]
                labels += [{"name": "story", "value": r} for r in sorted({r for c in cases for r in c.exigences})]
                labels += [{"name": "tag", "value": t} for t in sorted({lead.type, lead.outil, lead.mode})]
                for c in cases:
                    links.append({"name": c.id, "type": "tms", "url": case_urls.get(c.id, "")})
                    for a in anomalies_of.get(c.id, []):
                        links.append({"name": f"{a['id']} ({a['statut'].split(' ')[0].lower()})",
                                      "type": "issue", "url": bug_urls.get(a["id"], "")})
            else:
                counts["suite JUnit hors cas"] += 1
                module = re.sub(r"^com\.theraply\.?", "", test_class).split(".")[0] or "racine"
                labels += [{"name": "epic", "value": "0 · Suite JUnit (sans cas dédié)"},
                           {"name": "parentSuite", "value": "0 · Suite JUnit (sans cas dédié)"},
                           {"name": "feature", "value": module}, {"name": "severity", "value": "normal"}]
            result["labels"] = labels
            result["links"] = links
            (args.out / path.name).write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")

    reporting = TESTS_DIR / "reporting" / "allure"
    for name in ("categories.json",):
        shutil.copy2(reporting / name, args.out / name)
    (args.out / "environment.properties").write_text("\n".join([
        "Application=Theraply (Spring Boot 4.1.1, Java 25, Angular 22)",
        "Stack=tests/infra/docker-compose.test.yml — profil app (API :18080, front :14200)",
        "Base=PostgreSQL 17 + pgvector (Testcontainers pour JUnit)",
        "Modele.de.langage=Ollama Cloud gpt-oss:120b (réel, jamais mocké)",
        "Embeddings=Ollama local bge-m3 (1024 dimensions)",
        "Gestion.des.tests=Kiwi TCMS 16.5 — https://localhost:8444/plan/1/",
        f"Cas.de.test={len(campaign.cases)} cas, {len(campaign.requirements)} exigences",
        f"Anomalies={len(anomalies)} (ANO-01 à ANO-{len(anomalies):02d})",
    ]) + "\n", encoding="utf-8")
    (args.out / "executor.json").write_text(json.dumps({
        "name": "Campagne de test Theraply", "type": "jenkins", "buildName": args.build,
        "reportName": "Theraply — campagne de test",
    }, ensure_ascii=False), encoding="utf-8")
    if args.history and args.history.exists():
        shutil.copytree(args.history, args.out / "history")
    print(f"{args.out} : {dict(counts)}{' + historique' if args.history and args.history.exists() else ''}")


if __name__ == "__main__":
    main()
