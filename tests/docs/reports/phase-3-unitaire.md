# Phase 3 — Tests unitaires et démonstration TDD

> Date : 2026-10-18 · Branche `test/campaign`.

## Résultats

| Élément | Valeur |
|---|---|
| Nouveaux tests unitaires | 5 classes, 54 tests (TC-UNIT-PAT-004, PAT-005, ADM-001, ADM-002, ADM-003), tous verts |
| Démonstration TDD | 2 classes, 9 tests (TC-UNIT-NF-007, TC-API-NF-006) — voir `tdd.md` |
| Suite JUnit complète (`./mvnw -Pci verify`) | 867 tests : 865 passés, 1 ignoré (récupération multilingue, réservée à un vrai adaptateur), 1 en erreur intermittente (ANO-05) |
| Couverture globale (JaCoCo) | lignes 85,6 % · instructions 84,6 % · branches 69,0 % |
| Couche `domain` | lignes 84,6 % · branches 70,6 % |
| Couche `application` (services) | lignes 89,2 % · branches 68,3 % |
| Seuil du projet (≥ 80 % lignes sur domain/application) | atteint |
| Objectif de la stratégie (≥ 70 % branches sur la couche service) | **non atteint** : 68,3 % au global |

Couverture de branches des services critiques (`*.application`) : safety 84,3 % · identity 80,0 % ·
care 73,1 % · ai 70,9 % · wellbeing 70,0 % · scheduling 62,2 % · clinical 25,0 %. `clinical` est bas
en branches parce que ses chemins d'erreur sont testés par l'API (PrivateNoteIsolationTest), pas
unitairement ; `scheduling` concentre les règles de calendrier encore partiellement couvertes.

## Techniques appliquées

Transitions d'état (table complète 6 × 6 des rendez-vous, 6 × 6 des dossiers de vérification,
cycle de vie des incidents), valeurs limites (préavis 11 h 59 / 12 h 00, fenêtre d'annulation
23 h 59 / 24 h 00, 3e / 4e report, effectifs 0/1/4/5/6 du masquage), partitions d'équivalence, et
Mockito pour isoler `BookingService` de ses neuf collaborateurs.

## Anomalies et corrections de conception de test

- **ANO-03 (corrigée)** — détectée en démarrant l'infrastructure : l'API ne démarrait pas avec l'IA
  réelle. Test de confirmation TC-INT-IA-003 rouge puis vert.
- **ANO-05 (ouverte)** — interblocage intermittent entre analyses concurrentes et suppression
  (2 builds sur 3).
- **Correction d'un cas de test** : TC-UNIT-ADM-003 attendait le refus de OPEN → RESOLVED ; le code
  l'autorise et le BRIEF (§6.4) ordonne les états sans l'interdire. Le cas a été corrigé (avancer
  est permis, revenir en arrière jamais) plutôt que de déclarer une fausse anomalie.
