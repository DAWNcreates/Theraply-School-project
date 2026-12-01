# Prompt de démarrage pour Claude Code — Tests Theraply

> Copie `TEST_STRATEGY.md` à la racine du repo Theraply, puis colle ce prompt dans Claude Code.

---

Tu es l'ingénieur QA de **Theraply** (plateforme de thérapie en ligne assistée par IA : app patient, app thérapeute, services IA, administration). Le code est dans ce dépôt.

Ta mission : **construire un plan de test complet, structuré par niveau et par type, puis implémenter et exécuter réellement les tests** avec la chaîne d'outils définie.

**Lis d'abord `TEST_STRATEGY.md` en entier.** C'est la référence : taxonomie, outils, nomenclature, règles. En cas de doute, il prime.

## Règles de travail
- Travaille **phase par phase**. À la fin de chaque phase : résume ce qui est fait, les résultats, les problèmes rencontrés, et **arrête-toi pour que je valide** avant la phase suivante.
- Tiens une liste de tâches à jour.
- Données **fictives uniquement**. Outils **gratuits uniquement**. Appels IA **réels** (Ollama Cloud gpt-oss:120b + embeddings Ollama local bge-m3, clé dans `.env`), jamais mockés.
- **Ne modifie pas le code applicatif pour faire passer un test.** Si un test révèle un bug : garde le test en échec, documente l'anomalie (Kiwi + `docs/reports/`), continue. Les seules modifications autorisées sont pour la testabilité (profil `test`, `data-testid`, config) — liste-les toutes.
- OWASP ZAP **uniquement** contre l'instance locale.
- Chaque test automatisé porte son identifiant `TC-…` (nom/DisplayName + lien Allure TMS).
- Rédige la documentation en **français**, le code et les noms de tests en anglais.
- Commits petits et clairs, préfixés `test:` / `ci:` / `docs:`.

---

## Phase 0 — Découverte (aucun code de test)
1. Explore le dépôt : modules, stack exacte (versions Java/Spring, framework front, langage et framework des services IA, BDD, sécurité, build tool).
2. Liste les endpoints (controllers + OpenAPI si présent), les entités, les rôles, les parcours utilisateurs, les services IA et leurs interfaces.
3. Construis `docs/requirements.md` : référentiel `REQ-PAT / REQ-THE / REQ-IA / REQ-ADM / REQ-NF`, à partir de la spec et du code.
4. Vérifie ce qui existe déjà comme tests.
5. Propose le flux retenu pour le Model-Based Testing (cycle de vie d'un rendez-vous par défaut) avec un brouillon d'états/transitions.
6. Signale tout écart entre `TEST_STRATEGY.md` et la réalité du code, et ce que tu adaptes.
**→ STOP, attends ma validation.**

## Phase 1 — Infrastructure de test
- `infra/docker-compose.test.yml` avec profils `app`, `tcms`, `quality`, `ci` (voir stratégie §2).
- Kiwi TCMS opérationnel (compte admin de test, produit « Theraply », version, build).
- SonarQube opérationnel, Jenkins opérationnel (plugins nécessaires : Pipeline, Git, JUnit, Allure, Docker si utile).
- Dépendances de test ajoutées au build : JUnit 5, Mockito, AssertJ, REST Assured, Testcontainers, JaCoCo, plugins Allure, GraphWalker ; Playwright ; pytest + allure-pytest si IA en Python.
- `README` de démarrage : commandes pour lancer chaque profil.
**→ STOP.**

## Phase 2 — Plan de test (documentaire + Kiwi)
- `docs/test-plan.md` : objectifs, périmètre (inclus/exclus), approche, critères d'entrée/sortie, environnement, risques, puis **les cas de test organisés par niveau (unitaire → intégration → système → acceptation) et par type (fonctionnel / non fonctionnel / structurel)**, chacun avec : ID, exigence liée, technique (boîte noire/blanche, valeurs limites…), préconditions, étapes, résultat attendu, priorité, **Manuel/Automatisé + justification**, outil.
- `docs/traceability-matrix.md` : exigences ↔ cas ↔ outil.
- Script `kiwi/` (lib `tcms-api`) qui crée dans Kiwi TCMS les TestPlans (un par niveau), les cas, les tags et le lien aux exigences. Exécute-le.
**→ STOP.**

## Phase 3 — Tests unitaires
- JUnit 5 + Mockito sur la couche service (et pytest pour la logique IA déterministe).
- Valeurs limites, partitions, exceptions ; viser la couverture de branches sur les services critiques ; rapport JaCoCo.
- **Démonstration TDD** sur une fonctionnalité choisie : commits rouge → vert → refactor séparés, expliqués dans `docs/reports/tdd.md`.
- Exécute, rapporte : nb tests, pass/fail, couverture, anomalies.
**→ STOP.**

## Phase 4 — Intégration et API
- REST Assured sur tous les endpoints : nominal + erreurs ; schémas JSON ; cohérence avec OpenAPI.
- Tests d'autorisation par rôle (isolation patient/patient, thérapeute/ses patients, admin).
- Testcontainers pour la BDD ; services IA réels (API) + test de contrat back ↔ IA.
- Exécute et rapporte.
**→ STOP.**

## Phase 5 — Services IA
- Selon stratégie §5.3 : matching (contraintes dures), **isolation du RAG entre patients**, robustesse du journal, jeu étiqueté fictif pour l'agent de sécurité (mesurer le rappel sur les messages à risque).
- Grille d'évaluation manuelle du ton/bienveillance créée dans Kiwi.
**→ STOP.**

## Phase 6 — Système / E2E et acceptation (Playwright)
- Page Object Model, sélecteurs `data-testid`, steps Given/When/Then.
- Parcours patient, thérapeute, admin ; captures + traces sur échec ; reporter Allure + JUnit XML.
- Cas d'acceptation réglementaires et opérationnels (§5.5). Cas manuels (alpha/bêta, ergonomie) rédigés dans Kiwi.
**→ STOP.**

## Phase 7 — Non fonctionnel
- **JMeter** : plans `.jmx` (nominal, pic, endurance courte), exécution en CLI, dashboard HTML, comparaison aux critères chiffrés.
- **SonarQube** : analyse avec couverture importée, Quality Gate, synthèse des problèmes majeurs.
- **OWASP ZAP** : baseline + scan API authentifié sur l'instance locale ; résultats classés par risque → anomalies Kiwi pour risques moyens/élevés.
**→ STOP.**

## Phase 8 — Model-Based Testing (GraphWalker)
- Modèle du flux validé en Phase 0 (`mbt/*.json`), gardes et propriétés (transitions interdites, invariants).
- Implémentation des sommets/arêtes avec appels REST Assured ; génération `edge_coverage(100)` + `random`.
- `docs/reports/mbt.md` : définition, modèle (diagramme), propriétés, cas générés, résultats, couverture du modèle, comparaison avec les cas manuels, limites.
**→ STOP.**

## Phase 9 — CI, reporting et centralisation
- `Jenkinsfile` déclaratif selon stratégie §7, avec tags `smoke` / `regression` / `nightly`.
- Allure Report agrégé (JUnit, REST Assured, Playwright, pytest, GraphWalker) avec historique et liens TMS.
- Envoi automatique des résultats à Kiwi TCMS (TestRun par build). Archivage JMeter / ZAP / Sonar.
- Exécute le pipeline complet de bout en bout.
**→ STOP.**

## Phase 10 — Métriques et synthèse
- Calcule les métriques de la stratégie §10 et produis `docs/reports/metrics.md` (tableaux).
- Expérience de comparaison **workflow éclaté vs intégré** : injecte quelques anomalies sur une branche dédiée, mesure le temps/les étapes pour retrouver et analyser chaque échec dans les deux workflows, documente le protocole et les résultats.
- `docs/reports/final-summary.md` : bilan par niveau/type/outil, anomalies, limites, recommandations.
