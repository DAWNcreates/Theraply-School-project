"""Creates or updates the whole campaign in Kiwi TCMS: product, version, build, categories,
components, the master plan, one plan per level, and every test case with its tags.

Idempotent: a case is found again by its TC identifier, so running this twice updates rather
than duplicates. Credentials come from KIWI_URL / KIWI_USERNAME / KIWI_PASSWORD in the
repository's .env (never committed).

    tests/kiwi/.venv/Scripts/python tests/kiwi/sync_kiwi.py [--status CONFIRMED] [--dry-run]
"""

from __future__ import annotations

import argparse
import os
import ssl
from urllib.parse import urlparse

from campaign import DOMAINS, OBSERVED_PLACEHOLDER, TESTS_DIR, Campaign, Case, load

ENV_FILE = TESTS_DIR.parent / ".env"


def read_env() -> dict[str, str]:
    values = {}
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        if line.startswith("KIWI_") and "=" in line:
            key, value = line.split("=", 1)
            values[key] = value.strip().strip('"')
    # From a container (Jenkins), Kiwi is reached as host.docker.internal rather than localhost.
    if os.environ.get("KIWI_URL_OVERRIDE"):
        values["KIWI_URL"] = os.environ["KIWI_URL_OVERRIDE"]
    missing = [key for key in ("KIWI_URL", "KIWI_USERNAME", "KIWI_PASSWORD") if not values.get(key)]
    if missing:
        raise SystemExit(f"Renseigner {', '.join(missing)} dans {ENV_FILE}")
    return values


def connect(env: dict[str, str]):
    # The local Kiwi uses a self-signed certificate. Skip verification for localhost only.
    if urlparse(env["KIWI_URL"]).hostname in ("localhost", "127.0.0.1", "host.docker.internal"):
        ssl._create_default_https_context = ssl._create_unverified_context  # noqa: SLF001
    from tcms_api import TCMS

    return TCMS(env["KIWI_URL"], env["KIWI_USERNAME"], env["KIWI_PASSWORD"]).exec


def first_or_create(finder, creator, query: dict, values: dict) -> dict:
    found = finder(query)
    return found[0] if found else creator(values)


def case_text(case: Case) -> str:
    lines = [
        "### Description", case.description.strip(), "",
        f"**Priorité :** {case.priority_label}  ",
        f"**Manuel / automatisé :** {case.mode} — {case.effective_justification}  ",
        f"**Affectation :** {case.assignee}  ",
        f"**Exigences :** {', '.join(case.exigences)}  ",
        f"**Niveau :** {case.plan.name.split(': ', 1)[-1]} · **Type :** {case.type} · "
        f"**Technique :** {case.technique}  ",
        f"**Outil :** {case.outil}",
    ]
    if case.existant:
        lines.append(f"\n**Test existant relié :** `{case.existant}` (suite JUnit, src/test/java)")
    lines += ["", "### Condition de test", case.condition.strip()]
    lines += ["", "### Données de test", case.donnees.strip()]
    lines += ["", "### Préconditions", case.effective_preconditions, "", "### Étapes"]
    lines += [f"{index}. {step}" for index, step in enumerate(case.etapes, start=1)]
    lines += ["", "### Résultat attendu", case.attendu.strip()]
    lines += ["", "### Résultat observé", OBSERVED_PLACEHOLDER]
    lines += ["", "### Postconditions", case.postconditions.strip()]
    return "\n".join(lines).replace("'", "’")  # see Case.summary


def sync(campaign: Campaign, status_name: str, dry_run: bool) -> None:
    env = read_env()
    rpc = connect(env)
    me = rpc.User.filter({"username": env["KIWI_USERNAME"]})[0]

    if dry_run:
        print(f"[essai] connexion OK en tant que {me['username']} ; {len(campaign.cases)} cas prêts.")
        return

    classification = first_or_create(
        rpc.Classification.filter, rpc.Classification.create,
        {"name": campaign.classification}, {"name": campaign.classification})
    product = first_or_create(
        rpc.Product.filter, rpc.Product.create,
        {"name": campaign.product},
        {"name": campaign.product, "classification": classification["id"],
         "description": "Plateforme de thérapie en ligne assistée par IA"})
    version = first_or_create(
        rpc.Version.filter, rpc.Version.create,
        {"product": product["id"], "value": campaign.version},
        {"product": product["id"], "value": campaign.version})
    first_or_create(
        rpc.Build.filter, rpc.Build.create,
        {"version": version["id"], "name": campaign.build},
        {"version": version["id"], "name": campaign.build, "is_active": True})

    categories = {
        name: first_or_create(rpc.Category.filter, rpc.Category.create,
                              {"product": product["id"], "name": name},
                              {"product": product["id"], "name": name})["id"]
        for name in ("Fonctionnel", "Non fonctionnel", "Structurel")
    }
    for name in DOMAINS.values():
        first_or_create(
            rpc.Component.filter, rpc.Component.create,
            {"product": product["id"], "name": name},
            {"product": product["id"], "name": name, "initial_owner": me["id"],
             "initial_qa_contact": me["id"], "description": name})

    priorities = {p["value"]: p["id"] for p in rpc.Priority.filter({})}
    status_id = next(s["id"] for s in rpc.TestCaseStatus.filter({}) if s["name"] == status_name)
    plan_types = {t["name"]: t["id"] for t in rpc.PlanType.filter({})}

    def ensure_plan(name: str, plan_type: str, text: str, parent: int | None = None) -> int:
        values = {"product": product["id"], "product_version": version["id"],
                  "type": plan_types[plan_type], "name": name, "text": text, "is_active": True}
        if parent:
            values["parent"] = parent
        found = rpc.TestPlan.filter({"product": product["id"], "name": name})
        if found:
            rpc.TestPlan.update(found[0]["id"], values)
            return found[0]["id"]
        return rpc.TestPlan.create(values)["id"]

    testers: dict[str, int] = {}

    def tester_id(username: str) -> int:
        """The Kiwi user a case is assigned to (Default tester)."""
        if username not in testers:
            found = rpc.User.filter({"username": username})
            if not found:
                raise SystemExit(f"Affectation « {username} » : aucun utilisateur Kiwi de ce nom")
            testers[username] = found[0]["id"]
        return testers[username]

    master_id = ensure_plan(campaign.master_name, campaign.master_type, campaign.master_text)
    created = updated = 0
    for plan in campaign.plans:
        plan_id = ensure_plan(plan.name, plan.type, plan.text, master_id)
        in_plan = {c["id"] for c in rpc.TestCase.filter({"plan": plan_id})}
        for case in plan.cases:
            values = {
                "summary": case.summary,
                "text": case_text(case),
                "category": categories[case.type],
                "priority": priorities[case.priorite],
                "case_status": status_id,
                "is_automated": case.automated,
                "requirement": ", ".join(case.exigences)[:255],
                "script": (case.existant or "")[:255],
                "arguments": case.outil[:255],
                "notes": case.effective_justification.replace("'", "’"),
                "default_tester": tester_id(case.assignee),
            }
            found = rpc.TestCase.filter(
                {"summary__startswith": f"{case.id} —", "category__product": product["id"]})
            if found:
                case_id = found[0]["id"]
                # A case confirmed by its execution (push_results.py) is never sent back to review.
                if found[0]["case_status__name"] == "CONFIRMED":
                    values.pop("case_status")
                rpc.TestCase.update(case_id, values)
                updated += 1
            else:
                case_id = rpc.TestCase.create(values)["id"]
                created += 1
            if case_id not in in_plan:
                rpc.TestPlan.add_case(plan_id, case_id)
            current_tags = {t["name"] for t in rpc.Tag.filter({"case": case_id})}
            for tag in case.all_tags:
                if tag not in current_tags:
                    rpc.TestCase.add_tag(case_id, tag)
            current_components = {c["name"] for c in rpc.Component.filter({"cases": case_id})}
            if case.domain not in current_components:
                rpc.TestCase.add_component(case_id, case.domain)
        print(f"  {plan.name} : {len(plan.cases)} cas")

    base = env["KIWI_URL"].split("/xml-rpc")[0]
    print(f"Kiwi à jour : {created} cas créés, {updated} mis à jour, statut {status_name}.")
    print(f"Plan maître : {base}/plan/{master_id}/")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--status", default="PROPOSED", choices=["PROPOSED", "CONFIRMED", "NEED_UPDATE"])
    parser.add_argument("--dry-run", action="store_true", help="valider et se connecter sans rien écrire")
    args = parser.parse_args()
    sync(load(), args.status, args.dry_run)


if __name__ == "__main__":
    main()
