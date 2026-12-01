# Phase 7 — Tests non fonctionnels (JMeter, OWASP ZAP, SonarQube)

> Date : 2026-10-18 · Cible : stack de test locale (API :18080, front :14200). Outils en conteneurs
> épinglés : JMeter 5.6.3, OWASP ZAP 2.16.1, SonarQube Community 26.9, SonarScanner CLI 12.2.

## Performance (JMeter)

Plans générés (`tests/performance/build-plans.mjs`), données préparées par
`tests/performance/prepare.mjs` (comptes fictifs), exécution `tests/performance/run.sh <plan>`,
tableaux de bord HTML dans `tests/performance/resultats/<plan>/dashboard/`.

| Cas | Profil | Résultat | Mesures |
|---|---|---|---|
| TC-PERF-001 Connexion | 20 VU, 3 min | **Passé** (avec réserve) | p95 des connexions réussies 108 ms ; 0 erreur serveur ; 1 303 refus 429 du limiteur par IP (charge issue d'une seule IP) |
| TC-PERF-002 Découverte + matching | paliers 10/25/50 | **Passé** | 0 % d'erreur ; GET /therapists p95 300 ms ; POST /matching/runs p95 480 ms |
| TC-PERF-003 Réservation concurrente | 50 patients, 10 créneaux | **Échoué** (ANO-11) | 3 × 201, 26 × 500, 21 × 401 au lieu de 10 × 201 / 40 × 409 ; aucune double réservation |
| TC-PERF-004 Tableau de bord | 15 VU, 5 min | **Échoué** (ANO-12, mineure) | 0 erreur, p95 20 ms, mais p95 en hausse continue 17 → 23 ms (+35 %) |
| TC-PERF-005 Question à l'IA | 3 VU × 5 | **Bloqué** | réponses = refus sûr (modèle indisponible) : temps du LLM non mesurable |

Découverte majeure : **ANO-11**, interblocage du pool de connexions. Une connexion (ou une
réservation) tient une connexion et en demande une seconde pour l'audit (REQUIRES_NEW) ; dix
requêtes simultanées suffisent à geler l'API 30 s. Reproduit hors JMeter (50 connexions
réellement concurrentes : 46 × 500).

## Sécurité (OWASP ZAP, instance locale uniquement)

| Cas | Scan | Résultat |
|---|---|---|
| TC-SEC-001 | baseline du front | **Échoué** : 2 risques moyens (CSP absente, anti-clickjacking absent) + 5 faibles — ANO-13 |
| TC-SEC-002 | API depuis OpenAPI, authentifié patient puis admin | **Passé** : seule alerte moyenne (« Buffer Overflow ») vérifiée faux positif ; faibles : 500 sur paramètre sans nom (ANO-14) |
| TC-SEC-003 | journaux après campagnes | **Échoué** : 2 adresses e-mail (comptes de démo) dans une ligne de l'amorçage — ANO-15 |

## Qualité (SonarQube)

| Cas | Résultat |
|---|---|
| TC-QUAL-001 backend | **Quality Gate passée** (première analyse, conditions « nouveau code » vides). 28 158 lignes ; couverture lignes 85,5 %, branches 69,0 % ; duplication 0,2 % ; maintenabilité A ; fiabilité E (22 bugs) ; sécurité E (3 vulnérabilités, dont 2 faux positifs et 1 choix documenté après triage) |
| TC-QUAL-002 front | **Quality Gate passée**. 17 845 lignes ; 0 vulnérabilité, 0 point sensible ; sécurité A, maintenabilité A, duplication 0 % ; fiabilité D (2 bugs : tri numérique sans fonction de comparaison dans admin/resources.ts, condition aux deux branches identiques dans shared/notifications.ts) |

Problèmes majeurs listés (non corrigés, conformément à la stratégie §5.7) : 6 traitements planifiés
appellent leur méthode `@Transactional` par `this` (règle S2229) — la transaction est ignorée en
production, chaque sauvegarde est validée isolément ; 84 appels transactionnels par `this`
(S6809) ; 7 déréférencements potentiellement nuls (S2259). Les branches de la couche service
(68,3 %) restent sous l'objectif indicatif de 70 %.

## Incident d'environnement

Pendant l'analyse du front, la VM Docker (6,7 Go) a saturé : l'analyseur TypeScript parcourt
`node_modules` (ENOMEM), puis le démon Docker a cessé de répondre. Docker Desktop a été redémarré ;
Kiwi et SmartTender sont repartis seuls, les stacks Theraply ont été relancées à la demande.
L'analyse du front se fait désormais sur une copie sans `node_modules` (`tests/quality/sonar.sh`).
