# Stratégie et plan de test — Theraply

> Document de référence pour Claude Code. Il définit **quoi** tester, **à quel niveau**, **avec quel outil**, et **comment tout est relié**.
> Le déroulement étape par étape est dans `KICKOFF_PROMPT.md`.

---

## 0. Contexte et règles du jeu

**Système sous test (SUT)** : Theraply, plateforme de thérapie en ligne assistée par IA.
- Application patient
- Application thérapeute
- Services IA (matching de thérapeutes, RAG personnel, journal intelligent, agent de sécurité)
- Administration
- Backend Java / Spring Boot, frontend web, services IA (stack exacte à confirmer en Phase 0)

**Règles non négociables**
1. **Données fictives uniquement.** Aucune donnée réelle de patient, jamais.
2. **Outils 100 % gratuits / open source.** Les services IA appellent des **API réelles** (Ollama Cloud `gpt-oss:120b`, offre gratuite ; embeddings `bge-m3` sur Ollama local). Aucun mock du LLM, y compris dans les tests automatisés.
3. **Ne pas modifier le code applicatif** pour faire passer un test. Un test qui échoue révèle une anomalie → elle est documentée (Kiwi TCMS) et signalée, pas masquée. Seuls les ajouts nécessaires à la testabilité (ex. profil Spring `test`, `data-testid` dans le front) sont autorisés, et listés.
4. **Sécurité** : OWASP ZAP est lancé **uniquement** contre l'instance locale Docker de Theraply. Jamais contre une URL externe.
5. **Traçabilité totale** : exigence → cas de test → exécution → résultat → anomalie.

---

## 1. Cadre théorique (taxonomie utilisée dans tout le document)

### 1.1 Niveaux de test
| Niveau | Question posée | Objet testé |
|---|---|---|
| **Unitaire** | Cette classe/fonction fait-elle ce qu'elle doit, isolément ? | Méthode, classe, service |
| **Intégration** | Les composants communiquent-ils correctement ? | Controller ↔ Service ↔ Repository ↔ BDD, backend ↔ service IA |
| **Système** | L'application complète fonctionne-t-elle de bout en bout ? | Front + back + IA + BDD déployés |
| **Acceptation** | L'application répond-elle aux besoins métier ? | Parcours utilisateurs réels |

**Sous-types d'acceptation**
- **Utilisateur** : parcours patient, thérapeute, admin.
- **Opérationnel** : démarrage, sauvegarde, reprise, santé des services (`/actuator/health`).
- **Réglementaire** : exigences type RGPD / données de santé (consentement, accès restreint aux dossiers, suppression de compte, journalisation des accès).
- **Contractuel** : conformité au cahier des charges (spécification fonctionnelle).
- **Alpha / Bêta** : alpha = environnement dev par l'équipe ; bêta = environnement « prod-like » par des utilisateurs pilotes (protocole manuel décrit, exécution documentée).

### 1.2 Types de test
- **Fonctionnels** : le *quoi* (règles métier, parcours).
- **Non fonctionnels** : le *comment* (performance, sécurité, accessibilité, utilisabilité).
- **Structurels** : basés sur le code (couverture d'instructions/branches, JaCoCo, analyse statique).

### 1.3 Techniques
- **Boîte noire** : à partir de la spec (partitions d'équivalence, valeurs limites, tables de décision, transitions d'état).
- **Boîte blanche** : à partir du code (couverture de branches, chemins).

### 1.4 Tests liés au changement
- **Confirmation (re-test)** : l'anomalie corrigée est-elle bien corrigée ?
- **Non-régression** : le reste fonctionne-t-il encore ? → suite automatisée exécutée à chaque commit.
- **Maintenance** : tests suite à évolution, migration, montée de version de dépendances.

### 1.5 Approche de développement
- **TDD** appliqué sur au moins un module (démontré : test rouge → code → vert → refactor), documenté avec l'historique des commits.

### 1.6 Manuel vs automatisé — règle de décision
| Automatiser si… | Garder manuel si… |
|---|---|
| Répétitif, exécuté à chaque version | Exploratoire, ponctuel |
| Résultat attendu objectif et stable | Jugement humain (ergonomie, ton des réponses IA, empathie) |
| Fait partie de la non-régression | Coût d'automatisation > gain (UI encore instable) |
| Données et environnement contrôlables | Tests bêta / utilisateurs pilotes |

Chaque cas de test dans Kiwi TCMS porte l'attribut **Manuel** ou **Automatisé** + justification.

---

## 2. Chaîne d'outils (toolchain)

| Rôle | Outil | Remarque |
|---|---|---|
| Gestion des tests (centralisation, traçabilité) | **Kiwi TCMS** | Plans, cas, exécutions, anomalies, lien exigences |
| Tests unitaires Java | **JUnit 5 + Mockito** | + **JaCoCo** pour la couverture |
| Tests d'API / intégration | **REST Assured** | + **Testcontainers** (BDD réelle jetable) si possible |
| Tests IA (si services en Python) | **pytest** | + `pytest-cov`, ajouté car JUnit ne couvre pas Python |
| Tests E2E navigateur | **Playwright** | Parcours système et acceptation |
| Performance / charge | **Apache JMeter** | Scénarios en ligne de commande (`-n`), rapport HTML |
| Qualité du code | **SonarQube Community** | Bugs, code smells, duplication, couverture |
| Sécurité applicative (DAST) | **OWASP ZAP** | Baseline scan + scan API sur l'instance locale |
| Reporting | **Allure Report** | Agrège JUnit, REST Assured, Playwright, pytest |
| CI / orchestration | **Jenkins** | Pipeline déclaratif `Jenkinsfile` |
| Méthode formelle | **GraphWalker** | Model-Based Testing (section 9) |
| Exploration API (manuel) | Swagger UI / OpenAPI (springdoc) | Doc + cohérence spec ↔ comportement |

> Metasploit est retiré du périmètre : OWASP ZAP couvre la sécurité des applications web de manière plus adaptée et sans risque. Lighthouse peut être ajouté plus tard pour un audit accessibilité/perf front (optionnel).

**Toute l'infrastructure tourne en local via un `docker-compose` dédié aux tests**, avec des **profils** pour ne pas tout lancer en même temps (RAM) :
- profil `app` : Theraply (back, front, IA, BDD) en mode test
- profil `tcms` : Kiwi TCMS + sa BDD
- profil `quality` : SonarQube + sa BDD
- profil `ci` : Jenkins
- ZAP et JMeter : lancés en conteneurs ponctuels (`docker run`)

---

## 3. Matrice de couverture : niveau × type × outil

| Niveau | Fonctionnel | Non fonctionnel | Structurel | Outil(s) | Mode |
|---|---|---|---|---|---|
| Unitaire | Règles métier, validations, exceptions | — | Couverture branches | JUnit, Mockito, JaCoCo, pytest | Auto |
| Intégration | Endpoints, persistance, sécurité JWT/rôles, appels back ↔ IA | Temps de réponse API | — | REST Assured, Testcontainers, pytest | Auto |
| Système | Parcours complets multi-composants | Charge (JMeter), sécurité (ZAP) | Analyse statique (Sonar) | Playwright, JMeter, ZAP, SonarQube | Auto |
| Acceptation | Parcours patient / thérapeute / admin, spec contractuelle, exigences réglementaires | Utilisabilité, ton IA | — | Playwright (scénarios Given/When/Then), Kiwi (manuel) | Mixte |
| Transverse | Non-régression, confirmation | — | — | Jenkins (toute la suite) | Auto |
| Formel | Cas générés depuis un modèle | — | Couverture du modèle (états/transitions) | GraphWalker | Auto |

---

## 4. Référentiel d'exigences et nomenclature

Claude Code extrait les exigences depuis la spécification et le code (Phase 0) et les numérote :

- `REQ-PAT-xx` — application patient
- `REQ-THE-xx` — application thérapeute
- `REQ-IA-xx` — services IA (`REQ-IA-MATCH`, `REQ-IA-RAG`, `REQ-IA-JOURNAL`, `REQ-IA-SAFE`)
- `REQ-ADM-xx` — administration
- `REQ-NF-xx` — non fonctionnelles (perf, sécurité, réglementaire)

Cas de test : `TC-<NIVEAU>-<DOMAINE>-<n°>` — ex. `TC-UNIT-PAT-012`, `TC-API-THE-004`, `TC-E2E-PAT-003`, `TC-PERF-001`, `TC-SEC-002`, `TC-MBT-001`.

**Le même identifiant TC apparaît** : dans Kiwi TCMS, dans le nom / l'annotation du test automatisé (ex. `@DisplayName("TC-API-PAT-004 …")` + `@Allure.TmsLink`), et dans le rapport Allure → c'est ce qui rend la traçabilité mesurable.

---

## 5. Détail par niveau

### 5.1 Tests unitaires (JUnit 5 + Mockito / pytest)
- Services métier : prise de rendez-vous, validation des créneaux, règles d'accès par rôle, gestion du journal, logique de matching (partie déterministe).
- Techniques boîte noire : partitions d'équivalence et **valeurs limites** (ex. créneau dans le passé, durée 0, champs vides, longueurs max).
- Techniques boîte blanche : viser la **couverture de branches** des services critiques (objectif indicatif ≥ 70 % sur la couche service).
- Mockito pour isoler repositories et services externes. Le client IA n'est pas mocké : il appelle l'API réelle.
- **TDD** : au moins une fonctionnalité développée en TDD, commits séparés rouge/vert/refactor.

### 5.2 Tests d'intégration / API (REST Assured)
- Chaque endpoint : cas nominal + cas d'erreur (400, 401, 403, 404, 409, 422).
- Authentification / autorisation : un patient ne peut **pas** lire le dossier d'un autre patient, un thérapeute uniquement ses patients, un admin selon ses droits → tests réglementaires clés.
- Vérification du schéma JSON des réponses et cohérence avec la doc OpenAPI (Swagger).
- Persistance réelle via Testcontainers (ou profil H2 si impossible, justifié).
- Intégration back ↔ services IA avec les API IA **réelles** + un test de contrat.

### 5.3 Tests des services IA (spécifiques)
Les sorties de LLM ne sont pas déterministes → on teste ce qui peut l'être :
- **Matching** : à profil donné (données fictives), le classement respecte les contraintes dures (spécialité, langue, disponibilité). Tests sur la logique, API réelle.
- **RAG personnel** : le contexte récupéré pour un patient **ne contient jamais** de documents d'un autre patient (test d'isolation = critique). Pertinence du retrieval sur un petit jeu de questions/réponses de référence.
- **Journal intelligent** : format et structure de la sortie, robustesse aux entrées vides/longues/multilingues.
- **Agent de sécurité** : jeu de messages fictifs étiquetés (à risque / non à risque) → vérifier que l'escalade/alerte est déclenchée quand attendu (mesure du rappel), et qu'aucun message à risque du jeu n'est ignoré.
- Évaluation qualitative du ton et de la bienveillance des réponses → **manuelle**, grille de notation dans Kiwi.

### 5.4 Tests système / E2E (Playwright)
- Parcours patient : inscription → profil → matching → réservation → séance → journal.
- Parcours thérapeute : connexion → agenda → consultation patient → notes.
- Parcours admin : validation d'un thérapeute, gestion des utilisateurs.
- Écrits en style **Given / When / Then** (commentaires ou `test.step`) pour servir aussi d'acceptation.
- Captures d'écran et traces en cas d'échec, attachées à Allure.
- Sélecteurs stables (`data-testid`), Page Object Model.

### 5.5 Tests d'acceptation
- **Utilisateur / contractuel** : chaque exigence de la spec a ≥ 1 cas d'acceptation (automatisé via Playwright ou manuel dans Kiwi).
- **Réglementaire** : consentement, droit à la suppression, contrôle d'accès, pas de données sensibles dans les logs, en-têtes de sécurité.
- **Opérationnel** : démarrage à froid via Docker, health checks, comportement si le service IA est indisponible (dégradation propre).
- **Alpha / bêta** : protocole manuel rédigé dans Kiwi (qui, quoi, critères), exécution alpha réalisée par l'équipe.

### 5.6 Performance (JMeter)
- Scénarios : connexion, recherche/matching, réservation, chargement du tableau de bord.
- Profils de charge : nominal, pic, endurance courte. Paliers d'utilisateurs simultanés.
- Mesures : temps de réponse moyen / p95 / p99, débit, taux d'erreur.
- Critères d'acceptation chiffrés à définir (ex. p95 < 1 s sur les endpoints hors IA, erreurs < 1 %).
- Les endpoints IA sont testés avec les API réelles (le temps mesuré inclut le LLM) ; volume réduit pour limiter le coût et les quotas.

### 5.7 Qualité (SonarQube)
- Analyse du backend Java (+ front et Python si possible) avec import de la couverture JaCoCo / pytest-cov.
- Quality Gate définie (ex. aucune vulnérabilité bloquante, couverture du nouveau code ≥ seuil).
- Les problèmes majeurs sont listés dans le rapport, pas corrigés automatiquement.

### 5.8 Sécurité (OWASP ZAP)
- `zap-baseline` sur le front local, puis scan API à partir de la spec OpenAPI.
- Avec authentification (token JWT de test) pour couvrir les zones protégées.
- Résultats classés par risque, liés à des cas `TC-SEC-xx` dans Kiwi, anomalies créées pour les risques moyens/élevés.

---

## 6. Changement et non-régression
- La suite automatisée complète = suite de non-régression, exécutée par Jenkins à chaque push.
- Toute anomalie corrigée reçoit un **test de confirmation** qui devient ensuite un test de non-régression.
- Tag/catégories : `smoke` (rapide, à chaque commit), `regression` (complète), `nightly` (perf + sécurité).

---

## 7. Pipeline CI (Jenkins)

```
Checkout
 → Build (Maven / npm / pip)
 → Tests unitaires (JUnit, pytest) + couverture
 → Tests d'intégration / API (REST Assured, Testcontainers)
 → Analyse SonarQube + Quality Gate
 → Déploiement docker-compose (profil app)
 → Tests E2E Playwright
 → Tests MBT GraphWalker
 → [nightly] JMeter + OWASP ZAP
 → Génération Allure Report
 → Envoi des résultats vers Kiwi TCMS (TestRun créé automatiquement)
 → Archivage des rapports
```

---

## 8. Reporting et centralisation

- **Allure Report** : rapport unifié des tests automatisés (étapes, captures, historique, lien TMS vers le cas Kiwi).
- **Kiwi TCMS** : point central — plans, cas (manuels + automatisés), TestRuns, anomalies, exigences. Les résultats automatisés y sont poussés via les plugins officiels (plugin JUnit 5 Java et/ou import JUnit XML) ou l'API `tcms-api`.
- **Rapports spécifiques archivés** : JMeter (dashboard HTML), ZAP (HTML/JSON), SonarQube (lien + export).

Chaque rapport contient : date d'exécution, version / commit testé, nombre de tests, résultats (pass/fail/skip), anomalies, actions correctives prévues.

---

## 9. Méthode formelle : Model-Based Testing (GraphWalker)

**Définition** : le comportement d'une fonctionnalité est décrit par un **modèle formel** (machine à états finis / graphe orienté). Les cas de test sont **générés automatiquement** en parcourant le modèle selon un critère de couverture.

**Démarche**
1. **Choix du flux** : le cycle de vie d'un rendez-vous (ex. `Disponible → Réservé → Confirmé → En cours → Terminé`, avec `Annulé` / `Reporté`) — à confirmer selon le code réel.
2. **Modélisation** : états = sommets, actions = arêtes, gardes = conditions (ex. annulation impossible < 24 h avant).
3. **Propriétés à vérifier** : pas de transition interdite (un rendez-vous terminé ne peut pas être annulé), tout état atteignable, invariants (un créneau n'est jamais réservé deux fois).
4. **Génération** : GraphWalker avec critères `edge_coverage(100)` et `random(...)`.
5. **Exécution** : chaque sommet/arête est relié à du code de test (appels API REST Assured), donc le modèle teste l'application réelle.
6. **Résultats** : couverture du modèle (% états/transitions), anomalies trouvées, comparaison avec les cas écrits à la main.
7. **Limites** : le modèle peut lui-même être faux, explosion combinatoire, coût de maintenance du modèle.

---

## 10. Métriques — contribution du PFE

Le cœur académique : **évaluer un workflow de test intégré**, pas juste installer des outils.

| Métrique | Source |
|---|---|
| % d'exigences couvertes par ≥ 1 cas de test | Kiwi TCMS |
| Nb de cas manuels vs automatisés | Kiwi TCMS |
| Durée d'exécution par niveau / totale | Jenkins, Allure |
| Nb d'anomalies détectées par niveau et par outil | Kiwi TCMS |
| % d'échecs reliés automatiquement à leur cas de test et rapport | Kiwi + Allure |
| Temps pour identifier et analyser un test en échec | Mesure chronométrée sur N échecs |
| Effort d'intégration de chaque outil (heures, lignes de config) | Journal de bord |
| Couverture de code (instructions, branches) | JaCoCo / SonarQube |
| Couverture du modèle MBT | GraphWalker |

**Comparaison** : workflow **classique** (résultats éparpillés dans chaque outil) vs workflow **intégré** (tout relié à Kiwi via CI). Même jeu d'anomalies injectées → mesurer le temps et la facilité d'analyse dans chaque cas.

---

## 11. Arborescence cible des tests

```
tests/                         (ou dans chaque module selon la convention du repo)
├── docs/
│   ├── requirements.md        référentiel REQ-*
│   ├── test-plan.md           plan de test détaillé (cas TC-*)
│   ├── traceability-matrix.md exigences ↔ cas ↔ outil
│   └── reports/               synthèses par phase
├── infra/
│   └── docker-compose.test.yml
├── backend/                   src/test/java/... (unit, integration, api, mbt)
├── ai/                        tests pytest des services IA
├── e2e/                       Playwright (pages/, specs/)
├── performance/               plans JMeter .jmx
├── security/                  configs ZAP
├── mbt/                       modèles GraphWalker (.json)
├── kiwi/                      scripts d'import/synchro (tcms-api)
└── Jenkinsfile
```
