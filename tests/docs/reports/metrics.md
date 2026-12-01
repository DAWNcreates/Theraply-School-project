# Métriques de la campagne

> Généré par `tests/kiwi/metrics.py` (stratégie §10). Sources : cas et exigences (`tests/kiwi`), résultats (Allure, Surefire, Playwright, GraphWalker, `results-extra.yaml`), registre des anomalies, durées mesurées, JaCoCo.

## 1. Couverture des exigences

| Mesure | Valeur |
|---|---|
| Exigences couvertes par au moins un cas | 97/97 (100 %) |
| Exigences dont au moins un cas a été exécuté | 97/97 (100 %) |
| Exigences dont tous les cas exécutés sont passés | 67/97 (69 %) |

## 2. Cas manuels et automatisés, statuts

157 cas : **145 automatisés** (92 %) et **12 manuels**.

| Niveau | Cas | Passés | Échoués | Bloqués | Non exécutés |
|---|---|---|---|---|---|
| Unitaire | 28 | 28 | 0 | 0 | 0 |
| Intégration / API | 88 | 82 | 6 | 0 | 0 |
| Système | 21 | 14 | 7 | 0 | 0 |
| Acceptation | 20 | 11 | 3 | 0 | 6 |
| **Total** | **157** | **135** | **16** | **0** | **6** |

## 3. Durées d'exécution

| Étape | Outil | Durée |
|---|---|---|
| Unitaire + intégration + couverture (./mvnw -Pci verify, 867 tests) | JUnit 5, Testcontainers, JaCoCo | 8 min 18 s |
| API et IA réelle sur la stack déployée (32 tests ; +2 ajoutés ensuite) | JUnit 5 + REST Assured | 3 min 36 s |
| Système et acceptation (15 scénarios) | Playwright | 2 min 14 s |
| Model-based testing (2 générateurs) | GraphWalker | 1 min 15 s |
| Charge : connexion / matching / réservation / tableau de bord / IA | JMeter | 3 min / 3 min 20 s / 1 min / 5 min / 1 min |
| Sécurité : baseline front, API patient, API admin | OWASP ZAP | 46 s / 2 min 56 s / 2 min 45 s |
| Qualité : backend, front | SonarQube | 2 min 31 s / 3 min 23 s |
| Démarrage à froid de la stack de test | Docker Compose | 57 s jusqu'à readiness UP |
| Pipeline Jenkins complet, suite smoke (build #6 : build, unitaires, déploiement, API, Playwright, Allure, Kiwi) | Jenkins | 2 min 57 s |
| Pipeline Jenkins, suite regression (build #3, arrêtée après l'étape unitaire) | Jenkins | 2 h 57 (dont 2 h 45 pour DemoSeedingTest) |
| Envoi d'un build à Kiwi (157 exécutions, commentaires, bugs) | push_results.py | ≈ 1 min ; 8 s pour 7 exécutions |
| Pipeline Jenkins, suite quality (build #7 : build, unitaires, SonarQube + Quality Gate) | Jenkins + SonarQube | 5 min 27 s |

## 4. Anomalies par niveau et par outil

20 anomalies, dont 17 ouvertes.

| Niveau (premier cas lié) | Bloquantes | Majeures | Mineures | Total |
|---|---|---|---|---|
| Unitaire | 0 | 0 | 0 | 0 |
| Intégration / API | 2 | 5 | 2 | 9 |
| Système | 1 | 4 | 5 | 10 |
| Acceptation | 0 | 1 | 0 | 1 |

| Révélée par | Anomalies |
|---|---|
| Playwright | 6 |
| Tests de recette Node (avant la campagne) | 2 |
| REST Assured + JDBC (IA réelle, stack déployée) | 2 |
| JMeter | 2 |
| OWASP ZAP | 2 |
| REST Assured (IA réelle, stack déployée) | 2 |
| Docker Compose (démarrage de l'infrastructure) | 1 |
| REST Assured / amorçage (stack déployée, IA réelle) | 1 |
| JUnit 5 (suite complète) | 1 |
| Analyse des journaux (script) | 1 |

## 5. Échecs reliés automatiquement

| Mesure | Valeur |
|---|---|
| Cas en échec | 16 |
| … dont l'échec est rattaché à son cas par l'identifiant TC du test (Allure / JUnit / Playwright) | 10/16 |
| … dont l'échec est lié à une anomalie du registre (bug Kiwi) | 16/16 |

## 6. Effort d'intégration des outils

| Outil | Fichiers | Lignes |
|---|---|---|
| Kiwi TCMS (import, push, docs) | 14 | 4561 |
| JUnit 5 / REST Assured (campagne déployée) | 8 | 1831 |
| Playwright | 6 | 905 |
| GraphWalker | 6 | 609 |
| JMeter | 4 | 319 |
| OWASP ZAP | 1 | 55 |
| SonarQube | 1 | 35 |
| Jenkins | 5 | 326 |
| Docker Compose (infra de test) | 2 | 178 |

## 7. Couverture du code et du modèle

| Périmètre | Lignes | Branches | Instructions |
|---|---|---|---|
| Tout le code | 86.1 % | 70.3 % | 85.1 % |
| Couche domain | 84.7 % | 71.0 % | 85.1 % |
| Couche application (services) | 89.3 % | 69.5 % | 86.9 % |
| Modèle MBT (edge-coverage) | arêtes 100 % (14/14) | sommets 100 % (7/7) | — |
| Modèle MBT (random) | arêtes 100 % (14/14) | sommets 100 % (7/7) | — |
