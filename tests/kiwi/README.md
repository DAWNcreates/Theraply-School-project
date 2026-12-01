# Campagne de test → Kiwi TCMS

Les cas de test vivent dans **`cases/*.yaml`** (un fichier par niveau) et la structure des plans
dans **`plans.yaml`**. C'est la seule source : les documents et Kiwi en sont dérivés.

```
plans.yaml            produit, version, build, plan maître, un plan par niveau
cases/01-unitaire.yaml … 04-acceptation.yaml
campaign.py           chargement + règles (nomenclature, champs, exigences couvertes)
generate_docs.py      régénère tests/docs/test-plan.md (§8–9) et traceability-matrix.md
sync_kiwi.py          crée / met à jour tout dans Kiwi (idempotent)
```

## Installation (une fois)

```bash
python -m venv tests/kiwi/.venv
tests/kiwi/.venv/Scripts/python -m pip install tcms-api pyyaml
```

Identifiants Kiwi dans le `.env` à la racine (jamais commité) :

```
KIWI_URL=https://localhost:8444/xml-rpc/
KIWI_USERNAME=admin
KIWI_PASSWORD=...
```

## Utilisation

```bash
cd tests/kiwi
.venv/Scripts/python generate_docs.py              # valide + régénère les documents
.venv/Scripts/python sync_kiwi.py --dry-run        # valide + teste la connexion, n'écrit rien
.venv/Scripts/python sync_kiwi.py                  # pousse tout (statut PROPOSED)
.venv/Scripts/python sync_kiwi.py --status CONFIRMED   # après validation du plan
```

Sous Windows, préfixer par `PYTHONIOENCODING=utf-8` si la console affiche mal les accents.
Relancer est sans risque : un cas est retrouvé par son identifiant `TC-…` et mis à jour.

## Format d'un cas

```yaml
- id: TC-API-PAT-016            # TC-<NIVEAU>-<DOMAINE>-<n°> (stratégie §4)
  titre: Réservation nominale et refus métier
  description: "Ce que le cas vérifie et pourquoi."
  exigences: [REQ-PAT-14]       # doivent exister dans tests/docs/requirements.md
  type: Fonctionnel             # Fonctionnel | Non fonctionnel | Structurel
  technique: Table de décision
  condition: "La condition de test précise qui est exercée."
  priorite: P1                  # P1 = Haute | P2 = Moyenne | P3 = Basse
  mode: Automatisé              # Automatisé | Manuel (un cas manuel exige « justification »)
  outil: REST Assured
  existant: SchedulingFlowTest  # optionnel : test JUnit existant qui le couvre
  affectation: admin            # optionnel : sinon « affectation » de plans.yaml
  tags: [smoke]                 # optionnel : smoke | nightly | confirmation
  preconditions: …              # optionnel : sinon celles du plan
  donnees: "Valeurs concrètes utilisées (fictives)."
  etapes:
    - …
  attendu: …
  postconditions: "État laissé après le cas (ou à restaurer)."
```

Champs obligatoires : tous sauf `existant`, `affectation`, `tags`, `preconditions`,
`justification`. Le **résultat observé** n'est pas dans le cas : il est saisi à chaque exécution,
sur l'exécution du cas dans un TestRun Kiwi (statut + commentaire + pièces jointes).

Dans Kiwi : résumé = `ID — titre` ; texte = description, priorité, mode, affectation, condition,
données, préconditions, étapes, résultat attendu, résultat observé (à renseigner), postconditions ;
priorité P1/P2/P3 ; *Default tester* = affectation ; catégorie = type ; composant = domaine de la
première exigence ; *Requirement* = exigences ; *Script* = test JUnit existant ; *Arguments* =
outil ; *Notes* = justification du mode. Étiquettes : niveau, type, `automatise`/`manuel`,
`regression` (tout cas automatisé hors `nightly`) et les étiquettes du cas. Les valeurs YAML
contenant « : » doivent être entre guillemets.
