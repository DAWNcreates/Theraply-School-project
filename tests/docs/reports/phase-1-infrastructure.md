# Phase 1 — Infrastructure de test

> Date : 2026-10-18 · Plan validé avant cette phase : les 154 cas Kiwi sont passés en CONFIRMED.

## Ce qui est en place

| Élément | Version (épinglée) | État vérifié |
|---|---|---|
| `tests/infra/docker-compose.test.yml` | Compose v5.5.1 | 4 profils valides (`config -q`) |
| Profil `app` — Theraply isolé | image construite depuis le dépôt | voir § Vérifications |
| Profil `quality` — SonarQube Community + PostgreSQL | `sonarqube:26.9.0.129388-community`, `postgres:16.15-alpine` | UP sur :9002 ; mot de passe `admin/admin` remplacé ; jeton d'analyse créé (`.env`) |
| Profil `ci` — Jenkins | `jenkins/jenkins:2.580.1-lts-jdk21` + JDK Temurin 25.0.4.1 + Docker CLI 29.9.1 | API OK sur :8090, anonyme refusé (403), 8 plugins requis actifs (Pipeline, Stage View, Git, JUnit, Allure 3.0.0, Docker Pipeline, HTML Publisher, JCasC), `docker` atteint le démon de l'hôte |
| Profil `tcms` — Kiwi TCMS | mêmes images que l'instance existante, épinglées par empreinte | configuration valide ; non démarré (l'instance https://localhost:8444 garde la campagne) |
| Dépendances Maven de test | REST Assured 6.0.1, allure-jupiter 2.35.5, allure-maven 3.1.0 | `-Pci` vert sur un échantillon ; résultats Allure produits dans `target/allure-results` |
| Playwright (`tests/e2e`) | @playwright/test 1.63.0, allure-playwright 3.13.0, Chromium 153 | Chromium ouvre le front de démo (« Sign in · Theraply ») |
| GraphWalker (`tests/mbt`) | graphwalker-java 4.3.3, REST Assured 6.0.1, JUnit 6.0.3 | dépendances résolues, compilation OK |
| Kiwi TCMS | 16.5 | 154 cas CONFIRMED |

Démarrage de chaque profil et lancement des tests : `tests/README.md`.

## Ajouts de testabilité (règle 3)

Aucun code applicatif modifié. Seul `pom.xml` change, en portée `test` : REST Assured, Allure,
plugin allure-maven, propriétés `allure.results.directory` et `theraply.baseUrl`, tag JUnit
`deployed` exclu par défaut et profil Maven `campaign`. Le reste est de l'outillage dans `tests/`.

## Problèmes rencontrés

- `allure-junit5` a été renommé `allure-jupiter` (avertissement Maven) : nouvel artefact utilisé.
- SonarQube refuse un mot de passe sans caractère spécial : mot de passe régénéré.
- Spring Boot 4.1 ne gère plus la version de REST Assured : épinglée à 6.0.1 (6.1.0 a moins de deux
  semaines).
- GraphWalker 4.3.3 date de 2024 : isolé dans un projet Maven séparé pour ne pas partager le
  classpath de Spring Boot 4.
- Le paramètre `--plugins` de Jenkins est résolu à l'image : versions des plugins non épinglées
  (dernières compatibles avec la LTS épinglée), relevées ci-dessus.

## Points ouverts

1. **Le dépôt n'est pas un dépôt Git.** Jenkins récupère normalement le code par Git, et la
   stratégie prévoit des commits `test:` / `ci:` / `docs:` et une démonstration TDD par commits.
   Il faut `git init` (et un premier commit) avant les phases 3 (TDD) et 9 (pipeline).
2. **Clé Ollama Cloud refusée (401)** : bloque tous les cas IA réels.
3. **Mémoire** : SonarQube et Jenkins ne tiennent pas ensemble avec SmartTender démarré ; ils sont
   arrêtés après vérification (`stop`, données conservées).
