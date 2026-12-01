# Présentation animée de la campagne de test

Une présentation web animée (mode clair) qui raconte la campagne de bout en bout : les 11 phases
et leurs livrables, niveaux, types de test, outils, résultats, tests échoués, captures, anomalies et
verdict. Le serveur sert aussi les rapports (Allure, Playwright, JMeter, ZAP, JaCoCo) et la page de
démo en direct.

## Lancer

Double-cliquer `lancer-demo.cmd`, ou :

```bash
node tests/demo/serve.mjs          # ouvre http://localhost:5050
```

Le petit serveur est nécessaire : les rapports (Allure surtout) ne s'ouvrent qu'en HTTP, et
`http://localhost:5050/status` indique quels outils sont en ligne (les pastilles de la page de démo en
direct le reprennent). Pour que tout fonctionne, démarrer avant la démo :

| Outil | Commande |
|---|---|
| Stack de test (API, front) | `docker compose -f tests/infra/docker-compose.test.yml --env-file .env --profile app up -d` |
| Kiwi TCMS | déjà lancé (https://localhost:8444) |
| Jenkins | `… --profile ci up -d` |
| SonarQube | `… --profile quality up -d` (≈ 2 Go de mémoire) |
| Rapport Allure | `tests/reporting/report.sh` |

## Pendant la présentation

14 diapositives en mode clair, en français, pour 10 à 15 minutes. La page s'adapte à toute taille de fenêtre.

| Touche | Action |
|---|---|
| `→` `Espace` `Entrée` `Page suivante` | diapositive suivante (fonctionne avec une télécommande) |
| `←` `Page précédente` | diapositive précédente |
| `M` | sommaire : aller directement à une diapositive |
| `L` | démo en direct (page `live.html`) |
| `F` | plein écran |
| `Début` / `Fin` | première / dernière diapositive |
| `Échap` | fermer une fiche, une capture agrandie ou le sommaire |

Diapositive 3 (la démarche) : cliquer une phase ouvre sa fiche et ses livrables ; `←` `→` passent
à la phase suivante, `Échap` ferme. Diapositive 10 : une capture réelle annotée (Kiwi). Diapositive 11 :
12 captures annotées ; cliquer une capture l'ouvre en grand, `←` `→` passent à la suivante, `Échap` ferme.

## Démo en direct

`http://localhost:5050/live.html` (bouton ▶ de la barre, touche `L`, ou bouton de la dernière
diapositive) : cinq tests, cinq outils — JUnit, REST Assured, Playwright, JMeter, OWASP ZAP — et un
test manuel dans Kiwi, lancés devant le jury, sortie affichée en direct et verdict en une phrase.
Mode d'emploi, ordre conseillé et plan B : [DEMO-LIVE.md](DEMO-LIVE.md).
