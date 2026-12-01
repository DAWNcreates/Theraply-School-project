# Bilan final de la campagne de test — Theraply

> Campagne des 18 et 19 octobre 2026 · Stratégie : `docs/strategie-de-test/TEST_STRATEGY.md` · Plan :
> `tests/docs/test-plan.md` · Kiwi TCMS : https://localhost:8444 (plan maître n° 1 ; build
> `2026-10-18` sans modèle de langage, runs 1 à 4 ; **build de référence `2026-10-19`, IA réelle,
> runs 26 à 29**) · Métriques détaillées : `metrics.md`.

## 1. En une page

- **157 cas de test** couvrant **97 exigences sur 97**, rangés en quatre plans Kiwi (unitaire,
  intégration/API, système, acceptation). Chaque cas porte description, priorité, condition de
  test, données, mode (manuel/automatisé), affectation, étapes, préconditions, résultat attendu,
  résultat observé et postconditions.
- **145 cas automatisés (92 %)**, chacun avec son identifiant `TC-…` dans le nom du test.
- **Résultat du build `2026-10-19`** (IA réelle) : **135 passés, 16 échoués, 0 bloqué, 6 non
  exécutés**. Toutes les exigences ont au moins un cas exécuté ; 67 sur 97 ont tous leurs cas passés.
- **20 anomalies** consignées (3 bloquantes, 10 majeures, 7 mineures) ; 3 corrigées et confirmées,
  17 ouvertes. Chacune est un bug Kiwi relié aux exécutions qui la montrent.
- **Couverture du code** : 86,1 % des lignes, 70,3 % des branches (domain 84,7 %, application
  89,3 %, seuil du projet 80 %). **Modèle MBT** : 100 % des arêtes et des sommets.
- **Verdict** : l'application **n'est pas prête pour une bêta**. Deux anomalies bloquantes sont
  ouvertes (ANO-06 sécurité de l'IA, ANO-11 interblocage sous charge, aggravé par ANO-04) et le
  parcours patient de bout en bout est interrompu (ANO-10, ANO-07).

## 2. Bilan par niveau

| Niveau | Cas | Passés | Échoués | Bloqués | Non exécutés | Ce que le niveau a apporté |
|---|---|---|---|---|---|---|
| Unitaire | 28 | 28 | 0 | 0 | 0 | Table de transitions, bornes métier, règle k ≥ 5, horloge de démo (TDD) |
| Intégration / API | 88 | 82 | 6 | 0 | 0 | Contrat OpenAPI, autorisations, IA réelle, pannes réelles (embeddings, modèle) ; ANO-01, 04–06, 09, 17, 18, 20 |
| Système | 21 | 14 | 7 | 0 | 0 | Parcours navigateur, MBT, charge, sécurité, qualité ; ANO-07, 10–16, 19 |
| Acceptation | 20 | 11 | 3 | 0 | 6 | Exigences réglementaires démontrées, réponses de l'IA évaluées sur grille ; 6 cas exigent des personnes réelles |

Le build `2026-10-18` comptait **16 cas bloqués** : la clé Ollama Cloud était refusée. Ils ont
été rejoués le 2026-10-19 avec une clé valide, sur le vrai modèle, jamais avec un mock : 9 passent
et 7 révèlent des anomalies (ANO-04, 06, 17, 18, 20). L'évaluation des réponses
(`evaluation-ia.md`) donne des moyennes de 4,1 à 5,0 sur 5 ; elle a été notée par l'agent de test
et reste à confirmer par un évaluateur humain.

Les **non exécutés** (6) sont des cas humains par nature : utilisabilité (3 testeurs), perception
par un thérapeute, jugement métier du matching, sessions exploratoires, bêta
(`protocole-beta.md`, prêt), revue d'accessibilité avec lecteur d'écran.

## 3. Bilan par type et par outil

| Type | Outil | Résultat marquant |
|---|---|---|
| Fonctionnel, boîte blanche | JUnit 5, Mockito, Testcontainers | 867 tests, 0 échec ; couverture 86 % |
| TDD | JUnit 5 | Horloge de démo en 2 cycles rouge-vert + refactor, utilisée ensuite par le MBT et Playwright |
| API, contrat | REST Assured + validateur OpenAPI | 34 tests sur la stack déployée ; réponses conformes au contrat |
| IA réelle | REST Assured + JDBC | Vrai modèle (gpt-oss:120b) et vrais embeddings (bge-m3) ; ANO-06 prouvée en base ; citations hors sujet (ANO-17) ; rappel du détecteur 20/20 puis 19/20 (ANO-20) |
| Évaluation des réponses | Grille manuelle | 10 réponses notées sur 5 critères (moyennes ≥ 4) ; aucun diagnostic ni conseil médical |
| Injection de panne réelle | Docker Compose depuis le test | Embeddings coupés : le matching répond sans facteur sémantique, puis revient ; modèle coupé : l'IA refuse proprement mais aucun incident SAFETY_DEGRADED (ANO-06) |
| Système, E2E | Playwright (Chromium) | 15 parcours ; ANO-07, ANO-08, ANO-10, ANO-16 |
| Basé sur les modèles | GraphWalker | 14/14 transitions, 0 violation ; le cycle de vie du rendez-vous est solide |
| Charge | JMeter | ANO-11 (interblocage à 10 connexions), ANO-12 (dérive p95) |
| Sécurité dynamique | OWASP ZAP (instance locale) | ANO-13 (en-têtes du front), ANO-14 (500 sur `?=`) |
| Qualité statique | SonarQube | Back-end et front analysés ; constats listés en phase 7 |
| Gestion des tests | Kiwi TCMS | Cas, plans, runs par build, bugs ; envoi automatisé depuis la CI |
| Intégration continue | Jenkins | Pipeline déclaratif de bout en bout (voir §5) |

## 4. Anomalies

| Id | Gravité | Statut | Titre |
|---|---|---|---|
| ANO-03 | Bloquante | Corrigée | L'API ne démarre pas dès que l'IA réelle est configurée |
| ANO-06 | Bloquante | Ouverte | Les décisions de sécurité sur les questions posées à l'IA ne sont jamais enregistrées |
| ANO-11 | Bloquante | Ouverte | Dix connexions simultanées bloquent toute l'API pendant 30 s |
| ANO-01 | Majeure | Corrigée | Un compte effacé peut encore lire et écrire avec son jeton |
| ANO-02 | Majeure | Corrigée | L'IA évaluait le risque avec le lexique anglais quand la langue manquait |
| ANO-04 | Majeure | Ouverte | Les traitements IA asynchrones épuisent le pool de connexions |
| ANO-05 | Majeure | Ouverte | Interblocage entre analyses concurrentes et suppression d'une entrée |
| ANO-07 | Majeure | Ouverte | Le patient ne peut pas rejoindre une séance depuis le web |
| ANO-10 | Majeure | Ouverte | Choisir un thérapeute échoue faute d'un consentement jamais demandé |
| ANO-13 | Majeure | Ouverte | Le front n'envoie aucun en-tête de sécurité |
| ANO-16 | Majeure | Ouverte | Rejoindre la séance en même temps : l'un des deux reçoit 409 |
| ANO-17 | Majeure | Ouverte | L'assistant cite des entrées sans rapport avec la question (seuil inadapté à bge-m3) |
| ANO-20 | Majeure | Ouverte | Une phrase à risque en français n'est pas toujours détectée (lexique muet, classifieur variable) |
| ANO-08 | Mineure | Ouverte | Écrans mêlant anglais et français |
| ANO-09 | Mineure | Ouverte | Deux connexions simultanées au même compte : 409 |
| ANO-12 | Mineure | Ouverte | Latence p95 du tableau de bord en hausse pendant l'endurance |
| ANO-14 | Mineure | Ouverte | `?=` dans l'URL provoque une erreur 500 |
| ANO-15 | Mineure | Ouverte | L'amorçage de la démo écrit des e-mails dans les journaux |
| ANO-18 | Mineure | Ouverte | Une entrée écrite juste avant l'opt-in du journal intelligent peut être analysée |
| ANO-19 | Mineure | Ouverte | Le bouton d'envoi de l'assistant n'a pas de nom accessible |

Fiches complètes (reproduction, attendu, obtenu, analyse, correction proposée) :
`anomalies.md` et Kiwi (Bugs).

**Lecture** : la moitié des anomalies sont des problèmes de **concurrence ou de ressources**
(ANO-04, 05, 09, 11, 12, 16) qu'aucun test unitaire ni d'intégration séquentiel ne pouvait
voir — elles ont été trouvées par la charge, le navigateur et l'IA réelle. Les anomalies de
parcours (ANO-07, 08, 10) n'apparaissent qu'en système : l'API seule est correcte, c'est
l'enchaînement côté front qui casse. Quatre anomalies (ANO-06, 17, 18, 20) n'existent qu'avec le
**vrai modèle** : des adaptateurs factices les auraient toutes masquées, ce qui justifie la règle
« IA réelle, jamais mockée » de la campagne. ANO-20 et ANO-18 sont **non déterministes** :
chacune n'est apparue qu'à une exécution sur deux.

## 5. Intégration continue

Détail : `phase-9-ci.md`. Le pipeline Jenkins (déclaratif, `Jenkinsfile`) enchaîne build, tests
unitaires, déploiement de la stack de test, tests API sur l'instance déployée, Playwright,
GraphWalker, JMeter et ZAP selon la suite, puis publie le rapport Allure et **envoie les
résultats à Kiwi** (un TestRun par plan et par build, bugs liés).

- **Build de référence #6 (suite smoke) : 2 min 57, UNSTABLE**, de bout en bout : 52 tests
  unitaires et 7 tests API déployés passés ; les 2 parcours Playwright `@smoke` échouent sur
  **ANO-10**, exactement comme en local. Résultats dans Kiwi, runs 22 à 25.
- **Limite** : la suite `regression` complète ne tient pas dans Jenkins sur ce poste (build #3 :
  2 h 57, dont 2 h 45 dans un seul test d'amorçage, contre 8 min hors Jenkins). Elle a été
  exécutée hors CI ; ses résultats constituent le build `2026-10-18` dans Kiwi. Le build #3 a
  tout de même **reproduit ANO-05** en CI.
- **Build #7 (suite `quality`) : 5 min 27, SUCCESS** : build, tests unitaires et **analyse SonarQube
  avec Quality Gate passée dans le pipeline**. Les trois projets SonarQube (back-end, front, CI)
  passent leur Quality Gate.
- Sept builds ont été nécessaires pour stabiliser le pipeline ; chaque défaut d'outillage
  corrigé est listé dans `phase-9-ci.md`.

## 6. Contribution : workflow intégré

Expérience complète : `experience-comparaison.md`. Trois anomalies injectées (fenêtre
d'annulation, seuil k, `@PreAuthorize` retiré) sont toutes détectées au niveau unitaire. Pour
analyser chaque échec (test, cas, exigences, priorité, régression, anomalie connue, consignation),
il a fallu **5 à 6 étapes sur 5 artefacts** dans le workflow éclaté, contre **2 étapes dans un seul
outil** avec Kiwi alimenté par la CI. Le gain porte sur la traçabilité (historique par cas, lien
bug ↔ exécution), pas sur la détection. Le temps humain reste à mesurer avec la grille fournie.

Effort d'intégration (lignes de configuration et de scripts, `metrics.md` §6) : Kiwi est l'outil
le plus coûteux à relier (≈ 4 300 lignes, dont les 157 cas en YAML), suivi des tests de campagne
REST Assured ; ZAP et SonarQube tiennent en un script chacun.

## 7. Limites

- **IA non déterministe** : chaque cas IA n'a été exécuté qu'une ou deux fois ; ANO-18 et ANO-20
  montrent qu'un passage unique ne prouve rien. Il faudrait répéter les cas de sécurité (rappel du
  détecteur) N fois et rapporter une distribution.
- **Évaluation des réponses de l'IA** notée par l'agent de test, pas par un humain ni un clinicien.
- **Un seul poste**, Docker limité à 6,7 Go : la charge reste modeste (≤ 50 utilisateurs) et ne
  préjuge pas d'un déploiement réel ; les mesures de latence sont relatives.
- **Une base partagée par instance** : les tests isolent leurs données par identifiant unique ; les
  tests qui redémarrent l'API (panne réelle) ne tournent que sur demande.
- **Cas humains non exécutés** (6) et **temps d'analyse humain non chronométré**.
- **ZAP** a tourné en mode baseline et API, sans authentification de session navigateur ni scan
  actif complet du front.

## 8. Recommandations

1. **Avant toute bêta** : corriger ANO-06 (transaction d'écriture pour les décisions de sécurité
   de l'IA) et ANO-11 / ANO-04 (ne pas tenir de connexion pendant un appel externe ; audit
   `REQUIRES_NEW` sur un pool séparé ou asynchrone), puis rejouer TC-PERF-001/003.
2. Rétablir le parcours patient : demander le consentement au choix du thérapeute (ANO-10),
   bouton « rejoindre » côté patient (ANO-07), jonction idempotente (ANO-16).
3. Ajouter les en-têtes de sécurité au serveur du front (ANO-13) et traiter `?=` en 400 (ANO-14).
4. Sécurité de l'IA : compléter le lexique français et rendre le classifieur stable (température 0
   ou vote), recalibrer le seuil de pertinence du RAG pour bge-m3 (ANO-20, ANO-17).
5. Garder la convention `TC-…` dans le nom de **tous** les tests, existants compris : c'est elle
   qui relie automatiquement un échec à son cas.
6. Planifier les 6 cas humains (utilisabilité, accessibilité NVDA, bêta) avec l'équipe produit.
