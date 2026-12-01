/**
 * Notes de conception : pourquoi chaque écran est ce qu'il est.
 *
 * <p>Chaque élément annoté porte un attribut `data-note="…"` ; ce registre donne, pour chacun, les
 * critères ergonomiques appliqués, ce que faisait l'interface d'origine et ce qui a changé. Le mode
 * « Notes de conception » (bouton de l'en-tête, ou touche N) épingle ces notes sur l'écran.
 */

export type Criterion =
  | 'B&S · Guidage' | 'B&S · Charge de travail' | 'B&S · Contrôle explicite' | 'B&S · Adaptabilité' | 'B&S · Gestion des erreurs'
  | 'B&S · Homogénéité' | 'B&S · Signifiance des codes' | 'B&S · Compatibilité' | 'B&S · Groupement'
  | 'Nielsen 1 · Visibilité de l’état' | 'Nielsen 2 · Langage de l’utilisateur' | 'Nielsen 3 · Contrôle et liberté' | 'Nielsen 4 · Cohérence'
  | 'Nielsen 5 · Prévention des erreurs' | 'Nielsen 6 · Reconnaître plutôt que se souvenir' | 'Nielsen 7 · Flexibilité' | 'Nielsen 8 · Design minimaliste'
  | 'Nielsen 9 · Réparer les erreurs' | 'Nielsen 10 · Aide'
  | 'WCAG 1.4.3 · Contraste' | 'WCAG 1.4.4 · Taille du texte' | 'WCAG 2.1.1 · Clavier' | 'WCAG 2.3.3 · Animations' | 'WCAG 2.4.7 · Focus visible'
  | 'WCAG 2.5.5 · Taille des cibles' | 'WCAG 3.3.1 · Erreurs' | 'WCAG 4.1.3 · Messages d’état' | 'Motion · Feedback' | 'Motion · Orientation' | 'Motion · Continuité' | 'Éthique · Santé mentale'
  | 'Gestalt · Proximité' | 'Gestalt · Similarité' | 'Gestalt · Région commune' | 'Gestalt · Continuité' | 'Gestalt · Clôture'
  | 'Gestalt · Destin commun' | 'Gestalt · Figure-fond'
  | 'Cognition · Mémoire sensorielle' | 'Cognition · Perception préattentive' | 'Cognition · MCT' | 'Cognition · MLT'
  | 'Cognition · Charge cognitive' | 'Cognition · Attention' | 'Cognition · Loi de Fitts';

export interface DesignNote {
  title: string;
  criteria: Criterion[];
  before: string;
  after: string;
  why: string;
  /** Perception et mémoire : ce que le choix doit aux lois de la Gestalt et au modèle du processeur humain. */
  mind?: string;
}

export const NOTES: Record<string, DesignNote> = {
  // ---------------------------------------------------------------- shell
  'shell.nav': {
    title: 'Une navigation qui montre où l’on est',
    criteria: ['B&S · Guidage', 'Nielsen 1 · Visibilité de l’état', 'Motion · Orientation', 'Gestalt · Proximité', 'Cognition · MLT'],
    before: 'Une liste de liens en anglais ; l’élément actif changeait de couleur d’un coup.',
    after: 'Libellés en français, regroupés par usage (« Mon suivi », « Bien-être », « Réfléchir »). Un indicateur glisse jusqu’à la page active et des pastilles signalent ce qui attend (messages, fiche à rendre).',
    why: 'Le mouvement de l’indicateur relie l’ancienne et la nouvelle position : l’œil suit le changement au lieu de le chercher. Les pastilles évitent d’ouvrir chaque page pour savoir s’il y a du nouveau.',
    mind: 'Les liens sont rapprochés sous quatre intitulés : l’œil perçoit quatre blocs plutôt que quinze liens (proximité). Leur ordre ne change jamais : après quelques visites, la position de « Journal » est stockée en mémoire à long terme et le geste devient automatique.',
  },
  'shell.help': {
    title: 'L’aide immédiate, toujours à un clic',
    criteria: ['Éthique · Santé mentale', 'B&S · Guidage', 'Nielsen 10 · Aide', 'Cognition · Perception préattentive'],
    before: '« Get help now » était le dernier lien de la navigation, sous « Billing ».',
    after: 'Un bouton « Aide immédiate » permanent dans l’en-tête, qui respire doucement, et un raccourci clavier (touche H).',
    why: 'Dans une application de santé mentale, la personne qui a le plus besoin d’aide est aussi celle qui a le moins d’attention disponible : l’accès doit être visible sur chaque écran, sans le moindre défilement.',
    mind: 'Le rose n’apparaît nulle part ailleurs dans une interface lavande : il est détecté sans recherche, avant toute lecture (traitement préattentif, en moins de 250 ms). C’est pour cela qu’il est réservé à l’aide.',
  },
  'shell.prefs': {
    title: 'Le confort de lecture réglable',
    criteria: ['B&S · Adaptabilité', 'WCAG 1.4.4 · Taille du texte', 'WCAG 2.3.3 · Animations', 'WCAG 1.4.3 · Contraste', 'Cognition · Mémoire sensorielle'],
    before: 'Aucun réglage : la taille du texte et les animations étaient imposées.',
    after: 'Un panneau « Confort » : trois tailles de texte, thème clair, sombre ou contrasté, et animations réduites (activées automatiquement si le système le demande).',
    why: 'Habib (72 ans) lit mieux en grand ; Lina révise le soir et préfère le thème sombre. Les personnes sensibles au mouvement gardent une interface entièrement utilisable sans animation.',
    mind: 'La taille du texte agit sur la toute première étape : ce que la mémoire sensorielle visuelle ne capte pas nettement en quelques centaines de millisecondes n’atteint jamais la mémoire de travail.',
  },
  'shell.search': {
    title: 'Aller partout au clavier',
    criteria: ['Nielsen 7 · Flexibilité', 'WCAG 2.1.1 · Clavier', 'B&S · Charge de travail', 'Cognition · MLT'],
    before: 'La seule façon d’aller quelque part était de chercher le lien dans la barre latérale.',
    after: 'Une palette de commandes (Ctrl + K) : on tape « journal », « rendez-vous » ou « respirer », et Entrée.',
    why: 'Un accélérateur pour les habitués, invisible pour les autres : les débutants gardent la navigation, les experts gagnent du temps (flexibilité sans complexité).',
    mind: 'L’habitué rappelle un mot depuis sa mémoire à long terme (« journal ») au lieu de parcourir le menu des yeux : deux stratégies, deux publics, la même interface.',
  },
  'shell.transitions': {
    title: 'Des transitions entre les pages',
    criteria: ['Motion · Continuité', 'Nielsen 1 · Visibilité de l’état', 'Gestalt · Destin commun', 'Cognition · Attention'],
    before: 'Le contenu était remplacé instantanément, sans repère.',
    after: 'La page sortante s’efface, la nouvelle glisse et se précise en 300 ms (View Transitions) ; les blocs apparaissent ensuite en cascade.',
    why: 'Une transition courte confirme que l’action a abouti et indique la direction du déplacement. Elle est désactivée avec les animations réduites.',
    mind: 'Les blocs qui apparaissent ensemble, dans le même mouvement, sont perçus comme un tout (destin commun) ; le léger décalage entre eux guide l’attention de haut en bas, dans l’ordre de lecture.',
  },

  // ---------------------------------------------------------------- auth
  'auth.personas': {
    title: 'Entrer dans la démonstration par un personnage',
    criteria: ['Nielsen 6 · Reconnaître plutôt que se souvenir', 'B&S · Charge de travail', 'Cognition · MCT', 'Cognition · MLT'],
    before: 'Il fallait connaître une adresse e-mail et un mot de passe de démonstration.',
    after: 'Quatre cartes illustrées — Lina, Habib, Youssef, Amel — ouvrent la session en un clic ; le formulaire classique reste disponible.',
    why: 'Pour une démonstration, retenir des identifiants est une charge inutile. Les personnages sont ceux des storyboards : on reconnaît la situation au lieu de la mémoriser.',
    mind: 'Retenir une adresse et un mot de passe de démonstration occupe la mémoire de travail ; un visage et un prénom, déjà vus dans les storyboards, sont simplement reconnus en mémoire à long terme.',
  },
  'auth.form': {
    title: 'Des erreurs expliquées au bon endroit',
    criteria: ['B&S · Gestion des erreurs', 'WCAG 3.3.1 · Erreurs', 'Nielsen 9 · Réparer les erreurs', 'Gestalt · Proximité'],
    before: 'Un message général au-dessus du formulaire, en anglais.',
    after: 'Le champ concerné est signalé, avec une phrase qui dit quoi faire ; le bouton montre qu’il travaille ; le mot de passe peut être affiché.',
    why: 'Une erreur se corrige là où elle se voit. Afficher le mot de passe évite les fautes de frappe sans affaiblir la sécurité.',
    mind: 'Le message d’erreur est collé au champ qu’il concerne : la proximité suffit à les associer, sans flèche ni couleur supplémentaire.',
  },

  // ---------------------------------------------------------------- inscription
  'signup.steps': {
    title: 'Un long formulaire découpé en quatre étapes',
    criteria: ['B&S · Charge de travail', 'B&S · Guidage', 'Nielsen 1 · Visibilité de l’état', 'Cognition · MCT', 'Gestalt · Continuité'],
    before: 'Un seul écran : rôle, e-mail, mot de passe, date de naissance, pays et deux cases à cocher, en anglais.',
    after: 'Une question par écran, une frise de progression animée (« Étape 2 sur 4 ») et un bouton Retour qui conserve les saisies.',
    why: 'Réduire ce qu’il faut traiter à la fois diminue l’abandon. La frise répond à « combien en reste-t-il ? » ; le bouton Retour garde le contrôle à l’utilisateur.',
    mind: 'Une étape tient en deux ou trois éléments : la mémoire de travail (7 ± 2 éléments, souvent moins sous stress) n’est jamais saturée. Les pastilles sont reliées par une ligne qui se remplit : la continuité fait lire un chemin.',
  },
  'signup.password': {
    title: 'Des règles de mot de passe visibles avant l’erreur',
    criteria: ['Nielsen 5 · Prévention des erreurs', 'B&S · Gestion des erreurs', 'Motion · Feedback', 'Cognition · MCT'],
    before: 'La règle (12 caractères) n’apparaissait qu’après un refus du serveur.',
    after: 'Une jauge en quatre segments et une liste de critères qui se cochent pendant la frappe ; le mot de passe peut être affiché.',
    why: 'Prévenir vaut mieux que signaler : la personne voit ce qui manque au moment où elle peut encore le corriger.',
    mind: 'Les règles restent visibles pendant la frappe : il n’y a rien à mémoriser, seulement à vérifier d’un coup d’œil.',
  },
  'signup.age': {
    title: 'L’âge minimum annoncé, pas découvert',
    criteria: ['B&S · Guidage', 'Éthique · Santé mentale', 'Nielsen 9 · Réparer les erreurs'],
    before: '« This platform has a minimum age. » — sans dire lequel ; le refus arrivait à la fin.',
    after: 'Dès la date saisie, une phrase confirme l’âge calculé ; un mineur est orienté avec bienveillance vers une aide immédiate (190) au lieu d’un simple refus.',
    why: 'Un adolescent en difficulté qui se voit refuser l’accès doit repartir avec une solution, pas avec une porte fermée.',
  },
  'signup.consents': {
    title: 'Des consentements lisibles et jamais pré-cochés',
    criteria: ['Éthique · Santé mentale', 'B&S · Contrôle explicite', 'Nielsen 2 · Langage de l’utilisateur'],
    before: 'Deux cases à cocher avec un lien vers un texte juridique.',
    after: 'Deux cartes : le titre, une phrase qui dit concrètement ce que l’on accepte, et la version. Le bouton final reste inactif tant que les deux ne sont pas acceptées.',
    why: 'Un consentement n’est valable que s’il est compris. La version affichée rappelle qu’un changement de texte demandera un nouvel accord.',
  },

  // ---------------------------------------------------------------- aujourd'hui
  'today.hero': {
    title: 'Un accueil qui répond à « où en suis-je ? »',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'B&S · Charge de travail', 'Nielsen 8 · Design minimaliste', 'Cognition · Charge cognitive', 'Cognition · Attention'],
    before: '« Good evening » et une grille de cartes de même poids.',
    after: 'Une phrase résume la journée (« Séance jeudi à 14 h · 1 message de Youssef »). Cinq visages permettent de noter son humeur en un clic ; un anneau montre la régularité des bilans.',
    why: 'Le résumé évite de parcourir la page pour savoir s’il y a du nouveau. Le visage dessiné reflète le dernier bilan : on voit son humeur avant de lire un chiffre.',
    mind: 'Une phrase rassemble trois informations dispersées sur plusieurs pages : moins de balayage visuel, moins d’éléments à garder en tête pour se faire une idée de la journée.',
  },
  'today.quick': {
    title: 'Les quatre gestes les plus fréquents, en raccourci',
    criteria: ['Nielsen 7 · Flexibilité', 'B&S · Charge de travail', 'Nielsen 6 · Reconnaître plutôt que se souvenir', 'Gestalt · Similarité'],
    before: 'Chaque action demandait de trouver la bonne page dans la navigation.',
    after: 'Respirer, faire son bilan, écrire, demander : chaque tuile ouvre directement l’action (la respiration démarre, l’éditeur du journal s’ouvre).',
    why: 'Dans un moment d’anxiété, le nombre de clics compte. L’icône et la nuance de lavande aident à retrouver la tuile sans relire son texte.',
    mind: 'Les quatre tuiles ont la même forme et la même taille : la similarité les fait lire comme une seule famille d’actions. Elles se distinguent ensuite par l’icône et la nuance de lavande.',
  },
  'today.next': {
    title: 'Le prochain rendez-vous, avec un compte à rebours',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'B&S · Guidage', 'Motion · Feedback', 'Cognition · MCT'],
    before: 'La date et l’heure, en texte, en anglais.',
    after: 'Le jour en clair (« Jeudi »), l’heure en grand, un compte à rebours, l’état (confirmé / à confirmer) et l’action utile du moment : préparer la séance, puis « Rejoindre » dix minutes avant.',
    why: 'L’action proposée change avec le temps : l’interface anticipe ce que la personne voudra faire, au lieu de lui faire chercher le lien de la séance.',
    mind: 'Le compte à rebours fait le calcul « dans combien de temps ? » à la place de la patiente : un calcul qui occuperait inutilement sa mémoire de travail.',
  },
  'today.mood': {
    title: 'L’humeur en barres, et une phrase qui l’interprète',
    criteria: ['B&S · Signifiance des codes', 'Nielsen 2 · Langage de l’utilisateur', 'Motion · Orientation', 'Gestalt · Continuité', 'Gestalt · Similarité'],
    before: 'Une rangée de barres grises sans valeurs ni interprétation.',
    after: 'Les barres poussent l’une après l’autre, la valeur apparaît au survol et le jour est indiqué. Un sous-titre traduit les chiffres : « En hausse de 1,2 point sur la semaine ».',
    why: 'Des barres plutôt qu’une courbe : chaque bilan est une mesure isolée, une ligne suggérerait une continuité qui n’existe pas. La phrase rend la donnée utile sans calcul mental.',
    mind: 'Les barres posées sur une même ligne de base se lisent comme une rangée que l’œil parcourt (continuité). La dernière, d’une teinte plus soutenue, se détache du groupe semblable : c’est « aujourd’hui ».',
  },
  'today.todo': {
    title: 'Une liste « À faire » calculée, jamais culpabilisante',
    criteria: ['B&S · Guidage', 'Éthique · Santé mentale', 'Nielsen 2 · Langage de l’utilisateur', 'Cognition · MCT'],
    before: 'Aucune vue d’ensemble : les fiches, les messages et les objectifs étaient sur des pages séparées.',
    after: 'Le bilan du jour, les fiches à rendre (avec l’échéance en jours), les messages non lus et les objectifs, en une liste. Une fiche en retard dit « ce n’est pas grave, reprenez-la ».',
    why: 'Le vocabulaire compte en santé mentale : « en retard » seul culpabilise. Quand tout est fait, la liste le dit et s’arrête.',
    mind: 'La liste est une mémoire externe : ce qui attend la patiente est écrit à l’écran, elle n’a pas à le retenir.',
  },

  // ---------------------------------------------------------------- bilan
  'checkin.face': {
    title: 'Un visage qui réagit à l’humeur',
    criteria: ['B&S · Signifiance des codes', 'Motion · Feedback', 'Nielsen 1 · Visibilité de l’état', 'Cognition · MLT', 'Cognition · Perception préattentive'],
    before: 'Un chiffre de 1 à 10 à côté d’un curseur.',
    after: 'Un visage dessiné change en direct (bouche, sourcils, joues, couleur) et un mot traduit la valeur (« Plutôt bien »).',
    why: 'Associer un chiffre abstrait à une expression aide à choisir une valeur juste. Le mot évite qu’un même « 6 » soit lu différemment d’une personne à l’autre.',
    mind: 'Un visage est reconnu très vite, par des schémas profondément ancrés en mémoire à long terme : on lit l’humeur avant le chiffre.',
  },
  'checkin.sliders': {
    title: 'Le vert veut toujours dire « mieux »',
    criteria: ['B&S · Homogénéité', 'B&S · Signifiance des codes', 'WCAG 1.4.3 · Contraste', 'Cognition · Perception préattentive', 'Gestalt · Similarité'],
    before: 'Cinq curseurs gris identiques ; pour l’anxiété, une valeur haute était mauvaise sans que rien ne le montre.',
    after: 'Chaque piste est colorée du rouge au vert, inversée pour l’anxiété et le stress. La valeur est aussi écrite (chiffre et mot) : la couleur n’est jamais le seul code.',
    why: 'Sans repère, « 8 en anxiété » et « 8 en humeur » se ressemblent alors qu’ils disent l’inverse. Le texte reste indispensable pour les personnes qui ne distinguent pas les couleurs.',
    mind: 'La couleur est perçue avant la lecture. Le même code (rouge → vert) sur les cinq curseurs crée une similarité : on apprend le code une fois et il vaut partout.',
  },
  'checkin.feedback': {
    title: 'Un retour qui donne du sens au bilan',
    criteria: ['Motion · Feedback', 'Nielsen 1 · Visibilité de l’état', 'Éthique · Santé mentale'],
    before: 'Un message éphémère « Check-in recorded ».',
    after: 'Une coche se dessine, puis une phrase situe le bilan par rapport à la semaine et propose la suite (respirer, voir les tendances).',
    why: 'Savoir à quoi sert une saisie encourage à la refaire. Un bilan bas n’est jamais présenté comme un échec.',
  },
  'checkin.breathing': {
    title: 'Respirer avec un guide visuel',
    criteria: ['Éthique · Santé mentale', 'Motion · Feedback', 'WCAG 2.3.3 · Animations', 'Cognition · Attention'],
    before: 'Pas d’exercice dans l’application.',
    after: 'Un orbe grandit, se pose et rétrécit au rythme choisi (4-7-8, carré, cohérence), avec le mot de la phase et une barre de progression.',
    why: 'Ici, l’animation est la fonction elle-même : elle donne le rythme. Avec les animations réduites, le même guidage passe par le texte et la barre.',
    mind: 'Un mouvement lent et régulier capte l’attention et la rythme : ici, attirer l’attention est la fonction même de l’animation.',
  },

  // ---------------------------------------------------------------- journal
  'journal.composer': {
    title: 'Un éditeur toujours à portée de main',
    criteria: ['B&S · Charge de travail', 'Nielsen 3 · Contrôle et liberté', 'Éthique · Santé mentale'],
    before: 'Un bouton « New entry » ouvrait une fenêtre modale ; fermer la fenêtre perdait le texte.',
    after: 'Une invitation en haut de page se déplie en feuille lignée (touche E). Un brouillon est conservé si l’on quitte la page ; un rappel « Privé · vous seul·e pouvez lire » est visible pendant l’écriture.',
    why: 'Écrire sur soi demande de la sécurité : savoir que rien n’est perdu et que rien n’est lu. Le rappel de confidentialité est placé là où la question se pose, pas dans une politique.',
  },
  'journal.prompts': {
    title: 'Des amorces contre la page blanche',
    criteria: ['B&S · Guidage', 'Nielsen 6 · Reconnaître plutôt que se souvenir'],
    before: 'Une zone de texte vide.',
    after: 'Cinq amorces (« Une chose qui s’est bien passée, même petite… ») apparaissent tant que la page est vide ; un clic les insère.',
    why: 'Commencer est la partie la plus difficile. Les amorces disparaissent dès qu’on écrit : elles aident sans encombrer.',
  },
  'journal.timeline': {
    title: 'Une frise par mois, qui se déplie sur place',
    criteria: ['B&S · Groupement', 'Motion · Continuité', 'Nielsen 8 · Design minimaliste', 'Gestalt · Continuité', 'Gestalt · Proximité'],
    before: 'Une liste de cartes complètes, toutes de la même taille.',
    after: 'Les entrées sont groupées par mois sur une frise ; chaque point a la couleur de l’humeur. Un clic déplie l’entrée en place (sans changer de page) et révèle ses actions.',
    why: 'Le dépliement en place garde le contexte : on sait toujours où l’on est dans le journal. Les actions n’apparaissent que sur l’entrée concernée.',
    mind: 'La ligne verticale relie les entrées en un fil (continuité) ; l’espace plus grand entre deux mois forme des groupes (proximité).',
  },
  'journal.share': {
    title: 'Partager une entrée, en sachant exactement quoi',
    criteria: ['Éthique · Santé mentale', 'B&S · Contrôle explicite', 'Nielsen 5 · Prévention des erreurs', 'Gestalt · Figure-fond'],
    before: '« Share with therapist ? » avec deux boutons.',
    after: 'Le dialogue nomme la personne, l’entrée, et liste trois garanties (révocable, jamais lu par l’IA, supprimé avec l’entrée). Une petite animation montre le flux de l’un vers l’autre.',
    why: 'Un partage de données de santé doit être un acte éclairé. Dire ce qui ne sera pas partagé rassure autant que dire ce qui le sera.',
    mind: 'La page floutée devient un fond, la fenêtre une figure nette : l’attention se pose sur la décision sans perdre le contexte.',
  },

  // ---------------------------------------------------------------- objectifs
  'goals.summary': {
    title: 'La progression d’ensemble, en un anneau',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Motion · Feedback', 'Gestalt · Clôture'],
    before: 'Une liste d’objectifs sans aucune mesure.',
    after: 'Un anneau se remplit jusqu’au pourcentage des petits pas réalisés ; trois compteurs défilent (en cours, atteints, cochés aujourd’hui).',
    why: 'Voir le chemin parcouru entretient la motivation. Le comptage animé attire l’œil une fois, puis se fait oublier.',
    mind: 'Un anneau incomplet est perçu comme un cercle à finir : la loi de clôture crée une petite tension positive vers l’objectif.',
  },
  'goals.card': {
    title: 'Cocher un petit pas, et le sentir',
    criteria: ['Motion · Feedback', 'B&S · Signifiance des codes', 'Nielsen 1 · Visibilité de l’état', 'Gestalt · Région commune'],
    before: 'Un bouton « Log for today » et un message éphémère.',
    after: 'Une case se coche en dessinant la coche, la ligne passe au vert et une pastille s’ajoute à la série. Quand tout est fait, des confettis — la seule célébration de l’application.',
    why: 'Réserver la célébration aux vraies victoires lui garde son sens. Les pastilles rendent l’habitude visible sans graphique.',
    mind: 'Un objectif et ses petits pas partagent la même carte : la région commune dit ce qui va ensemble, sans trait de séparation.',
  },
  'goals.review': {
    title: 'Le mot du thérapeute, à côté de l’objectif',
    criteria: ['B&S · Guidage', 'Éthique · Santé mentale'],
    before: 'Les commentaires étaient dans une liste séparée.',
    after: 'Le dernier commentaire apparaît dans une bulle, avec le visage de son auteur, sous l’objectif concerné.',
    why: 'Un encouragement a plus de poids quand il est lié à ce qu’il commente, et qu’on voit qui l’a écrit.',
  },
  'goals.create': {
    title: 'Aider à écrire un objectif atteignable',
    criteria: ['B&S · Guidage', 'Nielsen 5 · Prévention des erreurs', 'Nielsen 10 · Aide'],
    before: 'Un titre, une catégorie libre et une date.',
    after: 'Un exemple de bon objectif, des thèmes à choisir, des échéances rapides (2 semaines, 1 mois, 3 mois), puis la proposition immédiate d’ajouter un premier petit pas.',
    why: 'Un objectif flou (« aller mieux ») décourage. L’aide contextuelle oriente vers un objectif constatable sans imposer de méthode.',
  },

  // ---------------------------------------------------------------- rendez-vous
  'appointments.booking': {
    title: 'Réserver en trois gestes visibles',
    criteria: ['B&S · Charge de travail', 'Nielsen 1 · Visibilité de l’état', 'Nielsen 6 · Reconnaître plutôt que se souvenir', 'Cognition · MCT', 'Gestalt · Région commune'],
    before: 'Une fenêtre avec une longue liste de créneaux groupés par jour.',
    after: 'Format, jour, heure côte à côte. Chaque jour indique ses disponibilités par des points ; les jours complets sont grisés. Un récapitulatif se remplit à droite et s’éclaire quand tout est choisi.',
    why: 'Voir toute la quinzaine d’un coup évite de faire défiler des dizaines d’heures. Le récapitulatif confirme le choix avant l’engagement.',
    mind: 'Le récapitulatif garde les choix à l’écran : la mémoire de travail n’a rien à retenir pendant la réservation. Les trois étapes sont dans un même cadre, le récapitulatif dans un autre.',
  },
  'appointments.ticket': {
    title: 'Des rendez-vous qui ressemblent à des billets',
    criteria: ['B&S · Signifiance des codes', 'Nielsen 4 · Cohérence', 'Nielsen 3 · Contrôle et liberté', 'Cognition · MLT'],
    before: 'Une ligne de tableau avec la date en texte.',
    after: 'Un talon coloré avec le jour en grand, l’heure, le format, l’état, le délai (« Dans 2 jours ») et les actions : déplacer, ajouter à l’agenda, annuler.',
    why: 'La date se lit d’un coup d’œil. L’annulation reste disponible mais à l’écart, et sa confirmation annonce la règle des 24 h avant le clic.',
    mind: 'Le billet est un schéma familier, déjà en mémoire à long terme : on sait où chercher la date avant de lire.',
  },

  // ---------------------------------------------------------------- mon thérapeute
  'care.scopes': {
    title: 'Ce que mon thérapeute voit, réglable ligne par ligne',
    criteria: ['Éthique · Santé mentale', 'B&S · Contrôle explicite', 'Nielsen 1 · Visibilité de l’état', 'Gestalt · Similarité'],
    before: 'Cinq interrupteurs avec un libellé technique (INTAKE, MOOD…).',
    after: 'Chaque accès a une icône, une explication en une phrase, un œil qui s’ouvre ou se ferme, et prend effet immédiatement (avec retour en arrière si le serveur refuse).',
    why: 'Le consentement doit être granulaire et compréhensible. L’œil rend l’état lisible sans lire l’interrupteur.',
    mind: 'Les cinq lignes sont identiques en forme ; seuls la couleur et l’œil changent. Dans un ensemble semblable, la différence d’état ressort immédiatement.',
  },
  'care.never': {
    title: 'Dire aussi ce qui n’est jamais visible',
    criteria: ['Éthique · Santé mentale', 'Nielsen 2 · Langage de l’utilisateur', 'Gestalt · Région commune', 'Gestalt · Figure-fond'],
    before: 'Rien n’indiquait ce qui restait toujours privé.',
    after: 'Un encadré hachuré liste ce qu’aucun réglage ne peut exposer : le journal (sauf partage), les questions à l’IA, les moyens de paiement.',
    why: 'La confiance vient autant des limites que des permissions. Le motif hachuré signale visuellement une zone « hors d’atteinte ».',
    mind: 'Le cadre hachuré isole ce qui n’est jamais visible : une région à part, qui ne se confond pas avec les réglages.',
  },
  'care.matching': {
    title: 'Une mise en relation qui montre son travail',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Motion · Feedback', 'Éthique · Santé mentale', 'Cognition · Attention'],
    before: 'Un bouton, puis trois noms.',
    after: 'Un radar indique la comparaison en cours, puis trois cartes arrivent, chacune avec son score en anneau et ses raisons en clair (« Consulte en français »).',
    why: 'Montrer le calcul en cours rend le résultat crédible. Les raisons permettent de choisir en connaissance de cause plutôt que sur un chiffre.',
    mind: 'Le radar occupe l’attention le temps de la comparaison et annonce que quelque chose est calculé : l’attente est perçue comme un travail, pas comme une panne.',
  },
  'care.explain': {
    title: 'Le score décomposé, critère par critère',
    criteria: ['Nielsen 10 · Aide', 'Éthique · Santé mentale', 'B&S · Signifiance des codes'],
    before: 'Un tableau de facteurs en anglais (weight, score).',
    after: 'Des barres qui se remplissent pour chaque critère, avec son poids, et la phrase « Rien d’autre n’entre en compte — ni la note, ni le prix ».',
    why: 'Une recommandation qu’on ne peut pas interroger n’est qu’une affirmation. Préciser ce qui n’est pas pris en compte évite les malentendus.',
  },

  // ---------------------------------------------------------------- messagerie
  'messages.header': {
    title: 'Savoir qui est là, et quand il répond',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Motion · Feedback'],
    before: '« Your therapist » sans visage ni indication de délai.',
    after: 'Le portrait, le nom, « en train d’écrire… » en direct, et le délai de réponse habituel (« sous 24 h »).',
    why: 'Annoncer le délai évite l’angoisse d’un message sans réponse immédiate : l’attente devient normale.',
  },
  'messages.safety': {
    title: 'La messagerie n’est pas une ligne d’urgence — et le dit',
    criteria: ['Éthique · Santé mentale', 'Nielsen 10 · Aide'],
    before: 'Aucune mention.',
    after: 'Une ligne discrète, toujours visible, renvoie vers l’aide immédiate.',
    why: 'Un patient en crise ne doit pas attendre une réponse qui peut prendre un jour. Le rappel est sobre pour ne pas inquiéter les autres.',
  },
  'messages.composer': {
    title: 'Écrire vite, sans se tromper de touche',
    criteria: ['Nielsen 7 · Flexibilité', 'B&S · Charge de travail', 'WCAG 2.1.1 · Clavier', 'Gestalt · Proximité'],
    before: 'Une zone de texte et un bouton « Send ».',
    after: 'Réponses rapides, zone qui s’agrandit, rappel « Entrée pour envoyer · Maj + Entrée pour aller à la ligne », bouton qui s’anime quand le message part. Les bulles sont groupées par personne et portent un accusé de lecture.',
    why: 'Indiquer le raccourci évite les envois accidentels. L’accusé de lecture répond à la question « a-t-il vu mon message ? ».',
    mind: 'Les messages consécutifs d’une même personne sont serrés, l’autre interlocuteur plus loin : la proximité fait lire des tours de parole.',
  },

  // ---------------------------------------------------------------- fiches
  'worksheets.card': {
    title: 'Où en est chaque fiche',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'B&S · Guidage'],
    before: 'Un badge d’état (ASSIGNED, SUBMITTED…).',
    after: 'Une frise en quatre étapes — confiée, commencée, envoyée, relue — et le commentaire du thérapeute une fois relue.',
    why: 'La frise montre le chemin restant, pas seulement l’état actuel.',
  },
  'worksheets.runner': {
    title: 'Une question à la fois',
    criteria: ['B&S · Charge de travail', 'Nielsen 3 · Contrôle et liberté', 'Motion · Orientation', 'Cognition · MCT', 'Cognition · Charge cognitive'],
    before: 'Toute la fiche dans une fenêtre modale.',
    after: 'Chaque question occupe l’écran, avec son aide ; la transition glisse dans le sens de la navigation. Une page de relecture permet de corriger avant l’envoi.',
    why: 'Pour un exercice introspectif, se concentrer sur une seule question aide à y répondre vraiment. Le sens du glissement indique si l’on avance ou recule.',
    mind: 'Une question à la fois : la mémoire de travail est entièrement disponible pour réfléchir, au lieu de suivre une longue page.',
  },

  // ---------------------------------------------------------------- assistant
  'assistant.settings': {
    title: 'Les interrupteurs de l’IA, en vue',
    criteria: ['Éthique · Santé mentale', 'B&S · Contrôle explicite'],
    before: 'Le réglage se trouvait dans le compte.',
    after: 'Les deux interrupteurs (index personnel, journal intelligent) sont en haut de la page qui les utilise.',
    why: 'Le contrôle est placé là où la question « est-ce que l’IA lit mes écrits ? » se pose.',
  },
  'assistant.consent': {
    title: 'Expliquer avant d’activer',
    criteria: ['Éthique · Santé mentale', 'Nielsen 10 · Aide'],
    before: '« This is switched off. Turn it on. »',
    after: 'Trois étapes illustrent ce qui se passe quand on active l’assistant, et ce qui se passe quand on le coupe (l’index est effacé).',
    why: 'Un consentement éclairé suppose de comprendre le fonctionnement, pas seulement de cliquer.',
  },
  'assistant.suggestions': {
    title: 'Des questions de départ',
    criteria: ['Nielsen 6 · Reconnaître plutôt que se souvenir', 'B&S · Guidage'],
    before: 'Une zone de saisie vide.',
    after: 'Quatre questions types, cliquables, montrent ce que l’assistant sait faire.',
    why: 'Sans exemple, on ne sait pas quoi demander à un assistant ; les suggestions définissent aussi son périmètre.',
  },
  'assistant.citations': {
    title: 'Chaque réponse montre ses sources',
    criteria: ['Éthique · Santé mentale', 'Nielsen 1 · Visibilité de l’état', 'Motion · Feedback', 'Cognition · Attention'],
    before: 'Une liste de liens sous la réponse.',
    after: 'La réponse est étiquetée « Réponse générée », s’écrit mot à mot, puis les entrées citées apparaissent en pastilles cliquables avec leur date.',
    why: 'Une IA qui parle de votre vie doit montrer d’où elle tire ce qu’elle dit. L’écriture progressive signale que le texte est produit, pas cité.',
    mind: 'Le texte apparaît à peu près à la vitesse de lecture : le regard suit l’écriture au lieu de sauter dans un bloc déjà complet.',
  },
  'assistant.blocked': {
    title: 'Quand l’IA se tait, une personne prend le relais',
    criteria: ['Éthique · Santé mentale', 'Nielsen 9 · Réparer les erreurs'],
    before: 'Un message de refus et une liste de numéros.',
    after: 'Une carte apaisante explique le refus, propose de grands boutons d’appel, l’écriture au thérapeute et la respiration guidée.',
    why: 'En situation de risque, l’IA échoue « fermée » (N13) mais la personne ne doit jamais rester sans issue.',
  },

  // ---------------------------------------------------------------- tendances
  'insights.curve': {
    title: 'Une courbe qui se dessine, et une phrase qui la lit',
    criteria: ['Motion · Orientation', 'Nielsen 2 · Langage de l’utilisateur', 'WCAG 1.4.3 · Contraste'],
    before: 'Des barres par émotion, semaine par semaine.',
    after: 'Quatre mesures au choix ; la courbe se trace de gauche à droite et une phrase résume (« En hausse de 2,2 points — dans le bon sens »). Les mêmes valeurs existent dans un tableau pour les lecteurs d’écran.',
    why: 'Le tracé guide l’œil dans le sens du temps. Dire si l’évolution est favorable évite de mal lire l’anxiété, où « monter » est mauvais.',
  },
  'insights.river': {
    title: 'Le fil des émotions',
    criteria: ['B&S · Signifiance des codes', 'Motion · Continuité', 'Nielsen 8 · Design minimaliste', 'Gestalt · Destin commun', 'Gestalt · Figure-fond'],
    before: 'Huit tableaux de barres, un par semaine.',
    after: 'Un graphique en flux : chaque émotion est une bande dont l’épaisseur varie ; survoler une bande ou sa légende atténue les autres.',
    why: 'Une seule figure montre à la fois la quantité et l’évolution. L’atténuation au survol permet de suivre une émotion sans se perdre.',
    mind: 'Les bandes qui évoluent ensemble sont perçues comme un seul flux. Au survol, une bande reste nette et les autres s’estompent : elle devient la figure, le reste le fond.',
  },
  'insights.themes': {
    title: 'Les thèmes récurrents en bulles',
    criteria: ['B&S · Signifiance des codes', 'Éthique · Santé mentale', 'Cognition · Perception préattentive'],
    before: 'Une liste de thèmes avec un nombre.',
    after: 'Des bulles proportionnées au nombre d’occurrences flottent doucement ; « récurrent » est défini (au moins deux semaines).',
    why: 'La taille rend la hiérarchie évidente. Définir le terme évite qu’un simple compte ressemble à un diagnostic.',
    mind: 'La taille est perçue sans lecture : la bulle la plus grosse est vue en premier, comme le thème le plus fréquent.',
  },

  // ---------------------------------------------------------------- bibliothèque
  'library.search': {
    title: 'Chercher pendant qu’on tape',
    criteria: ['Nielsen 7 · Flexibilité', 'Motion · Feedback', 'B&S · Charge de travail'],
    before: 'Une recherche à valider, sensible aux accents.',
    after: 'Les résultats se filtrent à chaque lettre, sans tenir compte des accents ; des filtres par format avec icône.',
    why: 'Le retour immédiat permet d’ajuster sa recherche sans attendre. « sommeil » doit trouver « Sommeil ».',
  },
  'library.foryou': {
    title: 'Des suggestions qui disent pourquoi',
    criteria: ['Éthique · Santé mentale', 'Nielsen 1 · Visibilité de l’état'],
    before: 'Une liste « Suggested for you ».',
    after: 'Trois suggestions, chacune avec son degré de proximité avec vos objectifs.',
    why: 'Les suggestions sont calculées sur les objectifs, pas sur le journal : le dire évite le sentiment d’être lu.',
  },
  'library.cards': {
    title: 'Un format, une couleur',
    criteria: ['B&S · Signifiance des codes', 'B&S · Homogénéité', 'Nielsen 6 · Reconnaître plutôt que se souvenir', 'Gestalt · Similarité', 'Cognition · Perception préattentive'],
    before: 'Des cartes identiques avec un badge texte.',
    after: 'Chaque format a sa couleur et son icône ; la progression apparaît en anneau ; une ressource réservée à l’abonnement reste visible, avec un cadenas.',
    why: 'On repère un podcast ou un exercice sans lire. Montrer le contenu verrouillé informe au lieu de cacher.',
    mind: 'Toutes les cartes d’un même format partagent couleur et icône : la similarité fait voir les familles, perçues avant la lecture des titres.',
  },
  'library.reader': {
    title: 'Lire sans quitter la page',
    criteria: ['Motion · Continuité', 'Nielsen 1 · Visibilité de l’état', 'Nielsen 3 · Contrôle et liberté'],
    before: 'Une fenêtre modale avec le texte brut.',
    after: 'Un panneau glisse depuis la droite, avec une barre d’avancement de lecture, une typographie confortable, et deux sorties : « J’ai terminé » ou « Je reprendrai plus tard ».',
    why: 'Le panneau garde la bibliothèque en arrière-plan : on sait où l’on revient. La barre indique combien il reste à lire.',
  },

  // ---------------------------------------------------------------- aide
  'help.calls': {
    title: 'Appeler en un geste',
    criteria: ['Éthique · Santé mentale', 'WCAG 2.5.5 · Taille des cibles', 'B&S · Charge de travail', 'Cognition · Loi de Fitts'],
    before: 'Une liste de numéros en texte, avec un sélecteur de pays.',
    after: 'De grandes cartes (plus de 80 px de haut) avec le numéro en très grand et un bouton d’appel. Un numéro fictif est signalé en clair.',
    why: 'En situation de crise, la motricité fine et la lecture sont altérées. Un numéro fictif présenté comme réel serait pire que rien.',
    mind: 'Le temps pour atteindre une cible diminue quand elle est grande et proche (loi de Fitts). Sous le stress, la précision du geste baisse : les numéros font plus de 80 px de haut.',
  },
  'help.grounding': {
    title: 'Un exercice d’ancrage interactif',
    criteria: ['Éthique · Santé mentale', 'B&S · Charge de travail', 'Motion · Orientation', 'Cognition · Mémoire sensorielle', 'Cognition · Attention'],
    before: 'Pas d’exercice.',
    after: 'La technique 5-4-3-2-1, une étape par toucher, avec un grand chiffre, une icône du sens concerné et une indication.',
    why: 'Occuper l’attention par les sens aide à traverser une montée d’angoisse en attendant un interlocuteur.',
    mind: 'L’exercice redirige l’attention vers les entrées sensorielles du moment, ce qui laisse moins de place aux pensées qui tournent en boucle.',
  },

  // ---------------------------------------------------------------- notifications et compte
  'notifications.list': {
    title: 'Des notifications qui mènent quelque part',
    criteria: ['Nielsen 7 · Flexibilité', 'Éthique · Santé mentale', 'B&S · Groupement', 'Gestalt · Proximité', 'Gestalt · Similarité'],
    before: 'Une liste de titres génériques en anglais, non cliquables.',
    after: 'Groupées par moment, colorées par type, et chaque notification ouvre la page concernée. Jamais le contenu d’un message.',
    why: 'Une notification est un raccourci vers une action. Ne pas afficher le contenu protège la personne si l’écran est vu par quelqu’un d’autre.',
    mind: 'Les notifications sont groupées par moment (proximité) et colorées par nature (similarité) : on voit d’un coup d’œil les rappels, les messages, les alertes.',
  },
  'account.toc': {
    title: 'Un sommaire pour une longue page',
    criteria: ['B&S · Guidage', 'Nielsen 6 · Reconnaître plutôt que se souvenir'],
    before: 'Une seule colonne de cartes à faire défiler.',
    after: 'Un sommaire fixe à gauche amène directement à la section voulue.',
    why: 'Les réglages sont consultés rarement : on ne s’en souvient pas, on les cherche. Le sommaire montre tout ce qui est réglable.',
  },
  'account.otp': {
    title: 'Un code à six cases',
    criteria: ['Nielsen 5 · Prévention des erreurs', 'B&S · Charge de travail', 'WCAG 3.3.1 · Erreurs', 'Cognition · MCT'],
    before: 'Un champ texte et un bouton « Verify ».',
    after: 'Six cases qui avancent seules, acceptent le collage, et vérifient automatiquement au dernier chiffre ; une erreur secoue légèrement les cases et s’explique.',
    why: 'Le format attendu est visible avant la saisie : il est impossible de taper sept chiffres.',
    mind: 'Six chiffres tiennent dans la mémoire de travail ; six cases matérialisent ces morceaux et montrent ce qui reste à saisir.',
  },
  'account.consents': {
    title: 'Retirer un accord, en connaissant la conséquence',
    criteria: ['Éthique · Santé mentale', 'Nielsen 5 · Prévention des erreurs', 'B&S · Contrôle explicite'],
    before: 'Un interrupteur retirait l’accord immédiatement.',
    after: 'Donner un accord se fait en un clic ; le retirer affiche d’abord ce qui sera effacé (par exemple l’index IA et les analyses du journal).',
    why: 'L’asymétrie est volontaire : le retrait supprime des données (N4), il mérite une confirmation éclairée.',
  },
  'account.prefs': {
    title: 'Les notifications en grille',
    criteria: ['B&S · Groupement', 'Nielsen 8 · Design minimaliste', 'Gestalt · Continuité'],
    before: 'Une liste de 12 interrupteurs.',
    after: 'Une grille « quoi × par où » : on lit d’un coup d’œil qu’un rappel arrive par l’app et par e-mail, mais pas par SMS.',
    why: 'Deux dimensions se lisent mieux en tableau qu’en liste.',
    mind: 'Lignes et colonnes alignées : l’œil suit une ligne (« Rappels ») ou une colonne (« SMS ») sans effort.',
  },
  'account.data': {
    title: 'Exporter et effacer, deux droits visibles',
    criteria: ['Éthique · Santé mentale', 'Nielsen 5 · Prévention des erreurs'],
    before: 'Un bouton « Delete account » et une confirmation générique.',
    after: 'L’export montre ce qu’il contient avant le téléchargement. L’effacement demande de taper EFFACER et annonce ce que la loi oblige à garder.',
    why: 'Taper un mot est une confirmation délibérée, plus sûre qu’un double clic. Dire ce qui reste est une question d’honnêteté.',
  },

  // ---------------------------------------------------------------- abonnement et accueil
  'billing.promise': {
    title: 'Le soin n’est jamais pris en otage',
    criteria: ['Éthique · Santé mentale', 'Nielsen 2 · Langage de l’utilisateur'],
    before: 'La règle figurait dans un paragraphe en bas de page.',
    after: 'Elle est en tête : même en cas d’impayé, la messagerie et les séances continuent.',
    why: 'C’est la première inquiétude d’une personne fragile face à un paiement ; la réponse doit venir avant la question.',
  },
  'billing.plans': {
    title: 'Comparer les offres ligne par ligne',
    criteria: ['B&S · Homogénéité', 'Nielsen 6 · Reconnaître plutôt que se souvenir'],
    before: 'Trois cartes avec des listes de longueurs différentes.',
    after: 'Les trois offres listent les mêmes lignes, cochées ou non ; l’offre annuelle affiche son prix mensuel équivalent et l’économie.',
    why: 'Aligner les mêmes lignes rend la différence évidente sans calcul.',
  },
  'onboarding.rail': {
    title: 'Six étapes, et l’on sait où l’on est',
    criteria: ['B&S · Guidage', 'Nielsen 1 · Visibilité de l’état', 'Nielsen 3 · Contrôle et liberté'],
    before: 'Un compteur « Step 2 of 6 ».',
    after: 'Une colonne d’étapes avec icônes, coches et temps restant estimé ; on peut revenir à une étape terminée. Après la troisième, « Terminer plus tard » est proposé.',
    why: 'Afficher le temps restant réduit l’abandon. Pouvoir s’arrêter sans perdre ses réponses respecte le rythme de chacun.',
  },
  'onboarding.portrait': {
    title: 'Le profil qui se dessine',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Éthique · Santé mentale', 'Motion · Feedback', 'Cognition · MCT'],
    before: 'Les réponses disparaissaient à l’étape suivante.',
    after: 'Une carte à droite se remplit à chaque réponse, avec une petite animation ; elle rappelle que c’est tout ce que la mise en relation utilise.',
    why: 'Voir ses réponses réunies permet de les vérifier ; préciser leur usage limite la crainte d’en dire trop.',
    mind: 'Les réponses déjà données restent visibles : inutile de se souvenir de ce qu’on a dit trois écrans plus tôt.',
  },

  // ---------------------------------------------------------------- thérapeute : tableau de bord
  'workspace.hero': {
    title: 'La journée résumée en une phrase',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'B&S · Charge de travail'],
    before: '« Good afternoon » et des compteurs séparés.',
    after: '« 2 séances aujourd’hui · 1 message non lu · 2 comptes rendus à terminer » et un bouton vers la prochaine séance.',
    why: 'Entre deux patients, le thérapeute dispose de quelques secondes : la phrase répond à « qu’est-ce qui m’attend ? » sans lecture de tableau.',
  },
  'workspace.clock': {
    title: 'Une horloge de la journée',
    criteria: ['B&S · Signifiance des codes', 'Motion · Orientation', 'Nielsen 1 · Visibilité de l’état', 'Gestalt · Clôture', 'Cognition · Perception préattentive'],
    before: 'Une liste d’heures.',
    after: 'Un cadran de 8 h à 20 h : les séances sont des arcs qui se dessinent, la partie écoulée est teintée, une aiguille marque l’instant présent.',
    why: 'La position spatiale rend la densité de la journée et le temps restant perceptibles d’un coup d’œil, comme sur une montre.',
    mind: 'Le cadran est lu comme une montre, un schéma connu ; la position et la longueur des arcs sont perçues sans calcul.',
  },
  'workspace.attention': {
    title: 'Des signaux expliqués, jamais un score',
    criteria: ['Éthique · Santé mentale', 'Nielsen 2 · Langage de l’utilisateur', 'B&S · Signifiance des codes', 'Cognition · Perception préattentive'],
    before: '« Mood declining » et l’identifiant « Patient 3F2A ».',
    after: 'Le prénom et le visage du patient, chaque règle déclenchée avec sa couleur de gravité et sa raison en clair (« de 6 à 4 sur 10 depuis trois semaines »).',
    why: 'Un score opaque inciterait à déléguer le jugement clinique à la machine. Une règle explicite se vérifie et se discute.',
    mind: 'La couleur de gravité est perçue avant la lecture : le cas le plus urgent attire l’œil en premier.',
  },
  'workspace.today': {
    title: 'Le bon bouton au bon moment',
    criteria: ['B&S · Guidage', 'Nielsen 7 · Flexibilité'],
    before: 'Une liste de séances sans action.',
    after: 'Chaque séance du jour propose « Préparer » (ouvrir le dossier) puis, quinze minutes avant, « Rejoindre ».',
    why: 'L’action proposée suit le déroulement réel du travail : relire, puis entrer dans la salle.',
  },

  // ---------------------------------------------------------------- patients
  'patients.cards': {
    title: 'Reconnaître un patient, pas un code',
    criteria: ['Nielsen 6 · Reconnaître plutôt que se souvenir', 'B&S · Signifiance des codes', 'Cognition · MLT', 'Gestalt · Région commune'],
    before: 'Des lignes « Patient 3F2A » avec des badges.',
    after: 'Une carte par patient : visage, prénom, mini-courbe d’humeur colorée selon la tendance, signaux d’attention. La courbe n’apparaît que si les bilans sont partagés.',
    why: 'Un thérapeute se souvient de personnes, pas d’identifiants. La couleur de la courbe (orange en baisse) attire l’attention sur qui en a besoin.',
    mind: 'Un thérapeute reconnaît un visage et un prénom, déjà en mémoire à long terme ; il devrait apprendre un code. Chaque carte forme une région : tout ce qui concerne un patient est au même endroit.',
  },
  'patients.scopes': {
    title: 'Ce que chacun partage, visible sur la carte',
    criteria: ['Éthique · Santé mentale', 'Nielsen 1 · Visibilité de l’état'],
    before: 'Une liste de libellés techniques.',
    after: 'Cinq pictogrammes, allumés ou éteints, et « 3/5 accès ».',
    why: 'Le thérapeute comprend avant d’ouvrir le dossier pourquoi une partie manque : ce n’est pas une panne, c’est un choix du patient.',
  },
  'patient.head': {
    title: 'Le dossier commence par la personne',
    criteria: ['B&S · Guidage', 'Nielsen 8 · Design minimaliste'],
    before: 'Un titre « Patient 3F2A » et des onglets.',
    after: 'Portrait, prénom, ancienneté du suivi, prochaine séance, et les deux actions fréquentes : écrire, prendre une note privée. « Mettre fin au suivi » est à l’écart.',
    why: 'Les actions irréversibles sont éloignées des actions courantes pour éviter les erreurs de clic.',
  },
  'patient.scopes': {
    title: 'Les accès barrés plutôt que cachés',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Éthique · Santé mentale'],
    before: 'Les onglets non autorisés disparaissaient.',
    after: 'Chaque accès est affiché ; ceux qui ne sont pas accordés sont barrés.',
    why: 'Faire disparaître une fonction laisse croire qu’elle n’existe pas ; la barrer explique qu’elle existe mais n’est pas partagée.',
  },
  'patient.flags': {
    title: 'Les signaux d’attention en bandeau',
    criteria: ['B&S · Guidage', 'B&S · Signifiance des codes'],
    before: 'Des badges dans un coin.',
    after: 'Un bandeau par signal, coloré selon sa gravité, avec l’explication complète.',
    why: 'Ce qui demande de la vigilance doit être vu avant le reste du dossier.',
  },
  'patient.tabs': {
    title: '« Non partagé » n’est pas « vide »',
    criteria: ['Nielsen 2 · Langage de l’utilisateur', 'Éthique · Santé mentale', 'B&S · Gestion des erreurs'],
    before: 'Un onglet non autorisé était absent ; un onglet vide affichait « No data ».',
    after: 'Un onglet non partagé porte un cadenas et ouvre une explication (« Karim ne partage pas ses fiches… sans insister ») ; un onglet vide dit « Pas encore de… ».',
    why: 'Deux situations différentes méritent deux messages différents, et le texte rappelle le respect du choix du patient.',
  },

  // ---------------------------------------------------------------- agenda
  'schedule.week': {
    title: 'La semaine d’un coup d’œil',
    criteria: ['B&S · Groupement', 'B&S · Signifiance des codes', 'Motion · Orientation', 'Gestalt · Région commune', 'Gestalt · Similarité', 'Cognition · MLT'],
    before: 'Trois listes (à venir, demandes, passées).',
    after: 'Une semaine en colonnes : heures réservables hachurées en vert, séances confirmées en dégradé, demandes en pointillés orangés, indisponibilités grisées, ligne rouge pour « maintenant ».',
    why: 'La disposition dans le temps est le modèle mental d’un agenda ; la légende associe chaque code visuel à son sens.',
    mind: 'Une semaine en colonnes correspond au modèle mental de l’agenda papier, déjà en mémoire à long terme. Les séances de même nature partagent un même motif (similarité) ; chaque jour est une région.',
  },
  'schedule.requests': {
    title: 'Ce qui attend une décision, à part',
    criteria: ['B&S · Guidage', 'Nielsen 3 · Contrôle et liberté'],
    before: 'Les demandes étaient mêlées aux séances.',
    after: 'Une colonne « Demandes » avec Accepter / Décliner, et « Issue à indiquer » pour les séances passées.',
    why: 'Séparer ce qui demande une action de ce qui est simplement planifié évite d’oublier une demande.',
  },

  // ---------------------------------------------------------------- séances
  'sessions.next': {
    title: 'La salle s’ouvre au bon moment',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Nielsen 5 · Prévention des erreurs'],
    before: 'Un bouton « Join » qui échouait avec une erreur s’il était trop tôt.',
    after: 'Le bouton dit « Pas encore ouverte » et explique quand elle ouvrira ; quinze minutes avant, la carte s’illumine et le bouton devient « Ouvrir la salle ».',
    why: 'Prévenir l’erreur plutôt que l’afficher : l’état du bouton répond à la question avant le clic.',
  },
  'sessions.room': {
    title: 'Une salle de consultation sobre',
    criteria: ['B&S · Charge de travail', 'Motion · Feedback'],
    before: 'Un écran technique (jeton, référence de salle).',
    after: 'Le patient au centre, des ondes quand il parle, sa propre vignette, un minuteur, la qualité de la connexion, et un bloc-notes de brouillon qui préremplira le résumé.',
    why: 'Le brouillon pendant la séance évite de tout reconstituer après : la tâche suivante est préparée par la précédente.',
  },
  'sessions.wrapup': {
    title: 'Le compte rendu en cinq gestes',
    criteria: ['B&S · Guidage', 'Nielsen 1 · Visibilité de l’état'],
    before: 'Une fenêtre avec cinq cases à cocher.',
    after: 'Une liste latérale qui se coche à mesure, un anneau 3/5, et chaque geste à sa place sur la page.',
    why: 'La liste rappelle ce qui reste sans l’imposer : on peut clore partiellement, mais on sait ce qu’on laisse.',
  },
  'sessions.twoboxes': {
    title: 'Ce que le patient lira, ce qu’il ne lira jamais',
    criteria: ['Nielsen 5 · Prévention des erreurs', 'B&S · Signifiance des codes', 'Éthique · Santé mentale', 'Gestalt · Figure-fond', 'Gestalt · Similarité'],
    before: 'Deux zones de texte identiques, l’une sous l’autre.',
    after: 'Le résumé est clair, bordé de lavande, avec un œil et « Lina le lira ». La note privée est sombre, avec un cadenas doré, en police de carnet.',
    why: 'Écrire une observation clinique dans le résumé serait une faute grave. Tout distingue les deux zones : couleur, icône, libellé, typographie.',
    mind: 'La loi de similarité est utilisée à l’envers : ce qui ne doit jamais être confondu ne se ressemble en rien — clair contre sombre, œil contre cadenas.',
  },

  // ---------------------------------------------------------------- notes privées
  'notes.vault': {
    title: 'Un coffre, pas une page comme les autres',
    criteria: ['B&S · Signifiance des codes', 'Éthique · Santé mentale', 'Gestalt · Figure-fond'],
    before: 'Une page claire semblable aux autres, avec une mention « private ».',
    after: 'Un fond sombre, un cadenas animé, une typographie de carnet ; la phrase « Lina ne verra jamais ce texte » sous la zone d’écriture.',
    why: 'La différence se ressent avant de se lire : le thérapeute sait en un regard qu’il écrit pour lui seul.',
    mind: 'Le fond sombre fait du carnet une figure à part dans l’application : on sait où l’on écrit avant de lire le moindre mot.',
  },
  'notes.history': {
    title: 'Rien n’est écrasé, tout se compare',
    criteria: ['Nielsen 3 · Contrôle et liberté', 'B&S · Gestion des erreurs'],
    before: 'Une liste de versions complètes.',
    after: 'Chaque révision affiche, mot à mot, ce qui a été ajouté (vert) et retiré (barré rouge).',
    why: 'Pour un document clinique, savoir ce qui a changé importe plus que relire chaque version.',
  },

  // ---------------------------------------------------------------- fiches (thérapeute)
  'worksheets.board': {
    title: 'Le trajet d’une fiche, en trois colonnes',
    criteria: ['B&S · Groupement', 'Nielsen 1 · Visibilité de l’état', 'Gestalt · Région commune', 'Gestalt · Continuité'],
    before: 'Trois listes l’une sous l’autre.',
    after: 'À relire → chez le patient → relues : la colonne « à relire » est mise en avant, une fiche en retard est soulignée.',
    why: 'Le tableau se lit dans le sens du flux et met en tête ce qui attend le thérapeute.',
    mind: 'Trois colonnes, trois régions ; lues de gauche à droite, elles forment le trajet d’une fiche (continuité).',
  },
  'worksheets.library': {
    title: 'Voir les questions avant de confier',
    criteria: ['Nielsen 6 · Reconnaître plutôt que se souvenir', 'Nielsen 5 · Prévention des erreurs'],
    before: 'Un titre et un nombre de champs.',
    after: 'Chaque modèle montre ses questions ; la fenêtre « Confier » en affiche l’aperçu tel que le patient le verra.',
    why: 'Confier un exercice sans en voir le contenu oblige à s’en souvenir ; l’aperçu évite de confier le mauvais.',
  },

  // ---------------------------------------------------------------- disponibilités, profil, avis
  'availability.draw': {
    title: 'Dessiner ses disponibilités',
    criteria: ['B&S · Compatibilité', 'Nielsen 7 · Flexibilité', 'Motion · Feedback', 'Cognition · MLT'],
    before: 'Un formulaire par plage : jour, heure de début, heure de fin.',
    after: 'On clique et on glisse sur la semaine ; une plage fantôme montre les heures pendant le geste, puis la plage apparaît et son réglage s’ouvre. Le clavier reste possible.',
    why: 'La manipulation directe correspond à la façon dont on pense un emploi du temps. L’alternative au clavier garantit l’accessibilité.',
    mind: 'Dessiner une plage sur la semaine correspond au modèle mental qu’on a d’un emploi du temps : il n’y a pas de traduction à faire entre ce qu’on veut et ce qu’on saisit.',
  },
  'availability.capacity': {
    title: 'Le nombre de créneaux, en direct',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Motion · Feedback', 'Cognition · MCT'],
    before: 'Aucune indication de l’effet des réglages.',
    after: 'Un compteur « 35 créneaux ouverts par semaine » se recalcule à chaque modification de plage, durée ou pause.',
    why: 'Montrer la conséquence d’un réglage (une pause de 15 min coûte des créneaux) aide à décider.',
    mind: 'Le compteur fait le calcul que le thérapeute devrait faire de tête : combien de séances tiennent dans ces plages.',
  },
  'availability.editor': {
    title: 'Régler une plage sans quitter la semaine',
    criteria: ['B&S · Charge de travail', 'Nielsen 6 · Reconnaître plutôt que se souvenir'],
    before: 'Des champs numériques libres pour la durée et la pause.',
    after: 'Des valeurs usuelles en pastilles (50 min, 10 min), les formats en boutons à icône, et le nombre de créneaux de la plage.',
    why: 'Choisir parmi des valeurs courantes est plus rapide et plus sûr que taper.',
  },
  'availability.savebar': {
    title: 'Des modifications en attente, signalées',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Nielsen 3 · Contrôle et liberté', 'Nielsen 5 · Prévention des erreurs'],
    before: 'Un bouton « Save » en bas de page.',
    after: 'Dès la première modification, une barre monte : « Modifications non enregistrées », Annuler ou Enregistrer. Une erreur (plages qui se chevauchent) bloque l’enregistrement et s’explique.',
    why: 'L’API remplace la semaine entière : il faut savoir qu’un brouillon existe et pouvoir revenir en arrière.',
  },
  'availability.policy': {
    title: 'Des règles réglées par incréments',
    criteria: ['Nielsen 5 · Prévention des erreurs', 'B&S · Charge de travail'],
    before: 'Des champs numériques en minutes.',
    after: 'Des compteurs + / − en heures, et une phrase qui traduit la confirmation automatique.',
    why: 'Les heures sont l’unité naturelle ; les incréments empêchent les valeurs aberrantes.',
  },
  'profile.verify': {
    title: 'La vérification racontée en étapes',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'Nielsen 2 · Langage de l’utilisateur'],
    before: 'Un statut technique (PENDING, IN_REVIEW).',
    after: 'Une frise « À compléter → En revue → Vérifié » et une phrase qui dit ce que cela change pour les patients.',
    why: 'Pour Youssef, jeune diplômé, savoir où en est son dossier et ce qu’il doit faire est plus utile qu’un code.',
  },
  'profile.preview': {
    title: 'Écrire en voyant ce que lira le patient',
    criteria: ['Nielsen 1 · Visibilité de l’état', 'B&S · Guidage', 'Motion · Feedback'],
    before: 'Un formulaire sans aperçu.',
    after: 'La carte exacte des propositions de mise en relation, mise à jour à chaque frappe, et un anneau de complétude qui liste ce qui manque.',
    why: 'Voir le résultat pendant l’écriture (WYSIWYG) guide vers une présentation utile au patient.',
  },
  'profile.credentials': {
    title: 'Des justificatifs demandés au bon moment',
    criteria: ['B&S · Guidage', 'B&S · Gestion des erreurs'],
    before: 'L’erreur arrivait du serveur après l’envoi.',
    after: 'Le numéro d’inscription manquant est signalé avant l’envoi ; après l’envoi, la frise passe « En revue » et une notification annonce la vérification.',
    why: 'Le retour sur le statut de l’envoi ferme la boucle : l’utilisateur n’a pas à revenir vérifier.',
  },
  'reviews.summary': {
    title: 'La note en étoiles, au dixième près',
    criteria: ['B&S · Signifiance des codes', 'Motion · Feedback', 'Gestalt · Clôture'],
    before: 'Une moyenne en chiffres et une liste.',
    after: 'Les étoiles se remplissent jusqu’à 4,6 ; la répartition se dessine barre par barre.',
    why: 'La répartition évite qu’un seul avis négatif paraisse représentatif.',
    mind: 'Une étoile à moitié remplie est lue comme une fraction de l’étoile entière : la clôture fait voir 4,6 sans chiffre.',
  },
  'reviews.report': {
    title: 'Une issue prévue pour un avis injuste',
    criteria: ['Éthique · Santé mentale', 'Nielsen 3 · Contrôle et liberté'],
    before: 'Un lien « Report » sans contexte.',
    after: 'Un bouton discret au survol ; la fenêtre explique que l’avis reste visible pendant l’examen et propose des motifs précis.',
    why: 'Le thérapeute ne peut ni supprimer ni répondre publiquement (anonymat des patients) : il faut une voie claire pour contester.',
  },

  // ---------------------------------------------------------------- fondements
  'foundations.player': {
    title: 'Suivre un geste à travers le processeur humain',
    criteria: ['Cognition · Mémoire sensorielle', 'Cognition · MCT', 'Cognition · MLT', 'Motion · Orientation'],
    before: 'Aucune explication des mécanismes cognitifs mobilisés par l’interface.',
    after: 'Trois scénarios (Lina, Youssef, Habib) parcourent le modèle de Card, Moran et Newell étape par étape ; le schéma met en valeur l’étape en cours et cumule le temps estimé.',
    why: 'Voir l’information passer de l’écran au geste rend concret ce que chaque choix de conception épargne à l’utilisateur.',
    mind: 'Le modèle compte environ 100 ms pour percevoir, 70 ms pour décider, 70 ms pour agir. Une interface ne raccourcit pas ces cycles, mais elle évite d’en ajouter : recherches visuelles, calculs de tête, éléments à retenir.',
  },
};
