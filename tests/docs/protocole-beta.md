# Protocole de test bêta — Theraply (TC-ACC-NF-012)

> Brouillon à valider par l'équipe produit. Aucune donnée réelle de patient : les participants
> jouent des rôles avec des données fictives fournies.

## Objectif

Vérifier, avec des utilisateurs pilotes dans un environnement proche de la production, que les
parcours patient, thérapeute et administrateur sont compréhensibles et utilisables de bout en
bout, et recueillir les irritants avant l'ouverture.

## Participants

| Rôle | Nombre | Profil |
|---|---|---|
| Patients (rôle joué) | 6 | 3 francophones, 3 anglophones ; âges variés ; aucune formation préalable |
| Thérapeutes | 3 | Praticiens ou étudiants en psychologie clinique |
| Administrateur | 1 | Membre de l'équipe support |

Recrutement volontaire, consentement écrit à l'étude d'usage, droit de retrait à tout moment.
Les participants ne saisissent **aucune information personnelle réelle**.

## Environnement

- Instance « prod-like » dédiée : profil `prod` (aucun adaptateur factice, clé JWT stable,
  ressources de crise vérifiées), IA réelle (Ollama Cloud), base vierge, HTTPS.
- Comptes préparés à l'avance ; jeu de données fictif fourni (scénarios écrits).
- Prérequis d'entrée : anomalies bloquantes de la campagne corrigées (ANO-06, ANO-11) et
  majeures du parcours patient (ANO-07, ANO-10).

## Tâches (2 semaines, 3 séances de 30 min par participant)

1. Patient : inscription, onboarding, matching, choix du thérapeute, réservation.
2. Patient et thérapeute : séance vidéo, messagerie, partage d'une entrée de journal.
3. Thérapeute : wrap-up, note privée, fiche de travail ; patient : fiche, question à l'assistant.
4. Administrateur : vérification d'un thérapeute, traitement d'un incident de sécurité fictif.

## Mesures et critères de sortie

| Mesure | Recueil | Critère de sortie |
|---|---|---|
| Taux de réussite des tâches sans aide | observation | ≥ 85 % |
| Temps par tâche | journal de séance | médiane ≤ 3 min (tâches 1 et 4) |
| SUS (System Usability Scale) | questionnaire après la dernière séance | score moyen ≥ 70 |
| Anomalies | formulaire + Kiwi TCMS | aucune bloquante ouverte ; majeures traitées ou acceptées |
| Ressenti sur l'IA (ton, clarté de l'avertissement) | entretien de 10 min | aucune réponse jugée blessante ou trompeuse |

## Recueil et suivi

Chaque anomalie est saisie dans Kiwi TCMS (produit Theraply, build bêta) et liée au cas concerné ;
une synthèse est rédigée en fin de bêta avec la décision go / no-go.
