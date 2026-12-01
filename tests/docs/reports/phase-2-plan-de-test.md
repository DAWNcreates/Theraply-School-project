# Phase 2 — Plan de test et import dans Kiwi TCMS

> Date : 2026-10-18 · Aucun test exécuté dans cette phase.

## Livrables

| Livrable | Contenu |
|---|---|
| `tests/docs/test-plan.md` | Objectifs, périmètre, approche, critères d'entrée/sortie, environnement, risques ; 154 cas détaillés (ID, exigences, type, technique, priorité, mode + justification, outil, préconditions, étapes, résultat attendu) |
| `tests/docs/traceability-matrix.md` | 96 exigences ↔ cas ↔ niveaux ↔ outils |
| `tests/kiwi/` | Source YAML des cas, validation, générateur de documents, import Kiwi (`tcms-api`) |
| Kiwi TCMS | Produit « Theraply », version 1.0, build 2026-10-18 ; plan maître + 4 plans enfants ; 154 cas au statut PROPOSED |

## Chiffres

| Niveau | Cas | Automatisés | Manuels |
|---|---|---|---|
| Unitaire | 27 | 27 | 0 |
| Intégration / API | 86 | 86 | 0 |
| Système | 21 | 21 | 0 |
| Acceptation | 20 | 8 | 12 |
| **Total** | **154** | **142** | **12** |

- Types : 112 fonctionnels, 37 non fonctionnels, 5 structurels.
- **Couverture des exigences : 96 / 96 (100 %)** ; 94 ont au moins un cas automatisé ; 2 ne sont
  couvertes que manuellement (REQ-IA-OPS-03 ton et absence de diagnostic, REQ-NF-15 utilisabilité
  et accessibilité), conformément à la règle « jugement humain ⇒ manuel ».
- 102 cas sont reliés à un test JUnit existant (champ *Script* dans Kiwi) ; les 52 autres seront
  écrits dans les phases 3 à 8.
- 2 cas de confirmation des anomalies corrigées : TC-API-PAT-033 (ANO-01) et TC-API-IA-019 (ANO-02).
- Les cas IA appellent les vraies API ; les pannes sont provoquées réellement (clé invalide,
  service arrêté) — TC-API-IA-003, TC-API-IA-018, TC-ACC-NF-008.

## Contenu de chaque cas

Chaque cas (dans Kiwi et dans `test-plan.md`) comporte : description, priorité (Haute / Moyenne /
Basse = P1 / P2 / P3), condition de test, données de test, manuel ou automatisé avec justification,
affectation (*Default tester* Kiwi, `admin` par défaut), préconditions, étapes, résultat attendu,
résultat observé et postconditions — plus exigences, type, technique et outil. Le résultat observé
est saisi à l'exécution, sur l'exécution du cas dans un TestRun Kiwi ; la fiche du cas indique où
le renseigner.

## Problèmes rencontrés

- Kiwi échappe les apostrophes droites en entités HTML (`d&#x27;un`) dans les titres et textes :
  l'import utilise l'apostrophe typographique (’).
- Les valeurs YAML contenant « : » (ponctuation française) doivent être entre guillemets ; le
  chargeur refuse le fichier sinon.

## Points ouverts

- La clé Ollama Cloud est toujours refusée (401) : à remplacer avant toute exécution IA.
- Après ta validation, passer les cas en CONFIRMED : `sync_kiwi.py --status CONFIRMED`.
- Prochaine étape (Phase 1 du kickoff, dans l'ordre prévu) : infrastructure de test
  (`infra/docker-compose.test.yml`, SonarQube, Jenkins, dépendances REST Assured, Allure,
  GraphWalker, Playwright).
