# Theraply — maquette interactive

Maquette haute fidélité de l’interface de **Theraply**, une plateforme de suivi psychologique en
ligne (espace patient et espace thérapeute). Elle a été réalisée dans le cadre du module
**Interface Homme-Machine** : la même application que le projet réel, retravaillée pour
l’ergonomie, et annotée pour expliquer chaque choix de conception.

- **Aucun serveur n’est nécessaire.** Un faux serveur, intégré à la page, répond aux écrans avec des
  données fictives.
- **Toutes les personnes, tous les textes et tous les numéros sont fictifs**, sauf les numéros
  d’urgence tunisiens (190, 198).
- L’interface est **entièrement en français** et utilisable au clavier.
- Les couleurs sont celles de la marque : la **lavande des storyboards** (`#7E57C2` et ses nuances,
  de `#FAF7FE` à `#2F2257`). Le rose est réservé à un seul sens : l’aide immédiate.

![Écran d’accueil du patient](docs/apercus/02-aujourdhui.png)

---

## 1. Lancer la maquette

Prérequis : [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
cd maquette
npm install      # une seule fois, environ une minute
npm start        # ouvre http://localhost:4300 dans le navigateur
```

Pour une version figée, sans serveur de développement :

```bash
npm run build    # produit dist/frontend/browser, à servir avec n’importe quel serveur statique
```

---

## 2. Entrer dans la démonstration

L’écran de connexion propose **quatre personnages**. Un clic sur une carte ouvre sa session.
Ce sont les personnages des storyboards du projet.

| Personnage | Rôle | Situation |
|---|---|---|
| **Lina Mansouri** | Patiente, 18 ans | Étudiante ; anxiété et sommeil difficile avant les examens. Suivie par Youssef. |
| **Habib Gharbi** | Patient, 72 ans | Veuf depuis quatre mois ; deuil. Suivi par Amel. |
| **Youssef Ben Salah** | Psychologue | Premier poste ; TCC, anxiété, sommeil. Cinq patients, dont un à surveiller. |
| **Amel Trabelsi** | Psychologue | Accompagnement du deuil et des personnes âgées. |

On peut aussi **créer un compte** (patient ou thérapeute) : n’importe quel mot de passe de 12
caractères convient. Ce qui est saisi est conservé tant que l’onglet reste ouvert ; un nouvel
onglet repart des données d’origine. Le lien « Recommencer la démonstration » (écran de connexion
ou palette de commandes) remet tout à zéro.

---

## 3. Les outils de lecture de la maquette

| Outil | Comment l’ouvrir | À quoi il sert |
|---|---|---|
| **Notes de conception** | Touche **N**, ou bouton « Notes » de l’en-tête | Des pastilles numérotées apparaissent sur l’écran. Chacune ouvre une fiche : les critères appliqués, l’interface **avant**, l’interface **après**, **pourquoi**, et, pour 49 d’entre elles, **perception et mémoire** (Gestalt, MCT, MLT). 94 notes au total. |
| **Fondements** | Bouton « Fondements » de l’en-tête, ou Ctrl + K « gestalt » | Une page de cours : le processeur humain animé, le système sensoriel, la MCT, la MLT et les lois de la Gestalt, chacun relié aux écrans qui l’appliquent. |
| **Palette de commandes** | **Ctrl + K**, ou la zone « Rechercher » | Aller à une page ou lancer une action en tapant quelques lettres (« resp » → respirer). |
| **Confort de lecture** | Bouton **Aa** de l’en-tête | Trois tailles de texte, thème clair / sombre / contrasté, animations réduites. |

![Le mode « Notes de conception »](docs/apercus/03-notes-de-conception.png)

Les critères cités dans les notes :

- **B&S** : critères ergonomiques de Bastien et Scapin (guidage, charge de travail, contrôle
  explicite, adaptabilité, gestion des erreurs, homogénéité, signifiance des codes, compatibilité).
- **Nielsen** : les dix heuristiques de Jakob Nielsen.
- **WCAG** : règles d’accessibilité du W3C (contraste, taille du texte, clavier, focus visible,
  animations, messages d’état).
- **Motion** : le rôle d’une animation (retour d’action, orientation, continuité).
- **Gestalt** : les lois de la perception des formes (proximité, similarité, région commune,
  continuité, clôture, destin commun, figure et fond).
- **Cognition** : le système sensoriel et cognitif — mémoire sensorielle, perception
  préattentive, mémoire de travail (MCT), mémoire à long terme (MLT), attention, loi de Fitts.
- **Éthique** : les exigences propres à une application de santé mentale.

---

## 4. Un parcours de démonstration (environ 10 minutes)

**Lina, patiente**
1. *Aujourd’hui* : la phrase de résumé, le compte à rebours de la séance, la liste « À faire ».
   Cliquer un visage pour noter son humeur.
2. *Respirer* (tuile ou Ctrl + K « respirer ») : l’exercice guidé démarre seul.
3. *Comment je vais* : bouger le curseur d’humeur et regarder le visage changer ; enregistrer.
4. *Journal* : touche **E**, cliquer une amorce, choisir une humeur, garder l’entrée ; puis la
   partager avec Youssef et lire ce que la fenêtre garantit.
5. *Objectifs* : cocher un petit pas ; cliquer « Objectif atteint » (seule célébration de
   l’application).
6. *Messages* : écrire à Youssef — il « écrit… » puis répond, et l’accusé de lecture apparaît.
7. *Assistant* : cliquer une question proposée ; la réponse s’écrit et cite les entrées du journal.
   Écrire « je n’ai plus envie de vivre » montre le comportement de sécurité.
8. *Rendez-vous* : « Prendre rendez-vous » — format, jour, heure, récapitulatif.

**Youssef, thérapeute**
1. *Tableau de bord* : l’horloge de la journée, les signaux d’attention (Karim).
2. *Patients → Karim* : les accès barrés, l’onglet « Fiches » verrouillé et son explication.
3. *Séances* : ouvrir la salle de Karim (sa séance est programmée dix minutes après l’ouverture
   de la démonstration), écrire dans le bloc-notes, terminer ; le compte rendu oppose le
   **résumé** (lu par le patient) et la **note privée** (jamais lue).
4. *Agenda* : la semaine, les demandes de Sami à accepter.
5. *Disponibilités* : **cliquer-glisser** dans une colonne pour créer une plage, observer le
   compteur de créneaux et la barre « Modifications non enregistrées ».
6. *Notes privées* : réviser une note, puis ouvrir l’historique (différences mot à mot).

**Habib** : activer le texte agrandi (Aa) — l’ensemble de l’interface s’adapte.

**Fondements** : bouton de l’en-tête. Choisir un scénario puis « Lecture » : le schéma suit le geste de l’écran au clic. Plus bas, basculer « Avec regroupement » pour voir la MCT se libérer.

---

## 5. Ce qui a changé par rapport à l’interface d’origine

| Domaine | Interface d’origine | Maquette |
|---|---|---|
| Langue | Anglais, codes techniques visibles (`MOOD`, `PENDING`) | Français partout, vocabulaire de l’utilisateur |
| Patients côté thérapeute | « Patient 3F2A » | Prénom et portrait (reconnaître plutôt que se souvenir) |
| Formulaires longs | Un seul écran | Étapes avec progression (inscription, accueil, fiches) |
| Erreurs | Message général après envoi | Prévention en direct, message à côté du champ |
| Données de santé | Interrupteurs techniques | Chaque accès expliqué, et ce qui n’est jamais visible |
| Aide en cas de crise | Dernier lien du menu | Bouton permanent, touche H, grandes cibles d’appel |
| Agenda, disponibilités | Listes et formulaires | Semaine visuelle, manipulation directe |
| Retour d’action | Messages éphémères | Animations porteuses de sens, résumés en phrases |
| Accessibilité | Aucun réglage | Taille du texte, thèmes, animations réduites, clavier |

Le détail, écran par écran, est dans le mode **Notes de conception**.

---

## 6. Le mouvement, et ses limites

Chaque animation a une fonction : **orienter** (l’indicateur de navigation glisse vers la page
active), **relier** (transitions entre les pages), **confirmer** (une coche se dessine), **rendre
une grandeur sensible** (courbes qui se tracent, compteurs qui défilent) ou **guider** (la
respiration). Avec « Animations réduites » — réglage automatique si le système le demande — tout
reste utilisable : seules les transitions décoratives disparaissent, le guidage passe par le texte.

---

## 7. Perception et mémoire : ce que la conception doit à la psychologie cognitive

La page **Fondements** de la maquette développe ces idées avec des démonstrations interactives ;
en voici l’essentiel.

### Le processeur humain (Card, Moran et Newell, 1983)

L’utilisateur est décrit comme trois processeurs reliés à des mémoires. L’information va de
l’écran aux **mémoires sensorielles** (visuelle ≈ 200 ms, auditive ≈ 1,5 s), est reconnue par le
**processeur perceptif** (≈ 100 ms), arrive en **mémoire de travail**, est confrontée à la
**mémoire à long terme**, traitée par le **processeur cognitif** (≈ 70 ms), puis traduite en geste
par le **processeur moteur** (≈ 70 ms). La page en propose une version animée : on y suit le geste
de Lina, de Youssef ou de Habib, étape par étape.

### Système sensoriel : ce qui est vu avant d’être lu

- La couleur, la taille et le mouvement sont perçus **sans recherche** (perception préattentive).
  Dans une interface lavande, le **rose** n’est utilisé que pour l’aide immédiate : il ressort sans
  qu’on le cherche.
- **La couleur n’est jamais seule** : chaque état est aussi écrit, pour les personnes qui ne
  distinguent pas toutes les couleurs.
- **Le mouvement capte l’attention**, il est donc rare et toujours signifiant ; il peut être réduit.
- **Taille du texte et contraste réglables** : la mémoire sensorielle ne retient que ce qui est net.

### Mémoire de travail (MCT) : petite, fragile, saturée par le stress

Environ **7 ± 2 éléments** (Miller, 1956), plutôt 3 à 4 morceaux sans répétition, effacés en
quelques secondes. Une personne anxieuse en dispose encore moins. La maquette retient donc à sa
place :

| Ce que l’interface garde visible | Écran |
|---|---|
| Le récapitulatif pendant la réservation | Rendez-vous |
| La liste « À faire » (une mémoire externe) | Aujourd’hui |
| Une question à la fois | Fiches |
| Les règles du mot de passe pendant la frappe | Création de compte |
| Le code en six cases (le « chunking » rendu visible) | Mon compte |
| Le brouillon de séance qui préremplit le résumé | Séances (thérapeute) |
| Le nombre de créneaux recalculé en direct | Disponibilités (thérapeute) |

### Mémoire à long terme (MLT) : reconnaître plutôt que rappeler

- On entre dans la maquette en **reconnaissant un visage**, pas en rappelant un identifiant.
- Le thérapeute voit des **prénoms et des portraits**, pas « Patient 3F2A » à mémoriser.
- Les écrans reprennent des **modèles mentaux** déjà connus : l’agenda en semaine, le rendez-vous
  en billet, le journal en feuille lignée.
- La **cohérence** (mêmes composants partout) transforme l’apprentissage d’un écran en automatisme
  utilisable sur tous les autres.

### Les lois de la Gestalt

| Loi | Où dans la maquette |
|---|---|
| **Proximité** — ce qui est proche forme un groupe | La navigation en quatre groupes, sans trait ; les messages consécutifs serrés |
| **Similarité** — ce qui se ressemble va ensemble | Les accès partagés : même forme, la couleur dit l’état |
| **Région commune** — même cadre, même ensemble | Une carte par objectif, avec ses petits pas |
| **Continuité** — l’œil suit les lignes | La frise du journal ; la grille des notifications |
| **Clôture** — la forme incomplète est complétée | Les anneaux de progression ; les étoiles à moitié remplies |
| **Destin commun** — ce qui bouge ensemble est un tout | Les barres d’humeur qui poussent ensemble ; le fil des émotions |
| **Figure et fond** — une figure nette sur un fond qui recule | Les fenêtres sur page floutée ; le carnet sombre des notes privées |

À l’inverse, la loi de similarité est **volontairement contredite** quand deux choses ne doivent
jamais être confondues : le résumé lu par le patient et la note privée du thérapeute ne se
ressemblent en rien (clair contre sombre, œil contre cadenas).

---

## 8. Organisation du code

```
maquette/
├── src/app/core/mock/     faux serveur : données fictives (data.ts) et routes (backend.ts)
├── src/app/core/notes.ts  les 94 notes de conception
├── src/app/ui/            composants communs : boutons, cartes, champs, graphiques,
│                          visage d’humeur, respiration, portraits, palette, notes
├── src/app/layout/        la coque : navigation, en-tête, réglages de confort
└── src/app/features/      les écrans : auth, patient, therapist, shared
```

La maquette part d’une copie du front-end du projet (Angular 22). Le front-end et le back-end
d’origine n’ont pas été modifiés : seul le transport des données a été remplacé par le faux serveur.

---

## 9. Aperçus

| | |
|---|---|
| ![Connexion par personnage](docs/apercus/01-connexion.png) Connexion par personnage | ![Bilan du jour](docs/apercus/04-bilan.png) Bilan du jour et visage d’humeur |
| ![Journal](docs/apercus/05-journal.png) Journal : l’éditeur et ses amorces | ![Réservation](docs/apercus/06-reservation.png) Réserver en trois gestes |
| ![Tendances](docs/apercus/07-tendances.png) Tendances : courbe et fil des émotions | ![Assistant](docs/apercus/08-assistant.png) Assistant : réponse et sources |
| ![Tableau de bord](docs/apercus/09-tableau-de-bord.png) Tableau de bord du thérapeute | ![Dossier patient](docs/apercus/10-dossier-patient.png) Dossier : accès partagés et signaux |
| ![Agenda](docs/apercus/11-agenda.png) Agenda de la semaine | ![Salle](docs/apercus/12-salle.png) Salle de consultation |
| ![Compte rendu](docs/apercus/13-compte-rendu.png) Résumé visible et note privée | ![Disponibilités](docs/apercus/14-disponibilites.png) Disponibilités dessinées |
| ![Thème sombre](docs/apercus/15-theme-sombre.png) Thème sombre | ![Fondements](docs/apercus/16-fondements.png) Fondements : le processeur humain |
| ![Notes de conception](docs/apercus/17-note-perception.png) Une note avec « Perception et mémoire » | ![Lois de la Gestalt](docs/apercus/18-gestalt.png) Les lois de la Gestalt |
