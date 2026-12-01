# Expérience — workflow éclaté vs workflow intégré (stratégie §10)

> Phase 10 · Branche `experiment/injected-faults` (3 commits au-dessus de `test/campaign`) ·
> Build Kiwi `experience-anomalies-injectees` (runs 9 et 10).

## Question

À anomalies identiques, combien d'étapes et d'artefacts faut-il pour **retrouver et analyser**
un test en échec quand les résultats restent dans chaque outil (workflow éclaté), et quand ils sont
reliés à Kiwi TCMS par la chaîne d'intégration (workflow intégré) ?

## Protocole

1. Trois anomalies réalistes sont injectées sur une branche dédiée, une par commit, sans toucher
   aux tests :

   | Id | Anomalie injectée | Fichier | Exigence touchée |
   |---|---|---|---|
   | F1 | Fenêtre d'annulation décalée d'une minute (le patient peut annuler à 23 h 59) | `BookingService.cancel` | REQ-PAT-15 |
   | F2 | Seuil k abaissé de 5 à 4 (une cohorte de 4 devient visible) | `AnalyticsProperties.visible` | REQ-ADM-09 (N9) |
   | F3 | `@PreAuthorize("hasRole('ADMIN')")` retiré du contrôleur d'analytique | `AnalyticsController` | REQ-NF-01 (N1) |

   *(La correction de compilation de F1 a été intégrée par erreur au commit de F3 ; le diff de la
   branche, 3 fichiers et 3 lignes, est la référence.)*
2. Les tests unitaires du plan (7 classes, 61 tests) sont lancés sur la branche dans un worktree
   séparé : `./mvnw test -Dtest=…` — 79 s.
3. Pour chaque échec, on répond aux **mêmes sept questions** dans les deux workflows :
   Q1 quel test et quelle assertion · Q2 quel cas de test · Q3 quelles exigences · Q4 quelle
   priorité · Q5 régression (passait-il au build précédent ?) · Q6 anomalie déjà connue ? ·
   Q7 où consigner l'analyse, rattachée au build.
4. **Éclaté** : seuls les artefacts de chaque outil — console Maven, XML Surefire, documents du
   dépôt (`test-plan.md`, `traceability-matrix.md`, `anomalies.md`), rapports du build précédent.
   **Intégré** : `push_results.py --only-executed` envoie le build à Kiwi (8 s), puis l'analyse
   se fait dans Kiwi seulement.
5. On compte les étapes (une consultation d'un artefact ou une recherche = une étape), les
   artefacts distincts et les changements d'outil.

## Détection

Les trois anomalies sont détectées dès le niveau unitaire : 4 tests en échec dans 3 classes.

| Anomalie | Test en échec | Cas Kiwi | Message |
|---|---|---|---|
| F1 | `BookingPolicyBoundariesTest.patientCancellationWindow` | TC-UNIT-PAT-005 | « a business error is expected — Expecting actual not to be null » |
| F2 | `SuppressionRuleTest.boundaries[3]`, `smallCohortWithheldWhole` | TC-UNIT-ADM-001 | « count 4 → visible = false — expected: null but was: 4 » |
| F3 | `EndpointRuleCoverageTest.everyControllerEndpointDeclaresAnAuthorizationRule` | TC-API-NF-001 | « endpoints without @PreAuthorize or @PublicEndpoint: AnalyticsController#snapshot, … » |

## Résultats

### Étapes par échec

| | Éclaté — F1, F2 | Éclaté — F3 | Intégré — F1, F2, F3 |
|---|---|---|---|
| Q1 test, assertion | console Maven | console Maven | commentaire de l'exécution Kiwi |
| Q2 cas de test | nom affiché du test (`TC-…`) | **recherche** de la classe dans `test-plan.md` | exécution Kiwi = cas |
| Q3 exigences | `traceability-matrix.md` | `traceability-matrix.md` | page du cas (liens exigences) |
| Q4 priorité | **lecture** de la fiche du cas dans `test-plan.md` (2 300 lignes) | idem | page du cas |
| Q5 régression | XML Surefire du build précédent, **s'il a été conservé** (ici : autre checkout) | idem | historique des exécutions du cas, tous builds |
| Q6 anomalie connue | recherche dans `anomalies.md` | idem | bugs liés au cas / à l'exécution |
| Q7 consigner | nulle part de central : un fichier à mettre à jour à la main | idem | bug créé depuis l'exécution (lien automatique build ↔ cas ↔ bug) |
| **Étapes** | **5** | **6** | **2** (ouvrir le run, ouvrir l'exécution) |
| **Artefacts distincts** | 5 | 5 | 1 |
| **Changements d'outil** | 4 | 4 | 0 |

Ce que Kiwi a montré pour chaque cas en une requête (extrait réel) :

```
TC-UNIT-PAT-005: priorité P1
   2026-10-18                      PASSED   run 1
   experience-anomalies-injectees  FAILED   run 9
   comment: FAILED — TC-UNIT-PAT-005 the patient may cancel at 24 h 00 but not at 23 h 59
            — [a business error is expected] Expecting actual not to be null
```

### Mesures de durée

| Mesure | Valeur | Nature |
|---|---|---|
| Exécution des 61 tests unitaires sur la branche | 79 s | mesurée |
| Envoi du build à Kiwi (7 exécutions, statuts, commentaires) | 8 s | mesurée |
| Temps humain d'analyse par échec | **non mesuré** | voir « Limites » |

L'analyse a été conduite par l'agent qui a outillé la campagne : son temps d'exécution des commandes
(quelques secondes) ne dit rien du temps d'un testeur. Le temps humain est donc à mesurer avec la
grille ci-dessous ; le nombre d'étapes et d'artefacts, lui, est objectif et reproductible.

### Grille pour la mesure chronométrée (à faire passer à N ≥ 3 testeurs)

| Testeur | Workflow | Échec | Début | Fin | Questions Q1–Q7 répondues | Erreurs |
|---|---|---|---|---|---|---|
| | Éclaté | F1 | | | /7 | |
| | Intégré | F1 | | | /7 | |
| | … | … | | | | |

Ordre contrebalancé (la moitié commence par l'éclaté), une anomalie différente par workflow pour
un même testeur, pour éviter l'effet d'apprentissage.

## Analyse

- **Le gain tient à la traçabilité, pas à la détection** : les deux workflows détectent les
  trois anomalies au même moment (même build, mêmes tests). L'intégration réduit le travail
  *après* l'échec : de 5–6 étapes sur 5 artefacts à 2 étapes dans un seul outil.
- **Q5 et Q7 sont les vrais différenciateurs.** Sans Kiwi, savoir si l'échec est une régression
  suppose d'avoir gardé les rapports du build précédent ; consigner l'analyse suppose une
  discipline manuelle. Avec Kiwi, l'historique par cas et le lien bug ↔ exécution sont gratuits.
- **Le workflow éclaté de cette expérience est avantagé** : les tests portent déjà leur
  identifiant `TC-…` dans leur nom (convention introduite pour l'intégration). Sans elle, Q2
  demanderait aussi une recherche pour F1 et F2, comme pour F3.
- **F3 montre la limite de la correspondance par classe** : `EndpointRuleCoverageTest` n'a pas
  d'identifiant ; le cas TC-API-NF-001 est relié par sa classe, et sa preuve est moins précise
  (« 1/2 tests passés »). Recommandation : nommer aussi les tests existants par leur cas.

## Limites

- Trois anomalies, un seul niveau (unitaire) : l'échantillon est petit.
- Temps humain non mesuré (cf. grille).
- Défauts de l'outillage observés pendant l'expérience : Kiwi échappe le HTML des commentaires
  (`&quot;`) ; un build Jenkins interrompu avant les tests a créé des exécutions IDLE (runs 5–8,
  renommés « Annulé ») qui apparaissent dans l'historique — le pipeline ne pousse plus vers Kiwi
  quand aucun test n'a tourné.
