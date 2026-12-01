# Theraply — travail d’IHM

Les trois pièces de la démarche, dans l’ordre, et le portail qui les ouvre ensemble.

| Dossier | Contenu |
|---|---|
| `analyse-des-taches/` | Le graphe UML des tâches du patient et du thérapeute (source : `tasks.txt`, rebâtir avec `python build_tasks.py`) |
| `storyboards/` | Les quatre storyboards et leurs trois personas (`index.html` s’ouvre sans serveur ; exports dans `export/`) |
| `maquette/` | La maquette interactive (Angular) des espaces patient et thérapeute, avec ses notes de conception |
| `portail/` | La page d’accueil qui réunit les trois pièces |

## Tout ouvrir

Double-cliquer `portail/lancer-portail.cmd`, ou depuis la racine du dépôt :

```bash
node ihm/portail/serve.mjs     # http://localhost:4100
```
