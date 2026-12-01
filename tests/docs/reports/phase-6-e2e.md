# Phase 6 — Système / E2E et acceptation (Playwright)

> Date : 2026-10-18 · Front de la stack de test (http://localhost:14200), Chromium 153,
> Playwright 1.63.0.

## Construction

- **Page Object Model** (`tests/e2e/pages/pages.ts`) avec des sélecteurs accessibles (rôle, libellé,
  placeholder). Les champs de l'application enveloppent leurs entrées dans un `<label>`, les puces
  sont des boutons `aria-pressed`, les dialogues portent `role="dialog"` : **aucun `data-testid`
  n'a été nécessaire**, donc aucun ajout de testabilité dans le front.
- **Préconditions par l'API** (`tests/e2e/lib/api.ts`) : chaque spec crée ses comptes et ne pilote
  le navigateur que pour le parcours testé.
- **Temps** : l'horloge de démonstration (TDD, phase 3) avance le serveur jusqu'à la fenêtre d'accès
  à une séance, et `page.clock` aligne le navigateur sur l'heure du serveur.
- Étapes Given / When / Then (`test.step`), captures, vidéos et traces sur échec ; rapports
  JUnit XML, HTML et Allure (`tests/e2e/rapports/`).
- Exécution en série (`workers: 1`) : une seule stack et une seule horloge partagées.

## Résultats (15 scénarios)

| Résultat | Cas |
|---|---|
| Passés (11) | TC-E2E-PAT-004 (messagerie temps réel entre deux navigateurs), TC-E2E-THE-001, TC-E2E-THE-002, TC-E2E-ADM-001, TC-E2E-ADM-002, TC-E2E-ADM-003, TC-ACC-NF-001, TC-ACC-NF-002, TC-ACC-NF-003, TC-ACC-NF-006, TC-ACC-NF-008 |
| Échoués (3) | TC-E2E-PAT-001 et TC-ACC-PAT-001 (ANO-10), TC-E2E-PAT-002 (ANO-07) |
| Bloqué (1) | TC-E2E-PAT-003 : fiche soumise, mais la question à l'IA exige le modèle (clé refusée) |

## Anomalies trouvées

| ID | Gravité | Résumé |
|---|---|---|
| ANO-07 | Majeure | Le patient ne peut pas rejoindre une séance depuis l'application ; une séance qu'il n'a pas rejointe ne peut pas être terminée |
| ANO-08 | Mineure | Interface en anglais, textes de l'API en français : écrans bilingues ; pas de choix de langue à l'inscription |
| ANO-09 | Mineure | Deux connexions simultanées au même compte : 409 |
| ANO-10 | Majeure | Choisir un thérapeute échoue faute du consentement « accès thérapeute », que le parcours ne demande jamais |

## Corrections de conception de test

Expression régulière ancrée sur un libellé commençant par un espace, confirmation dans un dialogue
non ciblée, vérification trop faible du choix d'un thérapeute (titre toujours présent), session
terminable seulement si les deux participants l'ont rejointe, mode série par fichier qui masquait
les tests suivants. Une configuration de l'infrastructure de test a aussi été corrigée : l'origine
du front de test (14200) manquait à la liste CORS de la stack de test.
