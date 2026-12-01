"""Regenerates the case sections of tests/docs/test-plan.md and traceability-matrix.md.

Only the text between the BEGIN/END markers is replaced; everything else in those files is
written by hand and kept as is. Run after any change to the YAML:

    tests/kiwi/.venv/Scripts/python tests/kiwi/generate_docs.py
"""

from __future__ import annotations

import re
from collections import Counter

from campaign import OBSERVED_PLACEHOLDER, TESTS_DIR, Campaign, load

PLAN_FILE = TESTS_DIR / "docs" / "test-plan.md"
MATRIX_FILE = TESTS_DIR / "docs" / "traceability-matrix.md"


def cell(text: str) -> str:
    return " ".join(str(text).split()).replace("|", "\\|")


def replace_block(path, marker: str, body: str) -> None:
    content = path.read_text(encoding="utf-8")
    pattern = re.compile(rf"(<!-- BEGIN:{marker} -->).*?(<!-- END:{marker} -->)", re.S)
    if not pattern.search(content):
        raise SystemExit(f"Marqueurs {marker} introuvables dans {path}")
    replaced = pattern.sub(lambda m: f"{m.group(1)}\n{body}\n{m.group(2)}", content)
    path.write_text(replaced, encoding="utf-8", newline="\n")


def plan_cases(campaign: Campaign) -> str:
    out = []
    for number, plan in enumerate(campaign.plans, start=1):
        auto = sum(case.automated for case in plan.cases)
        out.append(f"### 9.{number} {plan.name.split(': ', 1)[-1]} — {len(plan.cases)} cas "
                   f"({auto} automatisés, {len(plan.cases) - auto} manuels)\n")
        out.append("| ID | Titre | Exigences | Type | Priorité | Mode | Affectation | Outil |")
        out.append("|---|---|---|---|---|---|---|---|")
        for case in plan.cases:
            out.append(
                f"| {case.id} | {cell(case.titre)} | {', '.join(case.exigences)} | {case.type} | "
                f"{case.priority_label} | {case.mode} | {case.assignee} | {cell(case.outil)} |"
            )
        out.append("")
        for case in plan.cases:
            out.append(f"#### {case.id} — {case.titre}\n")
            out.append(f"- **Description** : {cell(case.description)}")
            out.append(f"- **Priorité** : {case.priority_label}")
            out.append(f"- **Condition de test** : {cell(case.condition)}")
            out.append(f"- **Données de test** : {cell(case.donnees)}")
            out.append(f"- **Manuel / automatisé** : {case.mode} — {case.effective_justification}")
            out.append(f"- **Affectation** : {case.assignee}")
            out.append(f"- **Exigences** : {', '.join(case.exigences)}")
            out.append(f"- **Type / technique** : {case.type} · {case.technique}")
            out.append(f"- **Outil** : {case.outil}")
            if case.existant:
                out.append(f"- **Test existant relié** : `{case.existant}`")
            out.append(f"- **Préconditions** : {cell(case.effective_preconditions)}")
            out.append("- **Étapes** :")
            for index, step in enumerate(case.etapes, start=1):
                out.append(f"  {index}. {cell(step)}")
            out.append(f"- **Résultat attendu** : {cell(case.attendu)}")
            out.append(f"- **Résultat observé** : {OBSERVED_PLACEHOLDER}")
            out.append(f"- **Postconditions** : {cell(case.postconditions)}\n")
    return "\n".join(out).rstrip()


def summary(campaign: Campaign) -> str:
    cases = campaign.cases
    by_type = Counter(case.type for case in cases)
    by_mode = Counter(case.mode for case in cases)
    lines = [
        "| Niveau | Cas | Automatisés | Manuels | Fonctionnels | Non fonctionnels | Structurels |",
        "|---|---|---|---|---|---|---|",
    ]
    for plan in campaign.plans:
        types = Counter(case.type for case in plan.cases)
        auto = sum(case.automated for case in plan.cases)
        lines.append(
            f"| {plan.name.split(': ', 1)[-1]} | {len(plan.cases)} | {auto} | {len(plan.cases) - auto} | "
            f"{types['Fonctionnel']} | {types['Non fonctionnel']} | {types['Structurel']} |"
        )
    lines.append(
        f"| **Total** | **{len(cases)}** | **{by_mode['Automatisé']}** | **{by_mode['Manuel']}** | "
        f"**{by_type['Fonctionnel']}** | **{by_type['Non fonctionnel']}** | **{by_type['Structurel']}** |"
    )
    return "\n".join(lines)


def matrix(campaign: Campaign) -> str:
    covered_auto = 0
    lines = [
        "| Exigence | Cas de test | Niveaux | Outils | Couverture |",
        "|---|---|---|---|---|",
    ]
    for requirement in campaign.requirements:
        cases = campaign.cases_for(requirement)
        levels = sorted({case.plan.name.split(": ", 1)[-1] for case in cases})
        tools = sorted({case.outil for case in cases})
        modes = {case.mode for case in cases}
        if "Automatisé" in modes:
            covered_auto += 1
        coverage = " + ".join(sorted(modes))
        lines.append(
            f"| {requirement} | {', '.join(case.id for case in cases)} | {', '.join(levels)} | "
            f"{cell(', '.join(tools))} | {coverage} |"
        )
    total = len(campaign.requirements)
    head = (
        f"**{total} exigences, {total} couvertes par au moins un cas (100 %)** ; "
        f"{covered_auto} ont au moins un cas automatisé, {total - covered_auto} ne sont couvertes "
        f"que manuellement. {len(campaign.cases)} cas au total.\n"
    )
    return head + "\n" + "\n".join(lines)


ANOMALIES_FILE = TESTS_DIR / "docs" / "reports" / "anomalies.md"


def anomalies_report(campaign: Campaign) -> str:
    import yaml

    from campaign import KIWI_DIR

    items = yaml.safe_load((KIWI_DIR / "anomalies.yaml").read_text(encoding="utf-8"))
    known_cases = {case.id for case in campaign.cases}
    out = [
        "# Registre des anomalies",
        "",
        "> Généré par `tests/kiwi/generate_docs.py` depuis `tests/kiwi/anomalies.yaml`. Les anomalies",
        "> ouvertes sont aussi créées dans Kiwi TCMS et liées aux exécutions en échec",
        "> (`tests/kiwi/push_results.py`).",
        "",
        "| ID | Titre | Gravité | Exigences | Cas | Statut |",
        "|---|---|---|---|---|---|",
    ]
    for item in items:
        unknown = [c for c in item["cas"] if c not in known_cases]
        if unknown:
            raise SystemExit(f"{item['id']}: cas inconnus {unknown}")
        out.append(
            f"| {item['id']} | {cell(item['titre'])} | {item['gravite']} | {', '.join(item['exigences'])} | "
            f"{', '.join(item['cas'])} | {item['statut']} |")
    by_gravity: dict[str, int] = {}
    for item in items:
        by_gravity[item["gravite"]] = by_gravity.get(item["gravite"], 0) + 1
    opened = sum(1 for item in items if item["statut"].startswith("Ouverte"))
    out += ["", f"**{len(items)} anomalies** — {opened} ouvertes, {len(items) - opened} corrigées et confirmées ; "
            + ", ".join(f"{v} {k.lower()}{'s' if v > 1 else ''}" for k, v in by_gravity.items()) + ".", ""]
    for item in items:
        out += [f"## {item['id']} — {item['titre']}", "",
                "| Champ | Valeur |", "|---|---|",
                f"| Gravité | {item['gravite']} |", f"| Exigences | {', '.join(item['exigences'])} |",
                f"| Cas | {', '.join(item['cas'])} |", f"| Trouvée par | {cell(item['trouvee_par'])} |",
                f"| Statut | {item['statut']} |", "",
                cell(item["description"]), "", "**Reproduction**", ""]
        out += [f"{i}. {cell(step)}" for i, step in enumerate(item["reproduction"], start=1)]
        out += ["", f"**Attendu :** {cell(item['attendu'])}", "", f"**Obtenu :** {cell(item['obtenu'])}", "",
                f"**Analyse :** {cell(item['analyse'])}", "", f"**Correction :** {cell(item['correction'])}"]
        if item.get("confirmation"):
            out += ["", f"**Confirmation :** {cell(item['confirmation'])}"]
        out.append("")
    return "\n".join(out)


def main() -> None:
    campaign = load()
    replace_block(PLAN_FILE, "RESUME", summary(campaign))
    replace_block(PLAN_FILE, "CAS", plan_cases(campaign))
    replace_block(MATRIX_FILE, "MATRICE", matrix(campaign))
    ANOMALIES_FILE.write_text(anomalies_report(campaign), encoding="utf-8", newline="\n")
    print(f"{len(campaign.cases)} cas, {len(campaign.requirements)} exigences : documents régénérés.")


if __name__ == "__main__":
    main()
