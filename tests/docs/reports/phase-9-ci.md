# Phase 9 — Intégration continue (Jenkins)

> Jenkins 2.580.1 LTS (profil `ci` de `tests/infra/docker-compose.test.yml`, http://localhost:8090),
> job `theraply` créé par `tests/infra/jenkins/setup-job.sh`, pipeline déclaratif `Jenkinsfile`.

## Pipeline

| Étape | smoke | regression | nightly |
|---|---|---|---|
| Checkout, build (`clean package`) | ✓ | ✓ | ✓ |
| Tests unitaires de fumée (6 classes, 52 tests) | ✓ | | |
| Unitaire + intégration + couverture (`-Pci verify`, 867 tests, Testcontainers) | | ✓ | ✓ |
| SonarQube + quality gate (paramètre `SONAR`) | option | option | option |

Une quatrième suite, **`quality`**, enchaîne build, tests unitaires de fumée et analyse SonarQube avec attente de la Quality Gate, sans déployer : sur ce poste, SonarQube, Jenkins et la stack déployée ne tiennent pas ensemble en mémoire. Son analyse va dans un projet SonarQube à part (`theraply-backend-ci`) pour ne pas écraser l'analyse de référence, couverture complète comprise.
| Déploiement de la stack de test (Docker Compose) | ✓ | ✓ | ✓ |
| API et IA réelle sur la stack déployée (REST Assured) | `@smoke` | ✓ | ✓ |
| Playwright (conteneur `mcr.microsoft.com/playwright:v1.63.0-noble`) | `@smoke` | ✓ | ✓ |
| GraphWalker (conteneur JDK 21) | | ✓ | ✓ |
| JMeter, OWASP ZAP (instance locale) | | | ✓ |
| Post : rapport Allure (allure-maven, publié en HTML), JUnit, artefacts, **envoi à Kiwi** | ✓ | ✓ | ✓ |

Un test en échec rend le build **UNSTABLE** (étape `junit`) sans arrêter les étapes suivantes :
un échec connu ne doit pas masquer le reste de la campagne. Les secrets (`.env`, jeton Sonar)
sont des credentials Jenkins, jamais dans l'image ni dans le job.

## Exécutions

| Build | Suite | Durée | Résultat | Kiwi | Ce qu'il a montré |
|---|---|---|---|---|---|
| #1, #2 | — | — | FAILURE | runs 5–8 (renommés « Annulé ») | `timestamps()` sans plugin ; `mvnw` non exécutable dans git |
| #3 | regression | 2 h 57 | FAILURE | runs 11–14 (unitaire et intégration seulement) | 867 tests, 1 erreur : **ANO-05 reproduite** (`SmartJournalTest`, interblocage) ; `DemoSeedingTest` 2 h 45 dans le conteneur Jenkins contre 29 s sur le poste |
| #4 | smoke | 8 min 51 | FAILURE | runs 15–17 (renommés « Invalide ») | Un échec arrêtait le pipeline ; filtre smoke ignoré ; rapports du build #3 repoussés faute de `clean` |
| #5 | smoke | 6 min 43 | UNSTABLE | runs 18–21 | Pipeline complet ; Playwright refusé par CORS (origine `host.docker.internal:14200`) |
| **#6** | **smoke** | **2 min 57** | **UNSTABLE** | **runs 22–25** | **Référence** : 52 + 7 tests passés ; 2 parcours Playwright en échec sur **ANO-10**, comme en local |
| **#7** | **quality** | **5 min 27** | **SUCCESS** | runs 42–43 | Build, 52 tests unitaires, **analyse SonarQube et Quality Gate passée** dans le pipeline |

Durées par étape du build #6 : build 13 s · tests unitaires 39 s · déploiement 45 s · API
déployée 15 s · Playwright 48 s · post (Allure + Kiwi) 14 s.

## Limite : la suite `regression` en CI

Sur ce poste (VM Docker de 6,7 Go partagée avec d'autres projets), la suite complète ne tient pas
dans Jenkins : le build #3 a duré 2 h 57, dont 2 h 45 dans le seul `DemoSeedingTest` (qui passe), à
quelques minutes de la limite de 3 h du pipeline — et une erreur ailleurs (ANO-05) l'a fait échouer. Hypothèse (non démontrée) : chaque requête JDBC vers
la base Testcontainers passe par `host.docker.internal`, donc par la passerelle de Docker Desktop
vers Windows, et l'amorçage en fait des milliers. Un essai de `DemoSeedingTest` sans cette redirection a échoué en 52 s (7 erreurs, cause non
analysée) : la piste reste à vérifier.

Par décision du propriétaire, la CI de cette campagne s'appuie donc sur la suite **smoke**,
exécutée de bout en bout ; la suite complète est exécutée hors Jenkins (`./mvnw -Pci verify`,
8 min 18 s, 867 tests, 0 échec) et ses résultats sont dans Kiwi (build `2026-10-18`).
Recommandation : un agent Jenkins Linux natif (ou un runner hébergé) au lieu de Docker Desktop.

## SonarQube : incidents de la nuit du 18 au 19 octobre

- **Le démon Docker s'est figé** pendant l'analyse du front : SonarQube (2 Go), le scanner, Jenkins, l'API de test et les autres projets dépassaient les 6,7 Go de la VM. Correctif : mémoire bornée — SonarQube (tas de ~1,3 Go), conteneur du scanner (2 Go), Jenkins (2 Go) — et analyse du front lancée stack de test arrêtée. Un dépassement fait désormais échouer un seul conteneur, pas toute la VM.
- **La Quality Gate du back-end a échoué** à la deuxième analyse : 11 problèmes sur le « nouveau code », tous dans les tests de campagne écrits après la première analyse (assertions à chaîner, `Thread.sleep`), aucun dans l'application. Corrigés ; les deux projets repassent la Quality Gate.

## Corrections apportées à l'outillage

Toutes hors code applicatif : `timestamps()` retiré, bit exécutable de `mvnw` et des scripts,
rapport Allure par allure-maven (aucun outil Jenkins à configurer), nettoyage de l'espace de
travail à chaque build, échecs de test → UNSTABLE, filtre `@smoke` via `campaign.groups`, envoi à
Kiwi limité aux cas exécutés pour la suite smoke et sauté si aucun test n'a tourné, origine CORS
du conteneur Playwright, test d'injection de panne exclu du profil `campaign`.
