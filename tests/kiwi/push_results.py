"""Pushes one execution of the campaign into Kiwi TCMS: a TestRun per plan for the given build,
each case's status, a comment with the evidence, and the anomaly (Kiwi bug) behind a failure.

Evidence, most specific first, for each case:
  1. a test that names the case: Allure result with the TC id as TMS link or title prefix,
     Playwright JUnit test titled "TC-…", GraphWalker test;
  2. the existing JUnit classes the case is linked to ("existant"), from Surefire XML;
  3. tests/kiwi/results-extra.yaml: what a script or a person executed (load, security, quality,
     operational and manual cases) with its evidence;
  otherwise the execution stays IDLE (not executed).

    tests/kiwi/.venv/Scripts/python tests/kiwi/push_results.py --build "2026-10-18" [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from campaign import KIWI_DIR, TESTS_DIR, Case, load, slug

ROOT = TESTS_DIR.parent
TC = re.compile(r"\b(TC-[A-Z0-9]+(?:-[A-Z]+)?-\d{3})\b")
RANK = {"FAILED": 4, "ERROR": 3, "BLOCKED": 2, "PASSED": 1}


@dataclass
class Evidence:
    status: str
    source: str
    details: list[str] = field(default_factory=list)


def worst(statuses: list[str]) -> str:
    return max(statuses, key=lambda s: RANK.get(s, 0)) if statuses else "IDLE"


def allure_results(root: Path = ROOT) -> dict[str, list[tuple[str, str, str]]]:
    """TC id → [(status, test name, message)] from every Allure results directory."""
    found: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
    dirs = [root / "target" / "allure-results", root / "tests" / "mbt" / "target" / "allure-results"]
    for directory in dirs:
        for path in directory.glob("*-result.json") if directory.exists() else []:
            result = json.loads(path.read_text(encoding="utf-8"))
            ids = {link["name"] for link in result.get("links", []) if link.get("type") == "tms"}
            ids |= set(TC.findall(result.get("name", "")))
            message = (result.get("statusDetails") or {}).get("message", "") or ""
            status = {"passed": "PASSED", "failed": "FAILED", "broken": "ERROR", "skipped": "BLOCKED"}.get(
                result.get("status"), "ERROR")
            for case_id in ids:
                found[case_id].append((status, result.get("name", ""), message[:300]))
    return found


def junit_results(path: Path) -> dict[str, list[tuple[str, str, str]]]:
    """Per JUnit test case: key = TC id in its name, or 'class:<SimpleName>'."""
    found: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
    if not path.exists():
        return found
    files = [path] if path.is_file() else list(path.glob("TEST-*.xml"))
    for file in files:
        for case in ET.parse(file).getroot().iter("testcase"):
            name = case.get("name", "")
            classname = case.get("classname", "")
            failure = case.find("failure") if case.find("failure") is not None else case.find("error")
            skipped = case.find("skipped")
            if failure is not None:
                status, message = "FAILED", (failure.get("message") or "")[:300]
            elif skipped is not None:
                status, message = "BLOCKED", (skipped.get("message") or "")[:300]
            else:
                status, message = "PASSED", ""
            for case_id in set(TC.findall(name)) | set(TC.findall(classname)):
                found[case_id].append((status, name, message))
            simple = classname.split(".")[-1].split("$")[0]
            found["class:" + simple].append((status, name, message))
    return found


def collect(cases: list[Case], root: Path = ROOT, use_extra: bool = True) -> dict[str, Evidence]:
    explicit = allure_results(root)
    e2e = sorted((root / "tests" / "e2e" / "rapports").glob("junit*.xml"))
    for source in (*e2e, root / "tests" / "mbt" / "target" / "surefire-reports"):
        for key, items in junit_results(source).items():
            if key.startswith("TC-"):
                explicit[key].extend(items)
    by_class = junit_results(root / "target" / "surefire-reports")
    for key, items in by_class.items():
        if key.startswith("TC-"):
            explicit[key].extend(items)
    extra_file = KIWI_DIR / "results-extra.yaml"
    extra = yaml.safe_load(extra_file.read_text(encoding="utf-8")) if use_extra and extra_file.exists() else {}

    evidence: dict[str, Evidence] = {}
    for case in cases:
        if case.id in explicit:
            items = explicit[case.id]
            # Blocked in one run but executed in another: the execution is the evidence.
            items = [i for i in items if i[0] != "BLOCKED"] or items
            evidence[case.id] = Evidence(
                worst([s for s, _, _ in items]),
                "tests nommés par l'identifiant du cas",
                [f"{s} — {n}" + (f" — {m}" if m else "") for s, n, m in items][:15])
        elif case.id in (extra or {}):
            item = extra[case.id]
            evidence[case.id] = Evidence(item["statut"], item.get("source", "exécution hors JUnit"), [item.get("commentaire", "")])
        elif case.existant:
            classes = [c.strip().split(" ")[0] for c in case.existant.split(",")]
            items = [i for c in classes for i in by_class.get("class:" + c, [])]
            # A test skipped elsewhere in a linked class does not block this case: only when
            # nothing ran is the case blocked.
            ran = [i for i in items if i[0] != "BLOCKED"]
            items = ran or items
            if items:
                failed = [f"{s} — {n} — {m}" for s, n, m in items if s != "PASSED"]
                evidence[case.id] = Evidence(
                    worst([s for s, _, _ in items]),
                    "classes JUnit reliées : " + ", ".join(classes),
                    [f"{sum(1 for s, _, _ in items if s == 'PASSED')}/{len(items)} tests passés"] + failed[:10])
    return evidence


def anomalies_by_case() -> dict[str, list[dict]]:
    items = yaml.safe_load((KIWI_DIR / "anomalies.yaml").read_text(encoding="utf-8"))
    mapping: dict[str, list[dict]] = defaultdict(list)
    for item in items:
        for case_id in item.get("cas", []):
            mapping[case_id].append(item)
    return mapping


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--build", required=True)
    parser.add_argument("--summary", default="Campagne complète")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--results-root", type=Path, default=ROOT,
                        help="checkout whose target/ holds the results (default: this repository)")
    parser.add_argument("--only-executed", action="store_true",
                        help="ignore results-extra.yaml and leave out cases without evidence (partial runs)")
    args = parser.parse_args()

    campaign = load()
    evidence = collect(campaign.cases, args.results_root, use_extra=not args.only_executed)
    anomalies = anomalies_by_case()
    counts = defaultdict(int)
    for case in campaign.cases:
        counts[evidence[case.id].status if case.id in evidence else "IDLE"] += 1
    print("Statuts :", dict(counts))
    if args.dry_run:
        for case in campaign.cases:
            e = evidence.get(case.id)
            print(f"{case.id:18} {e.status if e else 'IDLE':8} {e.source if e else ''}")
        return

    from sync_kiwi import connect, read_env

    env = read_env()
    rpc = connect(env)
    me = rpc.User.filter({"username": env["KIWI_USERNAME"]})[0]
    product = rpc.Product.filter({"name": campaign.product})[0]
    version = rpc.Version.filter({"product": product["id"], "value": campaign.version})[0]
    builds = rpc.Build.filter({"version": version["id"], "name": args.build})
    build = builds[0] if builds else rpc.Build.create({"version": version["id"], "name": args.build, "is_active": True})
    statuses = {s["name"]: s["id"] for s in rpc.TestExecutionStatus.filter({})}
    confirmed = rpc.TestCaseStatus.filter({"name": "CONFIRMED"})[0]["id"]
    severities = {s["name"]: s["id"] for s in rpc.Severity.filter({})} if hasattr(rpc, "Severity") else {}
    bugs: dict[str, int] = {}

    def bug_for(anomaly: dict) -> int:
        if anomaly["id"] in bugs:
            return bugs[anomaly["id"]]
        summary = f"{anomaly['id']} — {anomaly['titre']}".replace("'", "’")
        found = rpc.Bug.filter({"summary": summary, "product": product["id"]})
        if found:
            bugs[anomaly["id"]] = found[0]["pk"]
            return found[0]["pk"]
        text = "\n".join([
            f"**Gravité :** {anomaly['gravite']} · **Statut :** {anomaly['statut']}",
            f"**Exigences :** {', '.join(anomaly['exigences'])} · **Cas :** {', '.join(anomaly['cas'])}",
            f"**Trouvée par :** {anomaly['trouvee_par']}", "", "### Description", anomaly["description"].strip(),
            "", "### Reproduction", *[f"{i}. {s}" for i, s in enumerate(anomaly["reproduction"], 1)],
            "", f"**Attendu :** {anomaly['attendu']}", f"**Obtenu :** {anomaly['obtenu']}".strip(),
            "", "### Analyse", str(anomaly["analyse"]).strip(), "", "### Correction", str(anomaly["correction"]).strip(),
        ]).replace("'", "’")
        values = {"summary": summary, "reporter": me["id"], "product": product["id"], "version": version["id"],
                  "build": build["id"], "status": anomaly["statut"].startswith("Ouverte"), "text": text}
        severity_name = {"Bloquante": "Critical", "Majeure": "High", "Mineure": "Medium"}.get(anomaly["gravite"])
        if severity_name and severity_name in severities:
            values["severity"] = severities[severity_name]
        bugs[anomaly["id"]] = rpc.Bug.create(values)["id"]
        return bugs[anomaly["id"]]

    base = env["KIWI_URL"].split("/xml-rpc")[0]
    for plan in campaign.plans:
        executed = [c for c in plan.cases if c.id in evidence or not args.only_executed]
        if not executed:
            continue
        plan_id = rpc.TestPlan.filter({"product": product["id"], "name": plan.name})[0]["id"]
        summary = f"{args.summary} — {plan.name.split(': ', 1)[-1]} — build {args.build}".replace("'", "’")
        # Re-pushing the same build updates its run rather than creating a second one.
        runs = rpc.TestRun.filter({"plan": plan_id, "build": build["id"], "summary": summary})
        run = runs[0] if runs else rpc.TestRun.create({
            "summary": summary, "manager": me["id"], "plan": plan_id, "build": build["id"],
            "notes": "Résultats importés par tests/kiwi/push_results.py depuis Allure, Surefire, Playwright, "
                     "GraphWalker et tests/kiwi/results-extra.yaml.",
        })
        started = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        for tag in (plan.key, "campagne", slug(args.build)):
            rpc.TestRun.add_tag(run["id"], tag)
        existing = {e["case"]: e for e in rpc.TestExecution.filter({"run": run["id"]})}
        cases_by_summary = {c["summary"]: c["id"] for c in rpc.TestCase.filter({"plan": plan_id})}
        for case in executed:
            case_id = cases_by_summary[case.summary]
            if case_id in existing:
                execution = existing[case_id]
            else:
                # Kiwi only runs confirmed cases; executing a case is what confirms it here.
                rpc.TestCase.update(case_id, {"case_status": confirmed})
                executions = rpc.TestRun.add_case(run["id"], case_id)
                execution = executions[0] if isinstance(executions, list) else executions
            e = evidence.get(case.id)
            status = e.status if e else "IDLE"
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            rpc.TestExecution.update(execution["id"], {"status": statuses[status], "tested_by": me["id"], "build": build["id"],
                                                       "start_date": now, "stop_date": now})
            comment = (f"Source : {e.source}\n" + "\n".join(e.details)) if e else "Non exécuté dans ce build."
            rpc.TestExecution.add_comment(execution["id"], comment.replace("'", "’")[:4000])
            if status in ("FAILED", "ERROR", "BLOCKED"):
                for anomaly in anomalies.get(case.id, []):
                    if anomaly["statut"].startswith("Ouverte"):
                        rpc.Bug.add_execution(bug_for(anomaly), execution["id"])
        # Start and end of the import, so Kiwi's dashboard and trends see a finished run.
        rpc.TestRun.update(run["id"], {"start_date": started, "stop_date": datetime.now().strftime("%Y-%m-%d %H:%M:%S")})
        print(f"  {plan.name}: TestRun {base}/runs/{run['id']}/")
    # The whole register goes to Kiwi, fixed anomalies included (closed bugs).
    for anomaly in yaml.safe_load((KIWI_DIR / "anomalies.yaml").read_text(encoding="utf-8")):
        bug_for(anomaly)
    print("Anomalies liées :", ", ".join(sorted(bugs)) or "aucune")


if __name__ == "__main__":
    main()
