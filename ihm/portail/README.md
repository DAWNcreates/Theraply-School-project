# Portail Theraply

Une seule adresse pour les trois pièces du travail d’IHM, dans l’ordre de la démarche :

| # | Pièce | Adresse | Source |
|---|---|---|---|
| 1 | Analyse des tâches (graphe UML) | `/graphe/` | `ihm/analyse-des-taches/` |
| 2 | Storyboards | `/storyboards/` | `ihm/storyboards/` |
| 3 | Maquette interactive | `/maquette/` | `ihm/maquette/dist/frontend/browser/` |

La page d’accueil présente les trois pièces ; chacune s’ouvre dans un nouvel onglet.

## Lancer

Double-cliquer **`lancer-portail.cmd`** : le serveur démarre et le navigateur s’ouvre sur
<http://localhost:4100>. Ou, depuis la racine du dépôt :

```bash
node ihm/portail/serve.mjs          # http://localhost:4100
PORT=4200 node ihm/portail/serve.mjs  # si le port 4100 est pris
```

Prérequis : Node.js 22 ou plus récent. Une connexion Internet est utile (polices et
bibliothèques du graphe chargées depuis leurs CDN).

La maquette est servie depuis sa version construite. Après une modification de la maquette, la
reconstruire : `cd ihm/maquette && npm run build` (le lanceur le fait tout seul la première fois).

## Fichiers

- `index.html`, `style.css`, `app.js` — la page d’accueil
- `apercus/` — captures des pièces (graphe et storyboard 3) prises sur le portail lui-même
- `serve.mjs` — petit serveur sans dépendance ; il sert aussi les aperçus de la maquette
  (`ihm/maquette/docs/apercus`) sous `/maquette-apercus/`
- `lancer-portail.cmd` — lanceur Windows
