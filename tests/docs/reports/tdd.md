# Démonstration TDD — l'horloge de démonstration

> Fonctionnalité : `POST /api/v1/demo/clock` (BRIEF §7), absente du code. Elle sert aussi la
> campagne : les cas temporels (fenêtre d'accès à une séance, issue d'un rendez-vous après son
> début) et le model-based testing en ont besoin. Exigence ajoutée : REQ-NF-16.

## Historique (branche `test/campaign`)

| Étape | Commit | Contenu | État des tests |
|---|---|---|---|
| ROUGE 1 | `be4f005` | `DemoClockTest` : temps réel par défaut, avances cumulées, refus de reculer ou de sauter plus d'un an, réinitialisation, copies par fuseau | ne compile pas (`DemoClock` n'existe pas) |
| VERT 1 | `0fddd65` | `DemoClock` minimal : horloge de base + décalage partagé | 5/5 verts |
| ROUGE 2 | `6a0af10` | `DemoClockApiTest` : GET/POST/DELETE `/api/v1/demo/clock`, le `Clock` de l'application est l'horloge de démo, 400 sur avance invalide | 404 partout |
| VERT 2 | `33df38c` | `DemoClockConfig` (bean `@Primary` quand la démo est active) et trois endpoints dans `DemoController` | 4/4 + 5/5 verts, DemoSeedingTest toujours vert |
| REFACTOR | `b313a31` | une seule règle `DemoClock.isValidAdvance` (au lieu de deux copies) ; `DemoClock` devient `NonProductionComponent` (la production refuse de démarrer avec) | 32/32 verts, gardes d'architecture comprises |

## Ce que le TDD a apporté

- Le test unitaire a fixé le comportement avant toute décision technique : temps qui n'avance que
  vers l'avant (sinon des événements d'audit seraient antérieurs à leurs prédécesseurs), borne d'un
  an, copies par fuseau qui partagent l'avance (sinon `withZone` aurait silencieusement perdu le
  décalage pour les services qui s'en servent).
- Le second cycle a révélé un point qu'une écriture directe aurait manqué : sans `@Primary`, le
  `Clock` système resterait injecté dans les services et l'avance n'aurait aucun effet — c'est le
  premier test de `DemoClockApiTest` qui l'exige.
- Le refactoring s'est fait sous protection de 32 tests, dont les gardes d'architecture
  (`ModularityTests`, `ClockDisciplineTest`, `ProductionSafetyGuard*`).

Usage dans la campagne : TC-E2E-PAT-002, TC-E2E-THE-002 et TC-MBT-001/002 avancent l'horloge pour
atteindre la fenêtre d'accès ou passer l'heure de début, puis la remettent à zéro.
