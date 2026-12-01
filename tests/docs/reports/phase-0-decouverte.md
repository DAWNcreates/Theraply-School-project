# Phase 0 — Découverte

> Date : 2026-10-18 · Aucun code de test écrit dans cette phase.
> Livrables : ce rapport + `tests/docs/requirements.md` (96 exigences).

## 1. Stack exacte

| Élément | Réalité du code |
|---|---|
| Backend | Java 25 (Temurin), Spring Boot 4.1.1, Spring Modulith (monolithe modulaire, 19 modules `com.theraply.*`), Maven (`./mvnw`) |
| Base de données | PostgreSQL 17 + pgvector, migrations Flyway (Hibernate en `validate`) |
| Sécurité | JWT (ressource OAuth2 Spring Security), `@PreAuthorize` sur chaque endpoint, STOMP/WebSocket pour le temps réel |
| Frontend | Angular 22 (`frontend/`), servi par nginx sur le port 4200 et relayant `/api` et `/ws` |
| Services IA | **En Java**, dans le module `ai` (pas de service Python). Chat : Ollama Cloud `gpt-oss:120b` ; embeddings : Ollama local `bge-m3` (1024 dim.) ; vecteurs dans pgvector |
| Contrat d'API | OpenAPI v1 (springdoc) : 164 chemins, **190 opérations**, 30 groupes ; Swagger UI sur `/swagger-ui.html` |
| Déploiement local | `docker compose` (profil `demo`) : `db`, `app` (8080), `web` (4200) |
| Gestion des tests | Kiwi TCMS 16.5 sur https://localhost:8444 (vide : aucun produit, plan ni cas) |

## 2. Inventaire

**Rôles** : `PATIENT`, `THERAPIST`, `ADMIN`, plus l'accès anonyme (inscription, connexion, référentiels,
ressources de crise, flux calendrier, webhooks de paiement, poignée de main WebSocket).

**Endpoints** (par groupe OpenAPI) : Authentification 5 · Utilisateur courant 9 · Mes données 3 ·
Profil patient 3 · Référentiels 2 · Découverte thérapeutes 2 · Profil thérapeute 5 · Avis 5 ·
Relations de soin 4 · Matching 6 · Disponibilités 8 · Rendez-vous 10 · Calendrier 3 · Messagerie 5 ·
Pièces jointes 3 · Séances 13 · Notes privées 5 · Bien-être 14 · Journal 9 · Fiches de travail 9 ·
Espace thérapeute 3 · Contenus 8 · Notifications 4 · Facturation 9 · IA 7 · Admin IA 3 ·
Sécurité (safety) 9 · Modération 7 · Admin utilisateurs 4 · Vérification thérapeutes 6 ·
Analytique 4 · Démo 3.

**Entités JPA (51)** : identity 6 · patients 1 · therapists 4 · care 1 · matching 1 · scheduling 6 ·
messaging 3 · sessions 4 · clinical 2 · wellbeing 11 · content 2 · notifications 2 · billing 3 ·
safety 3 · admin 5 · ai 2 (+ vecteurs `ai_chunk` et audit en `JdbcClient`).

**Parcours utilisateur cœur** (BRIEF §1) : inscription → onboarding → profil structuré → matching →
choix du thérapeute → réservation → séance → messagerie → journal + humeur → fiche assignée →
fiche soumise → revue de progression → RAG personnel / journal intelligent → séance suivante.
La couche de sécurité (safety) traverse tout le parcours.

**Services IA et interfaces**

| Service | Interface | Déclenchement |
|---|---|---|
| Matching | `POST /matching/runs` ; moteur déterministe + facteur sémantique (`EmbeddingPort`) | À la demande du patient |
| RAG personnel | `POST /ai/ask` ; `LlmPort` + `EmbeddingPort` + `VectorIndexPort` | À la demande, après consentement |
| Journal intelligent | `GET /ai/journal/*` ; analyse asynchrone de chaque entrée | Événement d'entrée créée/modifiée, sur opt-in |
| Agent de sécurité | `SafetyService` (appel interne, pas d'endpoint) : lexique + `RiskClassifier` LLM | Entrée/sortie IA (bloquant), messages et journal (non bloquant) |
| Recommandations | `GET /ai/content/recommendations` | À la demande |

## 3. Tests existants

`src/test/java` : **803 tests JUnit 5** dans 60 classes, tous verts au dernier build `-Pci verify`
(1 ignoré : le test de récupération multilingue, actif seulement avec un vrai adaptateur).
Intégration sur base réelle via **Testcontainers**, appels HTTP via **MockMvc**, couverture **JaCoCo**
(seuil 80 % sur `domain`/`application`, atteint). La plus grosse classe est la matrice
d'autorisation (`AuthorizationMatrixTest`, 271 cas : rôle × endpoint).

Ce qui n'existe pas encore : REST Assured, Playwright, JMeter, ZAP, SonarQube, Allure, GraphWalker,
Jenkins. L'ancien dossier de recette `tests/` (55 tests Node + cahier manuel) a été supprimé à ta
demande ; une sauvegarde zip est sur le Bureau.

Anomalies déjà connues, **corrigées** aujourd'hui (elles donneront des **tests de confirmation**) :
ANO-01 (un compte effacé pouvait encore écrire avec son jeton) et ANO-02 (l'IA évaluait le risque
avec le lexique anglais quand `language` était omis).

## 4. Proposition pour le Model-Based Testing (GraphWalker)

Flux retenu : **cycle de vie d'un rendez-vous**. Le code a une table de transitions explicite
(`AppointmentStatus`), donc le modèle peut être confronté à la réalité ligne par ligne.

Les états de la stratégie (`Disponible → Réservé → Confirmé → En cours → Terminé`) ne correspondent
pas au code : « Disponible » est un créneau, pas un rendez-vous, et « En cours » appartient à la
séance (`TherapySession`). Modèle proposé, fidèle au code :

```
            réserver (thérapeute en confirmation manuelle)
  [Créneau] ─────────────────────────────▶ REQUESTED ──confirmer──▶ CONFIRMED
      │                                      │   │                    │  │  │  │
      └── réserver (confirmation auto) ──────┼───┼────────────────────┘  │  │  │
                                             │   │                       │  │  │
                       annuler (≥ 24 h) ◀────┘   └─ reporter ─▶ RESCHEDULED ◀┘  │  │
                             │                     (crée un nouveau RDV,        │  │
                             ▼                      ≤ 3 reports)               │  │
                         CANCELLED ◀──────── annuler (≥ 24 h) ─────────────────┘  │
                                                                                  │
                          COMPLETED ◀── issue « terminé » ── CONFIRMED ── issue « absent » ──▶ NO_SHOW
```

| De | Vers | Action (API) | Garde |
|---|---|---|---|
| — | REQUESTED | `POST /appointments` | Relation ACTIVE, préavis ≥ 12 h, créneau libre, thérapeute en confirmation manuelle |
| — | CONFIRMED | `POST /appointments` | Idem, thérapeute en confirmation automatique |
| REQUESTED | CONFIRMED | `POST /appointments/{id}/confirm` | Thérapeute de ce rendez-vous |
| REQUESTED, CONFIRMED | CANCELLED | `POST /appointments/{id}/cancel` | Patient : ≥ 24 h avant ; thérapeute : toujours |
| REQUESTED, CONFIRMED | RESCHEDULED | `POST /appointments/{id}/reschedule` | Nouveau créneau libre, ≤ 3 reports |
| CONFIRMED | COMPLETED / NO_SHOW | `POST /appointments/{id}/outcome` | Après l'heure de début |

**Propriétés à vérifier** : les quatre états finaux (CANCELLED, COMPLETED, NO_SHOW, RESCHEDULED)
n'ont aucune transition sortante ; un créneau n'est jamais réservé deux fois (contrainte d'exclusion
en base) ; chaque état est atteignable. Les gardes temporelles (24 h, 12 h, « après le début »)
demandent de déplacer l'horloge : le profil `demo` n'a pas de `POST /demo/clock` (prévu par le BRIEF
mais non implémenté), donc les rendez-vous de test seront placés à des dates choisies en conséquence.

**À valider** : ce flux, ou plutôt celui de la séance (SCHEDULED → WAITING → IN_PROGRESS →
COMPLETED / MISSED / TECH_FAILURE), ou celui de la vérification des thérapeutes.

## 5. Écarts entre `TEST_STRATEGY.md` et le code, et ce que j'adapte

| # | Écart | Adaptation proposée |
|---|---|---|
| 1 | Pas de service IA en Python : tout est en Java (module `ai`) | pytest et pytest-cov sortent du périmètre ; les tests IA sont en JUnit + REST Assured |
| 2 | La stratégie interdit les mocks LLM, y compris en automatisé ; les 803 tests JUnit existants utilisent des adaptateurs factices **exprès** (marqueurs synthétiques pour provoquer pannes et réponses invalides) | Garder ces tests tels quels (« mapper + étendre ») et les classer « intégration avec IA factice » ; tous les **nouveaux** tests IA appellent les vraies API. **À confirmer.** |
| 3 | Sorties LLM non déterministes ; budget IA ≤ 5 $ | Assertions sur la structure, l'isolation, le blocage et le rappel du détecteur, jamais sur le texte ; jeux de données petits ; marqueurs du lexique déterministe pour les cas de sécurité |
| 4 | Le BRIEF (§7) exige une démo « sans clé d'API » ; ta décision d'aujourd'hui impose l'IA réelle | La démo exige maintenant une clé Ollama Cloud ; noté comme décision du propriétaire |
| 5 | Le BRIEF cite en/fr/ar ; le projet a retenu **en + fr** seulement | Jeux de test en anglais et en français |
| 6 | Les états MBT de la stratégie ne correspondent pas au code | Modèle §4 ci-dessus, fidèle à `AppointmentStatus` |
| 7 | Le front n'a **aucun** `data-testid` (0 occurrence) | Ajouts de testabilité autorisés par la règle 3 ; listés au fur et à mesure en Phase 6 |
| 8 | Les tests HTTP existants utilisent MockMvc, pas REST Assured | REST Assured ajouté en Phase 1 pour les nouveaux tests d'API contre l'instance déployée |
| 9 | Arborescence §11 : `tests/backend/` | Les tests Java restent dans `src/test/java` (convention Maven, et Testcontainers y est déjà configuré) ; le reste suit `tests/` |
| 10 | Conflits de ports : 8080 = API Theraply (Jenkins par défaut), 9000 = MinIO d'un autre projet (SonarQube par défaut), 80/443 = Apache de XAMPP | Jenkins sur 8090, SonarQube sur 9002 dans `infra/docker-compose.test.yml` |
| 11 | Mémoire : 13,8 Go, dont ~0,4 Go libre avec les conteneurs actuels (autre projet SmartTender, Kiwi, Theraply) | Profils compose lancés un par un ; arrêter SmartTender pendant les campagnes |
| 12 | Clé Ollama Cloud actuellement **refusée** (HTTP 401) | Bloque toute exécution IA réelle (Phases 4 à 7) tant qu'une clé valide n'est pas dans `.env` |
| 13 | Le BRIEF prévoit `POST /demo/clock` ; absent du code | Contourné par le choix des dates (§4) ; une horloge pilotable serait un ajout de testabilité à valider |

## 6. Questions pour validation

1. Le flux MBT du §4 (rendez-vous, fidèle au code) te convient-il ?
2. Écart n°2 : garder les tests JUnit existants avec IA factice, et n'utiliser l'IA réelle que dans
   les nouveaux tests ?
3. Les 96 exigences de `requirements.md` sont-elles complètes, ou faut-il en ajouter / retirer ?
