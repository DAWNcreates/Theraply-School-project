# Model-Based Testing — cycle de vie d'un rendez-vous (GraphWalker)

> Phase 8 · Modèle : `tests/mbt/src/test/resources/com/theraply/mbt/Appointment.json` ·
> Exécution : `tests/mbt/run.sh` (JDK 21) contre la stack de test.

## Définition

Le comportement d'une fonctionnalité est décrit par un **modèle formel** — ici une machine à
états finis — et les cas de test sont **générés** en parcourant ce modèle selon un critère de
couverture. Chaque arête du modèle exécute une action réelle sur l'API ; chaque sommet vérifie que
l'application est bien dans l'état que le modèle prévoit.

## Le modèle

Fidèle à la table de transitions du code (`AppointmentStatus`), validé en phase 0.

```mermaid
stateDiagram-v2
    [*] --> SansRDV: e_Init
    SansRDV --> REQUESTED: e_BookManual (thérapeute en confirmation manuelle)
    SansRDV --> CONFIRMED: e_BookAuto (confirmation automatique)
    REQUESTED --> CONFIRMED: e_Confirm (thérapeute)
    REQUESTED --> CANCELLED: e_CancelRequested (patient, ≥ 24 h)
    CONFIRMED --> CANCELLED: e_CancelConfirmed (patient, ≥ 24 h)
    REQUESTED --> RESCHEDULED: e_RescheduleRequested
    CONFIRMED --> RESCHEDULED: e_RescheduleConfirmed
    CONFIRMED --> COMPLETED: e_Complete (après le début)
    CONFIRMED --> NO_SHOW: e_MarkNoShow (après le début)
    CANCELLED --> SansRDV: e_Restart
    RESCHEDULED --> SansRDV: e_Restart
    COMPLETED --> SansRDV: e_Restart
    NO_SHOW --> SansRDV: e_Restart
```

7 sommets, 14 arêtes. Les arêtes `e_Restart` ne sont pas des transitions métier : elles remettent
l'horloge de démonstration à zéro et ouvrent un nouveau scénario, pour qu'une marche aléatoire
puisse enchaîner plusieurs vies de rendez-vous.

**Gardes** : la réservation exige une relation de soin active et un préavis ≥ 12 h (créneau pris à
J+3 sur l'horloge du serveur) ; l'issue (terminé / absent) n'existe qu'après l'heure de début —
l'action avance l'horloge de démonstration (fonctionnalité développée en TDD, phase 3) juste
au-delà du début.

## Propriétés vérifiées

1. **État conforme** : à chaque sommet, le statut renvoyé par l'API est celui du modèle.
2. **Aucune sortie d'un état final** : dans CANCELLED, RESCHEDULED, COMPLETED, NO_SHOW, les quatre
   actions (confirmer, annuler, reporter, déclarer une issue) doivent toutes être refusées (4xx), et
   le statut ne doit pas changer.
3. **Invariant de non-double réservation** : après chaque pas, aucun des deux thérapeutes du test
   n'a deux rendez-vous actifs qui se chevauchent.
4. **Atteignabilité** : tous les états et toutes les transitions doivent être atteints.

## Génération et résultats

| Cas | Générateur | Arêtes | Sommets | Erreurs | Résultat |
|---|---|---|---|---|---|
| TC-MBT-001 | `quick_random(edge_coverage(100))` — va toujours vers l'arête non couverte la plus proche | 14/14 (100 %) | 7/7 (100 %) | 0 | **Passé** |
| TC-MBT-002 | `random(edge_coverage(100))` — marche aléatoire | 14/14 (100 %) | 7/7 (100 %) | 0 | **Passé** |

Les deux parcours ont exécuté chacune des 14 transitions contre l'API réelle sans qu'aucune
propriété ne soit violée. Statistiques : `tests/mbt/target/mbt-*.json`, rapport Allure.

## Comparaison avec les cas écrits à la main

| | Cas manuels / JUnit (TC-UNIT-PAT-004, TC-API-PAT-016/018, TC-API-THE-003/004) | MBT |
|---|---|---|
| Ce qui est testé | Table de transitions en mémoire ; quelques chemins choisis sur l'API | Toutes les transitions sur l'API réelle, enchaînées |
| Chemins | Fixés à l'écriture | Générés ; la marche aléatoire explore des ordres que personne n'a écrits |
| États finaux | Une transition interdite vérifiée ici ou là | Les 4 actions interdites vérifiées dans **chacun** des 4 états finaux, à chaque visite |
| Coût d'une évolution | Retoucher chaque cas concerné | Modifier le modèle et une méthode |
| Diagnostic d'un échec | Immédiat (cas court) | Plus long : il faut relire la suite de pas qui y a mené |

Le MBT n'a pas trouvé d'anomalie sur ce flux, ce qui confirme les tests de la table de
transitions (phase 3) par une voie indépendante : le cycle de vie du rendez-vous est l'une des
parties les plus solides de l'application.

## Limites

- **Le modèle peut être faux** : il reproduit la table du code ; s'ils se trompaient ensemble,
  rien ne le signalerait. Il a été confronté au BRIEF (§5.6) en phase 0, pas à un expert métier.
- **Explosion combinatoire** maîtrisée ici en sortant du modèle ce qu'il ne fallait pas y mettre
  (nombre de reports, fenêtres horaires, séries récurrentes : testés à part).
- **Coût de maintenance** : chaque nouvel état ou transition demande de mettre à jour le modèle et
  son implémentation.
- **Technique** : GraphWalker 4.3.3 (dernière version, 2024) embarque un moteur GraalVM/Truffle
  incompatible avec Java 22+ (`Unsafe.ensureClassInitialized` supprimé) : le projet MBT est
  compilé et exécuté en Java 21, dans un conteneur Maven épinglé. Le générateur aléatoire ne
  prend pas de graine dans l'annotation : chaque exécution explore un chemin différent.
- **Horloge partagée** : les gardes temporelles passent par l'horloge de démonstration, globale à
  l'instance — les tests MBT ne peuvent pas tourner en parallèle d'autres campagnes.
