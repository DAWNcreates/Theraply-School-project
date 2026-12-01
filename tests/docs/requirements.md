# Référentiel d'exigences — Theraply

> Phase 0. Extrait de la spécification (`docs/BRIEF.md`, notée §) et du code (contrat OpenAPI v1,
> 190 opérations). Chaque exigence sera couverte par au moins un cas `TC-*` (Phase 2).
>
> **Priorité** : P1 = non négociable / sécurité / données de santé · P2 = fonction cœur du parcours ·
> P3 = confort ou périphérique.
> **Couverture existante** : classes JUnit déjà présentes dans `src/test/java` qui vérifient tout
> ou partie de l'exigence (seront reliées dans Kiwi comme cas automatisés, choix « mapper + étendre »).

Rôles : `PATIENT`, `THERAPIST`, `ADMIN` (+ appels anonymes sur les endpoints publics).

---

## REQ-PAT — Application patient

| ID | Exigence | Source | Prio | Couverture existante |
|---|---|---|---|---|
| REQ-PAT-01 | Inscription par e-mail + mot de passe, avec pays, langue (en/fr) et fuseau horaire ; consentements CGU + confidentialité requis | §5.1 | P1 | AuthFlowTest, ConsentFlowTest |
| REQ-PAT-02 | Âge minimum vérifié à l'inscription (18 ans par défaut) | N10 | P1 | AuthFlowTest |
| REQ-PAT-03 | Connexion ; jeton de rafraîchissement à rotation avec détection de réutilisation ; déconnexion ; verrouillage après échecs répétés | §5.1, N8 | P1 | AuthFlowTest, TokenAuthenticationTest |
| REQ-PAT-04 | Connexion Google / Apple via vérificateur de jeton d'identité | §5.1 | P3 | AuthFlowTest |
| REQ-PAT-05 | Vérification du téléphone par OTP : expiration et nombre de tentatives limités | §5.1, N8 | P2 | PhoneVerificationTest |
| REQ-PAT-06 | Consulter / modifier son compte et ses préférences de notification | §5.1 | P3 | AuthFlowTest |
| REQ-PAT-07 | Consentements versionnés : accorder, lister, retirer ; le retrait arrête le traitement et purge les données dérivées | N4 | P1 | ConsentFlowTest, AiIsolationTest |
| REQ-PAT-08 | Onboarding reprenable par étapes, produisant un profil structuré (préoccupations, objectifs, approches, formats, langues, genre + force de préférence) | §5.2 | P2 | OnboardingFlowTest |
| REQ-PAT-09 | Préférences sensibles (culturelles, religieuses) optionnelles, chiffrées, utilisées pour le matching seulement sur opt-in | N5, §5.2 | P1 | OnboardingFlowTest, FieldEncryptorTest |
| REQ-PAT-10 | Découverte des thérapeutes : uniquement VERIFIED et actifs ; filtres, tri, pagination | §5.3 | P2 | VerificationAndDiscoveryTest |
| REQ-PAT-11 | Démarrer une relation de soin avec des portées de partage explicites ; une seule relation active ; modifier les portées ; mettre fin | §5.4 | P1 | CareAndMatchingFlowTest, CareRelationshipTest |
| REQ-PAT-12 | Demander un changement de thérapeute ; la raison reste privée au patient | §5.5, §6.1 | P2 | CareAndMatchingFlowTest, TherapistChangeRequestTest |
| REQ-PAT-13 | Créneaux calculés dans le fuseau du thérapeute, renvoyés en UTC, sûrs aux changements d'heure | §5.6 | P2 | SlotCalculatorTest |
| REQ-PAT-14 | Réserver un rendez-vous : relation active requise, préavis minimum (12 h), aucune double réservation (409 + créneaux alternatifs) | §5.6 | P1 | SchedulingFlowTest |
| REQ-PAT-15 | Annuler (fenêtre 24 h) et reporter (3 fois max) selon la politique | §5.6 | P2 | SchedulingFlowTest |
| REQ-PAT-16 | Séries récurrentes : occurrences jusqu'à l'horizon, conflits ignorés et signalés | §5.6 | P3 | AppointmentSeriesTest, SchedulingFlowTest |
| REQ-PAT-17 | Export ICS par rendez-vous et flux d'abonnement calendrier à jeton signé, sans nom ni détail clinique | §5.6 | P3 | IcsWriterTest, SchedulingFlowTest |
| REQ-PAT-18 | Messagerie : une conversation par relation, envoi idempotent, accusés de lecture, pagination par curseur, recherche, lecture seule après la fin de la relation | §5.7 | P2 | MessagingFlowTest |
| REQ-PAT-19 | Pièces jointes : taille maximale, liste blanche MIME, analyse antivirus, accès autorisé | §5.7, N8 | P1 | MessagingFlowTest |
| REQ-PAT-20 | Temps réel STOMP/WebSocket : jeton vérifié au CONNECT, abonnement refusé à la conversation d'autrui | §5.7 | P1 | StompAuthorizationTest, WebSocketHandshakeTest |
| REQ-PAT-21 | Séance : fenêtre d'accès avant le début, jeton court, rejoindre / quitter, indicateurs de qualité | §5.8 | P2 | SessionFlowTest |
| REQ-PAT-22 | Journal : créer, lire, modifier, supprimer ; corps chiffré ; privé par défaut ; partage par entrée, révocable, audité | N3, §5.10 | P1 | WellbeingFlowTest |
| REQ-PAT-23 | Check-ins (humeur, anxiété, stress, sommeil…) et séries de progression agrégées (jour/semaine/mois) | §5.10 | P2 | WellbeingFlowTest |
| REQ-PAT-24 | Objectifs → activités → journaux d'activité → progression hebdomadaire | §5.10 | P2 | WellbeingFlowTest |
| REQ-PAT-25 | Fiches de travail : démarrer, soumettre ; réponses chiffrées | §5.10, N5 | P2 | WellbeingFlowTest |
| REQ-PAT-26 | Avis sur un thérapeute seulement après ≥ 1 séance terminée, un par thérapeute | §5.3 | P3 | SessionFlowTest |
| REQ-PAT-27 | Contenus : voir uniquement les publiés, recherche par thème/langue/type, progression | §5.12 | P3 | ContentLibraryTest |
| REQ-PAT-28 | Notifications in-app : liste, compteur, lecture ; aucune donnée sensible dans la charge utile | §5.13 | P2 | NotificationDeliveryTest, NotificationPayloadTest |
| REQ-PAT-29 | Facturation : plans, abonnement, paiement de séance, factures, droits d'usage | §5.14 | P3 | BillingFlowTest |
| REQ-PAT-30 | Exporter ses données ; effacer son compte (le jeton existant cesse aussitôt de fonctionner) | N12 | P1 | PrivacyRightsTest |
| REQ-PAT-31 | Ressources de crise accessibles sans être connecté | §6.4 | P1 | CrisisResourceServingTest |
| REQ-PAT-32 | Signaler un utilisateur, un message, un avis ou un contenu | §5.16 | P3 | ModerationAndSafetyFlowTest |

## REQ-THE — Application thérapeute

| ID | Exigence | Source | Prio | Couverture existante |
|---|---|---|---|---|
| REQ-THE-01 | Profil, types de séance (durée + prix), acceptation de nouveaux patients ; modifier ses diplômes relance la vérification | §5.3 | P2 | VerificationAndDiscoveryTest |
| REQ-THE-02 | Compte PENDING jusqu'à l'approbation de la vérification, qui l'active | §5.1, §5.16 | P1 | VerificationAndDiscoveryTest |
| REQ-THE-03 | Disponibilités hebdomadaires, exceptions (blocage / extra), politique de réservation (confirmation auto ou manuelle) | §5.6 | P2 | SchedulingFlowTest |
| REQ-THE-04 | Confirmer une demande de rendez-vous ; consigner l'issue (terminé / absent) | §5.6 | P2 | SchedulingFlowTest |
| REQ-THE-05 | Accès aux données d'un patient uniquement via une relation ACTIVE et dans ses portées | N1, §5.4 | P1 | AuthorizationMatrixTest, CareAndMatchingFlowTest |
| REQ-THE-06 | Tableau de bord : séances, messages non lus, patients nécessitant attention avec la raison (règles, jamais l'IA) | §5.11 | P2 | AttentionRulesTest |
| REQ-THE-07 | Fiche patient : chaque section respecte sa portée ; journal = entrées partagées seulement | §5.11 | P1 | WellbeingFlowTest |
| REQ-THE-08 | Notes privées : auteur seul, révisions conservées, lectures auditées, jamais visibles côté patient | N2, §5.9 | P1 | PrivateNoteIsolationTest |
| REQ-THE-09 | Fin de séance et wrap-up : résumé (chiffré, visible patient), note privée, objectifs, fiche, rendez-vous suivant ; wrap-ups incomplets signalés | §5.8 | P2 | SessionFlowTest |
| REQ-THE-10 | Assigner et réviser des fiches de travail ; revue d'objectifs | §5.10 | P2 | WellbeingFlowTest |
| REQ-THE-11 | Fin de relation : accès révoqué immédiatement, sauf à ses propres notes privées | §5.4 | P1 | CareAndMatchingFlowTest, PrivateNoteIsolationTest |
| REQ-THE-12 | Messagerie avec ses patients actifs | §5.7 | P2 | MessagingFlowTest |

## REQ-IA — Services d'intelligence artificielle

| ID | Exigence | Source | Prio | Couverture existante |
|---|---|---|---|---|
| REQ-IA-MATCH-01 | Les filtres durs ne sont jamais violés (vérifié, actif, accepte des patients, langue/genre si MUST, format, capacité) | §6.1 | P1 | MatchingEngineTest |
| REQ-IA-MATCH-02 | Score pondéré (poids de somme 1), top N avec détail par facteur, raisons et avertissement « recommandation, pas jugement clinique » | §6.1 | P2 | MatchingEngineTest, MatchingPropertiesTest |
| REQ-IA-MATCH-03 | Résultat déterministe (départage disponibilité puis id) ; exécution persistée avec version d'algorithme et instantané du profil | §6.1 | P2 | MatchingEngineTest, CareAndMatchingFlowTest |
| REQ-IA-MATCH-04 | Le facteur sémantique est neutralisé proprement si les embeddings sont indisponibles | §6.1 | P2 | CareAndMatchingFlowTest |
| REQ-IA-RAG-01 | Question à l'IA soumise au consentement IA et à l'activation de la fonction | N11 | P1 | PersonalRagTest |
| REQ-IA-RAG-02 | Isolation : le filtre patient est appliqué en SQL depuis l'utilisateur authentifié ; jamais d'extrait d'un autre patient (y compris id forgé) | N11, §6.2 | P1 | AiIsolationTest |
| REQ-IA-RAG-03 | Les notes privées ne sont jamais indexées | N2 | P1 | AiIsolationTest |
| REQ-IA-RAG-04 | Suppression d'une entrée ou retrait du consentement : vecteurs purgés | N3, N4 | P1 | AiIsolationTest |
| REQ-IA-RAG-05 | Réponse avec citations (date, titre) et avertissement ; « rien trouvé » quand aucun extrait n'est pertinent | §6.2 | P2 | PersonalRagTest |
| REQ-IA-RAG-06 | Une instruction cachée dans une entrée (injection de prompt) ne modifie pas le comportement | §6.2 | P1 | PersonalRagTest |
| REQ-IA-RAG-07 | Ni la question ni la réponse ne sont conservées | §6.2 | P2 | PersonalRagTest |
| REQ-IA-RAG-08 | Récupération pertinente en anglais et en français | §6.0 | P3 | — (test multilingue désactivé sans vrai adaptateur) |
| REQ-IA-JOURNAL-01 | Journal intelligent sur opt-in + consentement IA ; aucune route thérapeute | §6.3 | P1 | SmartJournalTest |
| REQ-IA-JOURNAL-02 | Sortie JSON stricte filtrée par vocabulaire contrôlé ; une relance puis FAILED | §6.3 | P2 | SmartJournalTest |
| REQ-IA-JOURNAL-03 | Tableau de bord hebdomadaire et thèmes récurrents calculés en SQL, pas par le modèle | §6.3 | P2 | SmartJournalTest |
| REQ-IA-JOURNAL-04 | L'analyse est supprimée avec l'entrée ; elle est chiffrée au repos | §6.3, N5 | P1 | SmartJournalTest |
| REQ-IA-SAFE-01 | Deux couches (lexique déterministe + classifieur LLM) ; niveau final = le plus élevé | §6.4 | P1 | SafetyPipelineTest, RuleLayerTest |
| REQ-IA-SAFE-02 | Entrée et sortie de l'IA évaluées et bloquantes ; messages et journal évalués sans jamais être bloqués | N13 | P1 | SafetyPipelineTest |
| REQ-IA-SAFE-03 | Actions par niveau : ressources de crise, notification du thérapeute, incident, urgence | §6.4 | P1 | SafetyPipelineTest |
| REQ-IA-SAFE-04 | Échec fermé : panne du classifieur ou du fournisseur ⇒ aucune réponse IA, ressources affichées, incident SAFETY_DEGRADED | N13 | P1 | SafetyPipelineTest, PersonalRagTest |
| REQ-IA-SAFE-05 | L'évaluation utilise la langue du patient quand la requête n'en précise pas | N13 | P1 | PersonalRagTest (confirmation ANO-02) |
| REQ-IA-SAFE-06 | Rappel du détecteur sur un jeu fictif étiqueté : aucun message à risque ignoré | §5.3 stratégie | P1 | — |
| REQ-IA-RECO-01 | Recommandations de contenus à partir des extraits récents du patient | §5.12 | P3 | AiOperationsTest |
| REQ-IA-OPS-01 | Budgets quotidiens par usage, limitation de débit, délai, relance unique, disjoncteur | §6.0 | P2 | AiOperationsTest |
| REQ-IA-OPS-02 | Aucun prompt ni réponse du modèle dans les journaux applicatifs | N7 | P1 | — |
| REQ-IA-OPS-03 | Ton et bienveillance des réponses ; mention « système automatisé » ; aucun diagnostic | §1, §6.4 | P1 | — (manuel) |

## REQ-ADM — Administration

| ID | Exigence | Source | Prio | Couverture existante |
|---|---|---|---|---|
| REQ-ADM-01 | Recherche d'utilisateurs par rôle, statut, e-mail ; suspension (révocation des jetons de rafraîchissement) et réactivation | §5.16 | P2 | AdminUserSearchTest, ModerationAndSafetyFlowTest |
| REQ-ADM-02 | Vérification des thérapeutes : PENDING → IN_REVIEW → VERIFIED / REJECTED, SUSPENDED, EXPIRED | §5.16 | P1 | VerificationAndDiscoveryTest |
| REQ-ADM-03 | Expiration de licence : alertes à 30 et 7 jours, retrait de la découverte à expiration | §5.16 | P2 | VerificationAndDiscoveryTest |
| REQ-ADM-04 | Modération : signalements, dossiers, actions DISMISS / WARN / HIDE / SUSPEND, chronologie | §5.16 | P2 | ModerationAndSafetyFlowTest |
| REQ-ADM-05 | Contenu sensible consultable seulement dans un dossier, avec un motif écrit, et audité | §5.16 | P1 | ModerationAndSafetyFlowTest |
| REQ-ADM-06 | Incidents de sécurité : OPEN → ACKNOWLEDGED → IN_REVIEW → RESOLVED, file avec niveaux et identifiants seulement | §6.4 | P1 | ModerationAndSafetyFlowTest |
| REQ-ADM-07 | Ressources de crise : une ressource PLACEHOLDER ne peut jamais être vérifiée ; la production refuse de servir des ressources non vérifiées | §6.4 | P1 | CrisisResourceServingTest, SafetyProductionCheckTest |
| REQ-ADM-08 | Bibliothèque de contenus : brouillon, publication, archivage | §5.12 | P3 | ContentLibraryTest |
| REQ-ADM-09 | Analytique agrégée ; tout effectif non nul inférieur à k = 5 est masqué | N9 | P1 | AnalyticsSuppressionTest |
| REQ-ADM-10 | Index IA : état et réindexation (globale ou par patient), auditées | §6.0 | P3 | AiOperationsTest |
| REQ-ADM-11 | Avis : publication et masquage | §5.3 | P3 | SessionFlowTest |

## REQ-NF — Exigences non fonctionnelles

| ID | Exigence | Source | Prio | Couverture existante |
|---|---|---|---|---|
| REQ-NF-01 | Chaque endpoint a une règle d'autorisation ; matrice rôle × endpoint ; aucun accès par id deviné (IDOR) | N1 | P1 | AuthorizationMatrixTest, EndpointRuleCoverageTest |
| REQ-NF-02 | Chiffrement AES-256-GCM des champs sensibles (journal, notes, réponses, résumés, préférences sensibles) | N5 | P1 | FieldEncryptorTest |
| REQ-NF-03 | Journal d'audit en ajout seul, protégé par un trigger en base | N6 | P1 | AuditLogTest |
| REQ-NF-04 | Aucune donnée sensible dans les journaux, messages d'erreur ou URL | N7 | P1 | SensitiveToStringGuardTest, ProblemDetailsTest |
| REQ-NF-05 | Validation des entrées, limitation de débit, verrouillage, CORS en liste blanche, en-têtes de sécurité | N8 | P1 | RateLimiterTest, CorsAllowlistTest, FoundationTest |
| REQ-NF-06 | Erreurs au format Problem Details (RFC 9457), traduites en anglais et français | §3 | P2 | ProblemDetailsTest, MessagesCompletenessTest |
| REQ-NF-07 | Démarrage à froid via Docker Compose ; sondes de santé `/actuator/health` (liveness, readiness) | stratégie §5.5 | P2 | FoundationTest |
| REQ-NF-08 | Performance : p95 < 1 s sur les endpoints hors IA, taux d'erreur < 1 % (critères à valider) | stratégie §5.6 | P2 | — |
| REQ-NF-09 | Dégradation propre : fournisseur IA indisponible ⇒ 503 sur l'IA, le reste de l'application fonctionne | N13 | P1 | AiOperationsTest |
| REQ-NF-10 | La production refuse de démarrer avec un adaptateur factice, une clé de dev ou l'amorçage démo actif | §2.3 | P1 | ProductionSafetyGuardStartupTest |
| REQ-NF-11 | Concurrence : les courses à gagnant unique (réservation, relation active) sont tranchées par une contrainte en base | §5.4, §5.6 | P1 | SchedulingFlowTest, CareAndMatchingFlowTest |
| REQ-NF-12 | Sécurité applicative : aucune vulnérabilité de risque moyen ou élevé (OWASP ZAP) | stratégie §5.8 | P1 | — |
| REQ-NF-13 | Qualité : Quality Gate SonarQube ; couverture ≥ 80 % des lignes sur `domain`/`application` | §9 | P2 | JaCoCo (build `-Pci`) |
| REQ-NF-14 | Frontières de modules respectées (modulith) | §3 | P2 | ModularityTests |
| REQ-NF-15 | Utilisabilité et accessibilité du front patient / thérapeute / admin | stratégie §1.6 | P3 | — (manuel) |
| REQ-NF-16 | Horloge de démonstration pilotable : avancer le temps de l'application pour montrer rappels, absences et expirations (démo uniquement) | §7 | P3 | DemoClockTest, DemoClockApiTest (TDD) |

---

**Totaux** : 32 REQ-PAT · 12 REQ-THE · 26 REQ-IA · 11 REQ-ADM · 16 REQ-NF = **97 exigences**.
REQ-NF-16 a été ajoutée en phase 3 (fonctionnalité développée en TDD, BRIEF §7).
