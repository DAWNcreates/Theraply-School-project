# Storyboards Theraply

Quatre storyboards, trois personas, dans le thème lavande du rapport. Chaque storyboard montre six
moments du parcours : la scène, l'écran de l'application, ce que la personne dit ou pense, et son
ressenti. Une courbe résume les ressentis, et le bas de page donne son retour.

| # | Storyboard | Persona |
|---|---|---|
| 1 | [Youssef rejoint Theraply](01-youssef-inscription.html) | Psychologue jeune diplômé : compte, profil, justificatifs, vérification, agenda |
| 2 | [Youssef et sa première patiente](02-youssef-premier-patient.html) | Le même : réservation, dossier, séance vidéo, note privée, fiche, suivi |
| 3 | [Lina apprend à apprivoiser son anxiété](03-lina-anxiete.html) | Étudiante de 18 ans : questionnaire, matching, séance, journal, assistant IA |
| 4 | [Habib traverse son deuil](04-habib-deuil.html) | Retraité de 72 ans, veuf : inscription accompagnée, séance audio, agent de sécurité |

## Ouvrir

Double-cliquer [index.html](index.html) : aucun serveur n'est nécessaire.

Les exports sont dans `export/` : une image PNG haute définition et un PDF d'une page par
storyboard. Pour les régénérer après une modification :

```bash
node ihm/storyboards/export.mjs
```

## Partis pris

- **Parcours idéal** : l'application telle qu'elle est conçue, sans les anomalies relevées par la
  campagne de test.
- **Lina a 18 ans** : l'application est réservée aux personnes majeures (politique d'âge N10).
- **Écrans dessinés, en français**, dans le style de l'application ; personas, noms et données fictifs.
- Les fonctions montrées existent dans l'application : inscription avec vérification du téléphone,
  justificatifs et vérification des thérapeutes, disponibilités, matching expliqué, consentement,
  séances vidéo et audio, notes privées, fiches d'exercice, journal privé partagé entrée par entrée,
  humeur, assistant IA avec consentement, agent de sécurité qui affiche les numéros d'aide et
  prévient le thérapeute.

## Fichiers

- `assets/style.css` — mise en page et thème
- `assets/draw.js` — personnages, décors, appareils et écrans
- `assets/boards.js` — le contenu des quatre storyboards
- `export.mjs` — génération des PNG et PDF (utilise le Playwright de `tests/e2e`)
