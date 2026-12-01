# Campagne de test Theraply — démarrage

Stratégie : `docs/strategie-de-test/TEST_STRATEGY.md` · Plan : `tests/docs/test-plan.md` ·
Exigences : `tests/docs/requirements.md` · Cas dans Kiwi : `tests/kiwi/`.

```
tests/
├── docs/          requirements.md, test-plan.md, traceability-matrix.md, reports/
├── infra/         docker-compose.test.yml (profils app, tcms, quality, ci) + image Jenkins
├── kiwi/          source YAML des 157 cas + import dans Kiwi TCMS (tcms-api)
├── e2e/           Playwright (pages/, specs/)
├── mbt/           GraphWalker (projet Maven séparé)
├── performance/   plans JMeter (phase 7)
└── security/      configuration ZAP (phase 7)
src/test/java/     tests JUnit (existants + nouveaux, REST Assured, Allure)
```

## Pré-requis

Docker Desktop, JDK 25 (Temurin), Node.js 22+, Python 3.11 (pour `tests/kiwi`). Les clés et mots
de passe sont dans `.env` à la racine (jamais commité ; modèle : `.env.example`).

La VM Docker dispose d'environ 6,7 Go : **lancer un profil à la fois** et arrêter les autres
projets (SmartTender) pendant les campagnes lourdes.

## Lancer chaque profil (depuis la racine du dépôt)

Abréviation utilisée ci-dessous :

```bash
TC="docker compose -f tests/infra/docker-compose.test.yml --env-file .env"
```

| Profil | Commande | Accès |
|---|---|---|
| `app` — Theraply de test, base propre | `$TC --profile app up -d --build` | API http://localhost:18080, front http://localhost:14200, base `127.0.0.1:15433` |
| `quality` — SonarQube | `$TC --profile quality up -d` | http://localhost:9002 (admin / `SONAR_ADMIN_PASSWORD`) ; jeton d'analyse `SONAR_TOKEN` |
| `ci` — Jenkins | `$TC --profile ci up -d --build` | http://localhost:8090 (admin / `JENKINS_ADMIN_PASSWORD`) |
| `tcms` — Kiwi TCMS vierge | `$TC --profile tcms up -d` | https://localhost:8445 (sur ce poste, utiliser l'instance existante https://localhost:8444) |

Arrêter : même commande avec `stop` (garde les données) ou `down` (`down -v` efface les volumes).
La stack de démo (`docker compose up -d` à la racine, ports 8080/4200) reste disponible à côté.

ZAP et JMeter ne tournent pas en continu : ils sont lancés ponctuellement en conteneur
(`docker run`) en phase 7, uniquement contre l'instance locale.

## Lancer les tests

| Quoi | Commande |
|---|---|
| Suite JUnit (unitaire + intégration, Testcontainers) | `./mvnw -B -ntp test` |
| Tests de campagne contre la stack (tag `deployed`, REST Assured) | `./mvnw -B -ntp -Pcampaign test -Dtheraply.baseUrl=http://localhost:18080` |
| Rapport Allure (JUnit) | `./mvnw allure:report` → `target/site/allure-maven-plugin/index.html` |
| E2E Playwright | `cd tests/e2e && npm test` (`THERAPLY_WEB_URL=http://localhost:14200` pour la stack de test) |
| MBT GraphWalker | `tests/mbt/run.sh` (Java 21 en conteneur : GraphWalker 4.3.3 ne fonctionne pas au-delà de Java 21) |
| Documents + Kiwi | `cd tests/kiwi && .venv/Scripts/python generate_docs.py && .venv/Scripts/python sync_kiwi.py` |

Installation unique : `cd tests/e2e && npm install && npx playwright install chromium` ;
`python -m venv tests/kiwi/.venv && tests/kiwi/.venv/Scripts/python -m pip install tcms-api pyyaml`.

## Modifications du code applicatif et ajouts de testabilité

Le code applicatif n'a jamais été modifié pour faire passer un test : un test en échec reste en
échec et l'anomalie est consignée (Kiwi + `tests/docs/reports/anomalies.md`). Les seules
modifications de `src/main` sont, dans l'ordre :

1. **Avant la campagne, à la demande du propriétaire** : adaptateur LLM Ollama
   (`OllamaLlmAdapter`, `OllamaProperties`) et configuration des fournisseurs réels (IA non mockée).
2. **Corrections d'anomalies trouvées par la campagne**, confirmées ensuite par un test de
   confirmation : ANO-01 (jeton d'un compte effacé refusé, `SecurityConfig`), ANO-02 (langue de
   l'IA par défaut = langue du compte, `RagService`), ANO-03 (dépendance
   `spring-boot-starter-restclient` manquante, l'API ne démarrait pas avec l'IA réelle).
3. **Fonctionnalité de testabilité développée en TDD** (phase 3, `tests/docs/reports/tdd.md`) :
   horloge de démonstration `DemoClock` et `/api/v1/demo/clock`, active seulement avec le profil
   de démonstration (`NonProductionComponent`).

Ajouts côté test :

1. `pom.xml` : dépendances de test REST Assured 6.0.1 et Allure (allure-jupiter 2.35.5), validateur
   OpenAPI, plugin allure-maven 3.1.0, tag JUnit `deployed` exclu par défaut et profil `campaign`
   qui ne lance que lui.
2. `tests/infra/`, `tests/e2e/`, `tests/mbt/`, `tests/performance/`, `tests/security/`,
   `tests/quality/`, `tests/kiwi/`, `Jenkinsfile` : outillage de test hors application.

## Pousser des résultats vers Kiwi

```bash
cd tests/kiwi
.venv/Scripts/python sync_kiwi.py                      # cas et plans
.venv/Scripts/python push_results.py --build 2026-10-18 # un TestRun par plan, idempotent par build
.venv/Scripts/python push_results.py --build exp --results-root <checkout> --only-executed  # exécution partielle
.venv/Scripts/python metrics.py                         # tests/docs/reports/metrics.md
```
