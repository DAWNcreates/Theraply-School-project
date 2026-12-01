import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { Prefs } from '../../core/prefs';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';

type StageId = 'ecran' | 'sens' | 'perc' | 'mct' | 'mlt' | 'cog' | 'mot';
type Role = 'PATIENT' | 'THERAPIST';

interface Example {
  label: string;
  role: Role;
  path: string;
  query?: Record<string, string | number>;
}

interface Stage {
  id: StageId;
  name: string;
  short: string;
  measure: string;
  text: string;
  box: { x: number; y: number; w: number; h: number };
  design: Example[];
}

const STAGES: Stage[] = [
  {
    id: 'ecran', name: 'L’écran', short: 'Écran', measure: 'Ce que l’interface montre',
    text: 'Tout commence et finit ici : ce que l’écran affiche, puis ce que le geste y change. La boucle « percevoir – décider – agir » se referme quand l’écran répond.',
    box: { x: 18, y: 175, w: 112, h: 90 },
    design: [
      { label: 'Un retour visible à chaque action (coche qui se dessine, onde au clic)', role: 'PATIENT', path: '/app/check-in' },
      { label: 'Le visage d’humeur qui change pendant le réglage', role: 'PATIENT', path: '/app/check-in' },
    ],
  },
  {
    id: 'sens', name: 'Mémoires sensorielles', short: 'Visuelle · auditive', measure: 'Visuelle ≈ 200 ms · auditive ≈ 1,5 s',
    text: 'Une copie brute et très brève de ce qui est vu (mémoire iconique) ou entendu (mémoire échoïque). Ce qui n’est pas capté nettement ici n’ira pas plus loin : d’où la lisibilité, le contraste et la taille du texte.',
    box: { x: 168, y: 85, w: 172, h: 270 },
    design: [
      { label: 'Trois tailles de texte et un thème contrasté (bouton Aa)', role: 'PATIENT', path: '/account' },
      { label: 'Aucun son : l’application s’ouvre aussi dans le bus ou au travail', role: 'PATIENT', path: '/app' },
      { label: 'Les numéros d’urgence en très grand', role: 'PATIENT', path: '/app/safety' },
    ],
  },
  {
    id: 'perc', name: 'Processeur perceptif', short: 'Reconnaître', measure: '≈ 100 ms par cycle',
    text: 'Identifie formes, couleurs, tailles, mouvements. Certaines propriétés sont traitées en parallèle, sans effort et sans chercher : c’est la perception préattentive. Les lois de la Gestalt décrivent comment ces éléments se regroupent.',
    box: { x: 378, y: 175, w: 142, h: 90 },
    design: [
      { label: 'Le rose, réservé à l’aide immédiate, repéré sans chercher', role: 'PATIENT', path: '/app' },
      { label: 'La couleur de gravité des signaux d’attention', role: 'THERAPIST', path: '/therapist' },
      { label: 'Les curseurs du bilan : rouge → vert, partout le même code', role: 'PATIENT', path: '/app/check-in' },
    ],
  },
  {
    id: 'mct', name: 'Mémoire de travail (MCT)', short: 'Retenir un instant', measure: '7 ± 2 éléments · quelques secondes',
    text: 'L’espace où l’on garde ce dont on a besoin pour la tâche en cours. Il est petit (7 ± 2 éléments selon Miller, plutôt 3 à 4 morceaux en pratique) et s’efface vite sans répétition. Le stress le réduit encore — une raison de plus, ici, de ne rien lui demander d’inutile.',
    box: { x: 558, y: 85, w: 194, h: 125 },
    design: [
      { label: 'Le récapitulatif de réservation garde les choix visibles', role: 'PATIENT', path: '/app/appointments' },
      { label: 'La liste « À faire » sert de mémoire externe', role: 'PATIENT', path: '/app' },
      { label: 'Une question à la fois dans les fiches', role: 'PATIENT', path: '/app/worksheets' },
      { label: 'Le compteur de créneaux calcule à votre place', role: 'THERAPIST', path: '/therapist/availability' },
    ],
  },
  {
    id: 'mlt', name: 'Mémoire à long terme (MLT)', short: 'Savoir durablement', measure: 'Capacité illimitée · durable',
    text: 'Connaissances, habitudes, conventions, visages. Retrouver une information y est plus facile par reconnaissance (on la voit et on la reconnaît) que par rappel (il faut la produire de tête). Une interface cohérente y laisse des automatismes réutilisables.',
    box: { x: 558, y: 245, w: 194, h: 110 },
    design: [
      { label: 'Entrer par un personnage plutôt que par un identifiant', role: 'PATIENT', path: '/app' },
      { label: 'Les patients nommés et dessinés, pas « Patient 3F2A »', role: 'THERAPIST', path: '/therapist/patients' },
      { label: 'L’agenda en semaine, comme sur papier', role: 'THERAPIST', path: '/therapist/schedule' },
    ],
  },
  {
    id: 'cog', name: 'Processeur cognitif', short: 'Décider', measure: '≈ 70 ms par cycle',
    text: 'Compare, interprète, choisit. Chaque élément à garder en MCT, chaque calcul de tête, chaque terme technique à traduire ajoute des cycles : c’est la charge cognitive que l’interface doit alléger.',
    box: { x: 788, y: 175, w: 142, h: 90 },
    design: [
      { label: 'Une phrase qui interprète la courbe (« en hausse — dans le bon sens »)', role: 'PATIENT', path: '/app/insights' },
      { label: 'Le résumé de la journée en une ligne', role: 'THERAPIST', path: '/therapist' },
    ],
  },
  {
    id: 'mot', name: 'Processeur moteur', short: 'Agir', measure: '≈ 70 ms par cycle',
    text: 'Exécute le geste : pointer, cliquer, taper, glisser. La loi de Fitts prédit le temps pour atteindre une cible : il augmente avec la distance et diminue avec la taille. Raccourcis clavier et grandes cibles réduisent ce coût.',
    box: { x: 968, y: 175, w: 134, h: 90 },
    design: [
      { label: 'Cibles d’appel de plus de 80 px dans l’aide immédiate', role: 'PATIENT', path: '/app/safety' },
      { label: 'Carte de patient cliquable en entier', role: 'THERAPIST', path: '/therapist/patients' },
      { label: 'Raccourcis : Ctrl + K, N, H, E', role: 'PATIENT', path: '/app/journal' },
    ],
  },
];

const LINKS: { id: string; d: string }[] = [
  { id: 'c1', d: 'M130,220 L168,220' },
  { id: 'c2', d: 'M340,220 L378,220' },
  { id: 'c3', d: 'M520,220 C540,220 538,148 558,148' },
  { id: 'c6', d: 'M752,148 C772,148 768,220 788,220' },
  { id: 'c7', d: 'M930,220 L968,220' },
  { id: 'c8', d: 'M1035,265 C1035,440 74,440 74,265' },
];

const SCENARIOS: { key: string; title: string; who: string; steps: { stage: StageId; text: string; ms: number }[] }[] = [
  {
    key: 'lina', title: 'Lina note son humeur', who: 'Accueil patient',
    steps: [
      { stage: 'ecran', text: 'Cinq visages s’affichent dans la bannière d’accueil.', ms: 0 },
      { stage: 'sens', text: 'L’image persiste un instant dans la mémoire iconique.', ms: 0 },
      { stage: 'perc', text: 'Les expressions sont reconnues d’un coup, sans lire : c’est préattentif.', ms: 100 },
      { stage: 'mlt', text: 'Le code « sourire = ça va » est déjà connu : rien à apprendre.', ms: 70 },
      { stage: 'mct', text: 'Une seule chose à garder en tête : « plutôt bien ».', ms: 0 },
      { stage: 'cog', text: 'Décision : le quatrième visage.', ms: 70 },
      { stage: 'mot', text: 'Un clic sur une cible de 48 px, proche du regard : la loi de Fitts est favorable.', ms: 70 },
      { stage: 'ecran', text: 'Le bilan s’ouvre avec l’humeur déjà réglée : la boucle se referme.', ms: 0 },
    ],
  },
  {
    key: 'youssef', title: 'Youssef repère le patient à voir', who: 'Tableau de bord thérapeute',
    steps: [
      { stage: 'ecran', text: 'La liste « À surveiller » affiche une carte avec une étiquette orange.', ms: 0 },
      { stage: 'sens', text: 'La scène entière est captée, couleurs comprises.', ms: 0 },
      { stage: 'perc', text: 'L’orange ressort parmi les teintes lavande sans balayage.', ms: 100 },
      { stage: 'mlt', text: 'Le visage et le prénom de Karim sont reconnus, pas un code à décoder.', ms: 70 },
      { stage: 'mct', text: 'Deux éléments seulement : « humeur en baisse », « fiche en retard ».', ms: 0 },
      { stage: 'cog', text: 'Décision : relire son dossier avant la séance.', ms: 70 },
      { stage: 'mot', text: 'Toute la carte est cliquable : une grande cible.', ms: 70 },
      { stage: 'ecran', text: 'Le dossier s’ouvre, les signaux en tête de page.', ms: 0 },
    ],
  },
  {
    key: 'habib', title: 'Habib cherche de l’aide, un soir difficile', who: 'N’importe quel écran',
    steps: [
      { stage: 'ecran', text: 'Le bouton « Aide immédiate » est présent sur chaque écran.', ms: 0 },
      { stage: 'sens', text: 'Avec le texte agrandi, l’information arrive nette malgré la presbytie.', ms: 0 },
      { stage: 'perc', text: 'Le rose, seule couleur chaude de l’interface, est vu sans chercher.', ms: 100 },
      { stage: 'mlt', text: 'Rouge et rose signalent l’urgence : une convention déjà apprise.', ms: 70 },
      { stage: 'mct', text: 'Rien à retenir : le numéro est écrit en très grand.', ms: 0 },
      { stage: 'cog', text: 'Décision : appeler le 190.', ms: 70 },
      { stage: 'mot', text: 'Une carte d’appel de plus de 80 px : peu importe la précision du geste.', ms: 70 },
      { stage: 'ecran', text: 'L’appel part.', ms: 0 },
    ],
  },
];

const GESTALT = [
  { key: 'prox', name: 'Proximité', law: 'Les éléments proches sont perçus comme un groupe.', example: 'La navigation : quatre groupes de liens séparés par de l’espace, sans trait.', role: 'PATIENT' as Role, path: '/app' },
  { key: 'sim', name: 'Similarité', law: 'Les éléments qui se ressemblent (couleur, forme, taille) sont perçus comme liés.', example: 'Les accès partagés avec le thérapeute : même forme, la couleur dit l’état.', role: 'PATIENT' as Role, path: '/app/care' },
  { key: 'region', name: 'Région commune', law: 'Ce qui partage un même fond ou un même cadre va ensemble.', example: 'Une carte par objectif, avec ses petits pas à l’intérieur.', role: 'PATIENT' as Role, path: '/app/goals' },
  { key: 'cont', name: 'Continuité', law: 'L’œil suit les lignes et les alignements, même interrompus.', example: 'La frise du journal, mois après mois.', role: 'PATIENT' as Role, path: '/app/journal' },
  { key: 'clot', name: 'Clôture', law: 'Une forme incomplète est complétée mentalement.', example: 'Les anneaux de progression : on « voit » le cercle à finir.', role: 'PATIENT' as Role, path: '/app/goals' },
  { key: 'destin', name: 'Destin commun', law: 'Ce qui bouge ensemble est perçu comme un tout.', example: 'Les barres d’humeur qui poussent ensemble, les blocs qui apparaissent en cascade.', role: 'PATIENT' as Role, path: '/app/insights' },
  { key: 'fig', name: 'Figure et fond', law: 'On distingue toujours une figure nette sur un fond qui recule.', example: 'Une fenêtre de dialogue sur la page floutée ; le carnet sombre des notes privées.', role: 'THERAPIST' as Role, path: '/therapist/notes' },
];

/**
 * Fondements : les lois de la Gestalt et le modèle du processeur humain.
 *
 * <p>Une page de cours intégrée à la maquette : elle relie chaque principe aux écrans qui
 * l'appliquent. Le schéma reprend le modèle de Card, Moran et Newell (1983) — mémoires sensorielles,
 * processeurs perceptif, cognitif et moteur, mémoire de travail et mémoire à long terme — et
 * propose de « suivre un geste » d'un personnage à travers ces étapes.
 */
@Component({
  selector: 'app-foundations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Reveal],
  template: `
    <div class="page">
      <header class="hero top" appReveal>
        <span class="eyebrow-row">Notes de cours · Interface Homme-Machine</span>
        <h1>Fondements</h1>
        <p class="lead">Ce que l’interface demande à l’esprit de l’utilisateur — et ce qu’elle lui épargne. Chaque principe renvoie aux écrans qui l’appliquent.</p>
        <nav class="toc" aria-label="Sommaire">
          @for (s of sections; track s.id) { <a [href]="'#' + s.id" (click)="go($event, s.id)"><app-icon [name]="s.icon" [size]="15" /> {{ s.label }}</a> }
        </nav>
      </header>

      <!-- ============================================================ processeur humain -->
      <section id="processeur" class="block" appReveal>
        <div class="sec-head">
          <span class="num">1</span>
          <div><h2>Le processeur humain</h2><p class="muted">Card, Moran et Newell (1983) décrivent l’utilisateur comme trois processeurs et des mémoires. Cliquez une étape, ou suivez un geste.</p></div>
        </div>

        <div class="mhp">
          <svg viewBox="0 0 1120 460" role="img" aria-label="Schéma du modèle du processeur humain : écran, mémoires sensorielles, processeur perceptif, mémoire de travail, mémoire à long terme, processeur cognitif, processeur moteur, retour à l’écran.">
            <defs>
              <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrowhead" /></marker>
              <linearGradient id="node-on" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#7E57C2" /><stop offset="1" stop-color="#9C7FD6" /></linearGradient>
            </defs>
            @for (l of links; track l.id) { <path [attr.d]="l.d" class="link" [class.loop]="l.id === 'c8'" marker-end="url(#arr)" /> }
            <path d="M646,210 L646,245" class="link" marker-end="url(#arr)" />
            <path d="M666,245 L666,210" class="link" marker-end="url(#arr)" />
            <text x="555" y="452" class="loop-label" text-anchor="middle">boucle « reconnaître – agir » ≈ 240 ms (100 + 70 + 70)</text>

            @if (!reduced()) {
              @for (l of links; track l.id; let i = $index) {
                <circle r="5" class="spark"><animateMotion [attr.path]="l.d" dur="3.2s" repeatCount="indefinite" [attr.begin]="(i * 0.45) + 's'" /></circle>
              }
            }

            @for (s of stages; track s.id) {
              <g class="node" [class.on]="focus() === s.id" [class.dim]="!!focus() && focus() !== s.id" (click)="select(s.id)" (keydown.enter)="select(s.id)" tabindex="0" role="button" [attr.aria-label]="s.name">
                <rect [attr.x]="s.box.x" [attr.y]="s.box.y" [attr.width]="s.box.w" [attr.height]="s.box.h" rx="18" class="bg" />
                @if (s.id === 'sens') {
                  <rect [attr.x]="s.box.x + 14" y="150" [attr.width]="s.box.w - 28" height="62" rx="12" class="inner" />
                  <rect [attr.x]="s.box.x + 14" y="226" [attr.width]="s.box.w - 28" height="62" rx="12" class="inner" />
                  <text [attr.x]="s.box.x + s.box.w / 2" y="176" text-anchor="middle" class="t2">Visuelle</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" y="195" text-anchor="middle" class="t3">≈ 200 ms</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" y="252" text-anchor="middle" class="t2">Auditive</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" y="271" text-anchor="middle" class="t3">≈ 1,5 s</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" y="118" text-anchor="middle" class="t1">Mémoires</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" y="136" text-anchor="middle" class="t1">sensorielles</text>
                } @else if (s.id === 'mct') {
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 32" text-anchor="middle" class="t1">Mémoire de travail</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 52" text-anchor="middle" class="t3">MCT · 7 ± 2 éléments</text>
                  @for (k of slots; track k) { <rect [attr.x]="s.box.x + 22 + k * 22" [attr.y]="s.box.y + 72" width="16" height="30" rx="5" class="slot" [class.full]="k < mctLoad()" /> }
                } @else if (s.id === 'mlt') {
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 36" text-anchor="middle" class="t1">Mémoire à long terme</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 56" text-anchor="middle" class="t3">MLT · illimitée, durable</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 84" text-anchor="middle" class="t4">reconnaître &gt; rappeler</text>
                } @else {
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 38" text-anchor="middle" class="t1">{{ s.short }}</text>
                  <text [attr.x]="s.box.x + s.box.w / 2" [attr.y]="s.box.y + 60" text-anchor="middle" class="t3">{{ s.id === 'ecran' ? 'stimulus · retour' : s.measure }}</text>
                }
              </g>
            }
            <text x="449" y="160" text-anchor="middle" class="cap">perceptif</text>
            <text x="859" y="160" text-anchor="middle" class="cap">cognitif</text>
            <text x="1035" y="160" text-anchor="middle" class="cap">moteur</text>
          </svg>
        </div>

        <div class="below">
          <div class="player" data-note="foundations.player">
            <p class="eyebrow">Suivre un geste</p>
            <div class="scen">
              @for (sc of scenarios; track sc.key) {
                <button type="button" [class.on]="scenario().key === sc.key" (click)="pick(sc.key)">{{ sc.title }}</button>
              }
            </div>
            <div class="steps">
              @for (st of scenario().steps; track $index; let i = $index) {
                <i [class.done]="i < step()" [class.cur]="i === step()"></i>
              }
            </div>
            <p class="caption-step" aria-live="polite">
              @if (step() >= 0) { <b>{{ stageName(scenario().steps[step()].stage) }}</b> — {{ scenario().steps[step()].text }} }
              @else { {{ scenario().who }} : appuyez sur Lecture pour suivre l’information, de l’écran au geste. }
            </p>
            <div class="row">
              <button type="button" class="play" (click)="playing() ? stop() : play()"><app-icon [name]="playing() ? 'Pause' : 'Play'" [size]="16" /> {{ playing() ? 'Pause' : step() >= scenario().steps.length - 1 ? 'Rejouer' : 'Lecture' }}</button>
              <span class="ms">≈ {{ elapsed() }} ms</span>
            </div>
          </div>

          <div class="detail">
            @if (current(); as s) {
              <p class="eyebrow">{{ s.measure }}</p>
              <h3>{{ s.name }}</h3>
              <p>{{ s.text }}</p>
              <p class="strong small in">Dans la maquette</p>
              <ul class="ex">
                @for (e of s.design; track e.label) {
                  <li>@if (e.role === role) { <a [routerLink]="e.path" [queryParams]="e.query"><app-icon name="ArrowUpRight" [size]="14" /> {{ e.label }}</a> } @else { <span><app-icon name="Dot" [size]="14" /> {{ e.label }} <em>({{ e.role === 'PATIENT' ? 'espace patient' : 'espace thérapeute' }})</em></span> }</li>
                }
              </ul>
            } @else {
              <p class="muted">Cliquez une étape du schéma pour voir ce qu’elle implique pour la conception, et où la maquette en tient compte.</p>
            }
          </div>
        </div>
      </section>

      <!-- ============================================================ système sensoriel -->
      <section id="sensoriel" class="block" appReveal>
        <div class="sec-head">
          <span class="num">2</span>
          <div><h2>Le système sensoriel : ce qui est vu avant d’être lu</h2><p class="muted">Couleur, taille, mouvement et orientation sont détectés en parallèle, en moins de 250 ms, quel que soit le nombre d’éléments. Une combinaison de propriétés, elle, demande une recherche.</p></div>
        </div>
        <div class="pre">
          <figure>
            <div class="field" aria-hidden="true">
              @for (d of dots; track $index; let i = $index) { <i [class.target]="i === targetA()"></i> }
            </div>
            <figcaption><b>Préattentif.</b> Le point rose est trouvé immédiatement, partout dans la grille.</figcaption>
          </figure>
          <figure>
            <div class="field" aria-hidden="true">
              @for (d of dots; track $index; let i = $index) { <i [class.sq]="i % 2 === 0 || i === targetB()" [class.rose]="i % 2 === 1 || i === targetB()"></i> }
            </div>
            <figcaption><b>Recherche sérielle.</b> Le carré rose est caché parmi carrés lavande et ronds roses : il faut parcourir.</figcaption>
          </figure>
        </div>
        <div class="row center"><button type="button" class="ghost" (click)="shuffle()"><app-icon name="Shuffle" [size]="15" /> Changer les positions</button></div>
        <ul class="rules">
          <li><span class="ri"><app-icon name="Palette" [size]="18" /></span><div><b>Une seule couleur qui « saute aux yeux ».</b> Dans une interface lavande, le rose ne sert qu’à l’aide immédiate : il garde son pouvoir d’attraction.</div></li>
          <li><span class="ri"><app-icon name="Eye" [size]="18" /></span><div><b>La couleur n’est jamais seule.</b> Un daltonien ne distingue pas toujours rouge et vert : chaque état est aussi écrit (« 4 · Un peu tendu·e »).</div></li>
          <li><span class="ri"><app-icon name="Move" [size]="18" /></span><div><b>Le mouvement capte l’attention, donc il est rare.</b> Il signale un changement d’état ; avec « Animations réduites », tout reste compréhensible.</div></li>
          <li><span class="ri"><app-icon name="ALargeSmall" [size]="18" /></span><div><b>Lisible avant d’être compris.</b> Trois tailles de texte, un thème contrasté : la mémoire sensorielle ne capte que ce qui est net.</div></li>
        </ul>
      </section>

      <!-- ============================================================ MCT -->
      <section id="mct" class="block" appReveal>
        <div class="sec-head">
          <span class="num">3</span>
          <div><h2>La mémoire de travail (MCT) est petite</h2><p class="muted">Environ 7 ± 2 éléments (Miller, 1956), plutôt 3 à 4 morceaux sans répétition, effacés en quelques secondes. Regrouper les informations en morceaux (« chunking ») permet d’en garder davantage.</p></div>
        </div>
        <div class="chunk">
          <div class="chunk-demo">
            <div class="seg" role="radiogroup" aria-label="Affichage du numéro">
              <button type="button" role="radio" [attr.aria-checked]="!grouped()" [class.on]="!grouped()" (click)="grouped.set(false)">Sans regroupement</button>
              <button type="button" role="radio" [attr.aria-checked]="grouped()" [class.on]="grouped()" (click)="grouped.set(true)">Avec regroupement</button>
            </div>
            <p class="number">@if (grouped()) { +216 · 22 · 418 · 307 } @else { 21622418307 }</p>
            <div class="mem">
              @for (k of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; track k) {
                <span class="cell" [class.full]="k < (grouped() ? 4 : 11)" [class.over]="!grouped() && k >= 7" [style.--k]="k">@if (k < (grouped() ? 4 : 11)) { {{ grouped() ? chunks[k] : digits[k] }} }</span>
              }
            </div>
            <p class="caption">{{ grouped() ? '4 morceaux : ils tiennent dans la mémoire de travail.' : '11 chiffres isolés : au-delà de 7, les premiers s’effacent.' }}</p>
          </div>
          <div>
            <p class="strong">Ce que la maquette retient à la place de l’utilisateur</p>
            <ul class="ex big">
              @for (e of mctExamples; track e.label) {
                <li>@if (e.role === role) { <a [routerLink]="e.path" [queryParams]="e.query"><app-icon name="ArrowUpRight" [size]="14" /> {{ e.label }}</a> } @else { <span><app-icon name="Dot" [size]="14" /> {{ e.label }} <em>({{ e.role === 'PATIENT' ? 'espace patient' : 'espace thérapeute' }})</em></span> }</li>
              }
            </ul>
          </div>
        </div>
      </section>

      <!-- ============================================================ MLT -->
      <section id="mlt" class="block" appReveal>
        <div class="sec-head">
          <span class="num">4</span>
          <div><h2>La mémoire à long terme (MLT) : reconnaître plutôt que rappeler</h2><p class="muted">Sa capacité est illimitée, mais y retrouver une information coûte. Il est bien plus facile de reconnaître ce qu’on voit que de produire de tête ce qu’on cherche.</p></div>
        </div>
        <div class="vs">
          <figure class="recall">
            <p class="lab">Rappel</p>
            <div class="fake-input"><span>Adresse e-mail de démonstration ?</span><i class="caret"></i></div>
            <figcaption>Il faut produire l’information de tête : lent, sujet à l’erreur.</figcaption>
          </figure>
          <span class="arrow"><app-icon name="ArrowRight" [size]="22" /></span>
          <figure class="recog">
            <p class="lab">Reconnaissance</p>
            <div class="faces">@for (n of ['Lina', 'Habib', 'Youssef', 'Amel']; track n; let i = $index) { <span class="face" [style.--i]="i">{{ n }}</span> }</div>
            <figcaption>Il suffit de reconnaître : c’est l’entrée de la maquette.</figcaption>
          </figure>
        </div>
        <ul class="rules">
          <li><span class="ri"><app-icon name="Map" [size]="18" /></span><div><b>Des modèles mentaux existants.</b> L’agenda est une semaine en colonnes, le rendez-vous un billet, le journal une feuille lignée : des schémas déjà en MLT.</div></li>
          <li><span class="ri"><app-icon name="Repeat" [size]="18" /></span><div><b>La cohérence crée des automatismes.</b> Mêmes boutons, mêmes cartes, même place pour chaque chose : ce qui est appris sur un écran sert sur tous les autres.</div></li>
          <li><span class="ri"><app-icon name="Keyboard" [size]="18" /></span><div><b>Deux chemins.</b> Les débutants reconnaissent dans le menu ; les habitués rappellent un mot dans la palette (Ctrl + K).</div></li>
          <li><span class="ri"><app-icon name="Siren" [size]="18" /></span><div><b>Les conventions sont respectées.</b> Rose et rouge pour l’urgence, vert pour « mieux », cadenas pour « privé ».</div></li>
        </ul>
      </section>

      <!-- ============================================================ Gestalt -->
      <section id="gestalt" class="block" appReveal>
        <div class="sec-head">
          <span class="num">5</span>
          <div><h2>Les lois de la Gestalt</h2><p class="muted">La perception organise spontanément ce qu’elle voit en ensembles (Wertheimer, 1923). L’interface s’appuie sur ces regroupements au lieu d’ajouter des traits et des cadres.</p></div>
        </div>
        <div class="laws">
          @for (g of gestalt; track g.key; let i = $index) {
            <article class="law" [appReveal]="i">
              <div class="demo" [attr.data-law]="g.key" aria-hidden="true">
                @if (g.key === 'region') { <span class="box"></span> }
                @for (d of layout(g.key); track $index) { <i [class]="d.c" [style.left.px]="d.x" [style.top.px]="d.y" [style.--dx.px]="d.dx" [style.--k]="$index"></i> }
                @if (g.key === 'clot') { <svg viewBox="0 0 220 110"><circle cx="110" cy="55" r="34" class="dash" /></svg> }
                @if (g.key === 'cont') { <svg viewBox="0 0 220 110" preserveAspectRatio="none"><path d="M10,86 C60,10 120,104 210,24" class="curve" /></svg> }
                @if (g.key === 'fig') { <span class="figure"></span> }
              </div>
              <h3>{{ g.name }}</h3>
              <p class="small">{{ g.law }}</p>
              <p class="small muted ex-line">
                @if (g.role === role) { <a [routerLink]="g.path"><app-icon name="ArrowUpRight" [size]="13" /> {{ g.example }}</a> } @else { {{ g.example }} <em>({{ g.role === 'PATIENT' ? 'espace patient' : 'espace thérapeute' }})</em> }
              </p>
            </article>
          }
        </div>
      </section>

      <footer class="refs" appReveal>
        <p class="eyebrow">Références</p>
        <p class="small muted">Card, S., Moran, T. et Newell, A. (1983). <i>The Psychology of Human-Computer Interaction</i>. · Miller, G. (1956). The magical number seven, plus or minus two. · Cowan, N. (2001). The magical number 4 in short-term memory. · Wertheimer, M. (1923). Lois de l’organisation perceptive (Gestalt). · Treisman, A. et Gelade, G. (1980). A feature-integration theory of attention. · Fitts, P. (1954). The information capacity of the human motor system.</p>
      </footer>
    </div>
  `,
  styles: `
    .top { padding: var(--s-10); margin-bottom: var(--s-8); }
    .top h1 { font-size: 46px; margin: 6px 0; }
    .top .lead { max-width: 680px; color: var(--ink-secondary); }
    .toc { display: flex; flex-wrap: wrap; gap: 8px; margin-top: var(--s-5); }
    .toc a { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 999px; background: var(--glass); border: 1px solid var(--accent-line); color: var(--ink); font-weight: 600; font-size: 13.5px; text-decoration: none !important; transition: transform .25s var(--ease-spring), background var(--fast); }
    .toc a:hover { transform: translateY(-2px); background: var(--surface); }
    .block { margin-bottom: var(--s-12); }
    .sec-head { display: flex; gap: var(--s-4); align-items: flex-start; margin-bottom: var(--s-5); }
    .sec-head h2 { font-size: 26px; }
    .sec-head p { max-width: 780px; margin-top: 4px; }
    .num { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; flex: none; background: var(--grad); color: #fff; font-weight: 800; box-shadow: var(--shadow-glow); }

    .mhp { padding: var(--s-4); border-radius: 26px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-md); overflow-x: auto; }
    .mhp svg { display: block; width: 100%; min-width: 820px; height: auto; }
    .link { fill: none; stroke: var(--accent-line); stroke-width: 3; }
    .link.loop { stroke-dasharray: 6 7; }
    .arrowhead { fill: var(--lav-300); }
    .loop-label { font-size: 13px; fill: var(--ink-tertiary); font-weight: 600; }
    .spark { fill: var(--accent); filter: drop-shadow(0 0 4px rgba(126, 87, 194, .7)); }
    .node { cursor: pointer; transition: opacity .4s var(--ease); outline: none; }
    .node .bg { fill: var(--accent-wash); stroke: var(--accent-line); stroke-width: 2; transition: fill .4s var(--ease), stroke .4s, filter .4s; }
    .node:hover .bg, .node:focus-visible .bg { stroke: var(--accent); }
    .node.on .bg { fill: url(#node-on); stroke: transparent; filter: drop-shadow(0 10px 20px rgba(126, 87, 194, .45)); }
    .node.dim { opacity: .62; }
    .node text { pointer-events: none; transition: fill .4s; }
    .t1 { font-size: 15px; font-weight: 700; fill: var(--ink); }
    .t2 { font-size: 14px; font-weight: 700; fill: var(--accent-ink); }
    .t3 { font-size: 12px; fill: var(--ink-secondary); font-weight: 600; }
    .t4 { font-size: 12.5px; fill: var(--accent-ink); font-style: italic; }
    .inner { fill: var(--surface); stroke: var(--accent-line); }
    .node.on text { fill: #fff; }
    .node.on .inner { fill: rgba(255, 255, 255, .16); stroke: rgba(255, 255, 255, .35); }
    .cap { font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; fill: var(--ink-tertiary); }
    .slot { fill: var(--surface); stroke: var(--accent-line); transition: fill .35s var(--ease-spring); }
    .slot.full { fill: var(--accent); stroke: var(--accent); }
    .node.on .slot { stroke: rgba(255, 255, 255, .6); fill: rgba(255, 255, 255, .15); }
    .node.on .slot.full { fill: #fff; }

    .below { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: var(--s-5); margin-top: var(--s-5); }
    .player, .detail { padding: var(--s-5) var(--s-6); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); }
    .player { background: var(--grad-soft); border-color: var(--accent-line); }
    .scen { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 14px; }
    .scen button { border: 1px solid var(--accent-line); background: var(--surface); border-radius: 999px; padding: 6px 12px; font-size: 13px; font-weight: 600; cursor: pointer; color: var(--ink-secondary); }
    .scen button.on { background: var(--accent); color: #fff; border-color: var(--accent); }
    .steps { display: flex; gap: 5px; margin-bottom: 12px; }
    .steps i { flex: 1; height: 6px; border-radius: 4px; background: var(--glass); transition: background .4s; }
    .steps i.done { background: var(--lav-300); }
    .steps i.cur { background: var(--accent); }
    .caption-step { min-height: 72px; font-size: 15px; line-height: 1.55; }
    .play { display: inline-flex; align-items: center; gap: 8px; border: 0; border-radius: 12px; padding: 10px 18px; background: var(--grad); color: #fff; font-weight: 700; cursor: pointer; box-shadow: var(--shadow-glow); }
    .ms { margin-left: auto; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--accent-ink); }
    .detail h3 { font-size: 20px; margin: 2px 0 8px; }
    .detail p { line-height: 1.6; }
    .in { margin-top: 12px; }
    .ex { display: grid; gap: 4px; margin-top: 6px; }
    .ex a, .ex span { display: inline-flex; align-items: flex-start; gap: 6px; font-size: 14px; }
    .ex em, .ex-line em { color: var(--ink-tertiary); font-size: 12.5px; }
    .ex.big { gap: 8px; }

    .pre { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-5); }
    .pre figure { margin: 0; padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); }
    .field { display: grid; grid-template-columns: repeat(12, 1fr); gap: 10px; padding: 14px; border-radius: 16px; background: var(--bg-sunken); margin-bottom: 10px; }
    .field i { aspect-ratio: 1; border-radius: 50%; background: var(--lav-300); transition: background .4s, border-radius .4s; }
    .field i.target { background: var(--rose); animation: pop .5s var(--ease-spring); }
    .field i.sq { border-radius: 3px; }
    .field i.rose { background: var(--rose); }
    .field i.sq:not(.rose) { background: var(--lav-300); }
    @keyframes pop { from { transform: scale(.3); } }
    .center { justify-content: center; margin: 12px 0 var(--s-5); }
    .ghost { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 12px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
    .rules { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .rules li { display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); font-size: 14px; line-height: 1.55; }
    .ri { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); flex: none; }

    .chunk { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .chunk-demo { padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); display: grid; gap: 14px; }
    .seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); justify-self: start; }
    .seg button { border: 0; background: none; padding: 8px 14px; border-radius: 10px; font-weight: 600; font-size: 13px; cursor: pointer; color: var(--ink-secondary); }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .number { font-size: 30px; font-weight: 800; letter-spacing: .04em; font-variant-numeric: tabular-nums; font-family: var(--font-display); }
    .mem { display: grid; grid-template-columns: repeat(11, 1fr); gap: 6px; }
    .cell { height: 46px; border-radius: 10px; border: 2px dashed var(--line-strong); display: grid; place-items: center; font-weight: 700; font-size: 13px; color: #fff; transition: all .4s var(--ease-spring) calc(var(--k) * 40ms); }
    .cell.full { background: var(--accent); border: 2px solid var(--accent); }
    .cell.over { background: var(--surface-sunken); border-color: var(--line-strong); color: var(--ink-tertiary); text-decoration: line-through; opacity: .6; }
    .vs { display: grid; grid-template-columns: 1fr auto 1fr; gap: var(--s-4); align-items: center; margin-bottom: var(--s-5); }
    .vs figure { margin: 0; padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); display: grid; gap: 10px; }
    .vs .recog { border-color: var(--accent-line); background: var(--grad-soft); }
    .lab { font-size: 12px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-tertiary); }
    .fake-input { display: flex; align-items: center; height: 48px; padding: 0 14px; border-radius: 12px; border: 1.5px solid var(--line-strong); color: var(--ink-tertiary); }
    .caret { width: 2px; height: 22px; background: var(--accent); margin-left: 6px; animation: blink 1s steps(2) infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    .faces { display: flex; gap: 8px; flex-wrap: wrap; }
    .face { padding: 10px 14px; border-radius: 14px; background: var(--surface); border: 1.5px solid var(--accent-line); font-weight: 700; animation: rise .5s var(--ease-out) calc(var(--i) * 120ms) both; }
    .arrow { color: var(--accent); }
    figcaption { font-size: 13.5px; color: var(--ink-secondary); }

    .laws { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--s-4); }
    .law { padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); display: grid; gap: 6px; align-content: start; }
    .law h3 { font-size: 17px; }
    .ex-line a { display: inline-flex; gap: 4px; align-items: flex-start; }
    .demo { position: relative; height: 110px; border-radius: 16px; background: var(--bg-sunken); margin-bottom: 8px; overflow: hidden; }
    .demo i { position: absolute; width: 14px; height: 14px; border-radius: 50%; background: var(--accent); }
    .demo i.sq { border-radius: 4px; background: var(--lav-300); }
    .demo i.gather { animation: gather 4.5s var(--ease-out) infinite alternate; }
    @keyframes gather { 0%, 25% { translate: var(--dx) 0; } 75%, 100% { translate: 0 0; } }
    .demo i.up { animation: rise-fall 2.4s ease-in-out infinite; }
    .demo i.still { background: var(--lav-300); }
    @keyframes rise-fall { 50% { translate: 0 -30px; } }
    .demo svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .dash { fill: none; stroke: var(--accent); stroke-width: 7; stroke-linecap: round; stroke-dasharray: 34 20; animation: spin-dash 9s linear infinite; transform-origin: 110px 55px; }
    @keyframes spin-dash { to { transform: rotate(360deg); } }
    .curve { fill: none; stroke: var(--accent); stroke-width: 9; stroke-dasharray: 1 17; stroke-linecap: round; animation: flow 3s linear infinite; }
    @keyframes flow { to { stroke-dashoffset: -36; } }
    .box { position: absolute; left: 10px; top: 14px; width: 104px; height: 82px; border-radius: 14px; background: var(--accent-tint); border: 1.5px solid var(--accent-line); }
    [data-law='fig'] { background: radial-gradient(circle at 25% 35%, var(--lav-300), transparent 42%), radial-gradient(circle at 78% 72%, var(--accent-line), transparent 45%), var(--bg-sunken); }
    [data-law='fig']::before { content: ''; position: absolute; inset: 0; backdrop-filter: blur(5px); }
    .figure { position: absolute; inset: 22px 46px; border-radius: 14px; background: var(--surface); box-shadow: var(--shadow-lg); animation: float-y 4s ease-in-out infinite; }
    .refs { padding-top: var(--s-5); border-top: 1px solid var(--line); }
    @media (max-width: 960px) { .below, .pre, .rules, .chunk { grid-template-columns: 1fr; } .vs { grid-template-columns: 1fr; } .arrow { justify-self: center; transform: rotate(90deg); } }
  `,
})
export class Foundations {
  private readonly prefs = inject(Prefs);
  protected readonly role: Role = inject(Auth).role() === 'THERAPIST' ? 'THERAPIST' : 'PATIENT';

  protected readonly stages = STAGES;
  protected readonly links = LINKS;
  protected readonly scenarios = SCENARIOS;
  protected readonly gestalt = GESTALT;
  protected readonly slots = [0, 1, 2, 3, 4, 5, 6];
  protected readonly dots = Array.from({ length: 48 }, (_, i) => i);
  protected readonly digits = '21622418307'.split('');
  protected readonly chunks = ['+216', '22', '418', '307'];
  protected readonly sections = [
    { id: 'processeur', label: 'Le processeur humain', icon: 'Cpu' },
    { id: 'sensoriel', label: 'Système sensoriel', icon: 'Eye' },
    { id: 'mct', label: 'Mémoire de travail', icon: 'Layers' },
    { id: 'mlt', label: 'Mémoire à long terme', icon: 'Archive' },
    { id: 'gestalt', label: 'Lois de la Gestalt', icon: 'Shapes' },
  ];
  protected readonly mctExamples: Example[] = [
    { label: 'Le récapitulatif pendant la réservation', role: 'PATIENT', path: '/app/appointments' },
    { label: 'La liste « À faire » de l’accueil', role: 'PATIENT', path: '/app' },
    { label: 'Le compte à rebours avant la séance', role: 'PATIENT', path: '/app' },
    { label: 'Une question à la fois dans les fiches', role: 'PATIENT', path: '/app/worksheets' },
    { label: 'Les règles du mot de passe visibles pendant la frappe', role: 'PATIENT', path: '/app' },
    { label: 'Le code de vérification en six cases', role: 'PATIENT', path: '/account' },
    { label: 'Le brouillon du journal conservé', role: 'PATIENT', path: '/app/journal', query: { ecrire: 1 } },
    { label: 'Le brouillon de séance qui préremplit le résumé', role: 'THERAPIST', path: '/therapist/sessions' },
    { label: 'Le compteur de créneaux ouverts', role: 'THERAPIST', path: '/therapist/availability' },
  ];

  protected readonly reduced = () => this.prefs.reduced();
  protected readonly selected = signal<StageId | null>('mct');
  protected readonly scenario = signal(SCENARIOS[0]);
  protected readonly step = signal(-1);
  protected readonly playing = signal(false);
  protected readonly grouped = signal(false);
  protected readonly targetA = signal(17);
  protected readonly targetB = signal(30);
  private timer = 0;

  /** While a gesture is playing, the diagram follows it; otherwise it shows the stage clicked. */
  protected readonly focus = computed<StageId | null>(() => (this.step() >= 0 ? this.scenario().steps[this.step()].stage : this.selected()));
  protected readonly current = computed(() => STAGES.find((s) => s.id === this.focus()) ?? null);
  protected readonly elapsed = computed(() => this.scenario().steps.slice(0, this.step() + 1).reduce((n, s) => n + s.ms, 0));
  protected readonly mctLoad = computed(() => {
    const st = this.step();
    if (st < 0) return 3;
    return this.scenario().steps[st].stage === 'mct' ? (this.scenario().key === 'youssef' ? 2 : 1) : 3;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  /** Twelve dots, arranged differently for each law. */
  protected layout(key: string): { x: number; y: number; dx: number; c: string }[] {
    const grid = Array.from({ length: 12 }, (_, k) => ({ col: k % 6, row: Math.floor(k / 6) }));
    switch (key) {
      case 'prox':
        // Evenly spaced at first, then drawn into three pairs of columns: groups appear from distance alone.
        return grid.map(({ col, row }) => {
          const x0 = 20 + col * 34, x = 18 + Math.floor(col / 2) * 78 + (col % 2) * 17;
          return { x, y: 34 + row * 30, dx: x0 - x, c: 'gather' };
        });
      case 'sim':
        return grid.map(({ col, row }) => ({ x: 22 + col * 32, y: 34 + row * 30, dx: 0, c: col % 2 ? 'sq' : '' }));
      case 'region':
        return grid.map(({ col, row }) => ({ x: 24 + col * 32, y: 34 + row * 30, dx: 0, c: '' }));
      case 'destin':
        return Array.from({ length: 12 }, (_, k) => ({ x: 14 + k * 17, y: 56, dx: 0, c: k % 3 === 2 ? 'up' : 'still' }));
      default:
        return [];
    }
  }

  protected stageName(id: StageId): string {
    return STAGES.find((s) => s.id === id)?.name ?? '';
  }

  protected select(id: StageId): void {
    this.stop();
    this.step.set(-1);
    this.selected.set(id);
  }

  protected pick(key: string): void {
    this.stop();
    this.scenario.set(SCENARIOS.find((s) => s.key === key) ?? SCENARIOS[0]);
    this.step.set(-1);
  }

  protected play(): void {
    const last = this.scenario().steps.length - 1;
    if (this.step() >= last) this.step.set(-1);
    this.playing.set(true);
    const advance = () => {
      if (this.step() >= last) {
        this.stop();
        return;
      }
      this.step.update((s) => s + 1);
    };
    advance();
    this.timer = window.setInterval(advance, this.prefs.reduced() ? 2600 : 2000);
  }

  protected stop(): void {
    clearInterval(this.timer);
    this.playing.set(false);
  }

  protected shuffle(): void {
    this.targetA.set(Math.floor(Math.random() * 48));
    // The conjunction target must be a square slot that is otherwise lavender, so it is truly hidden.
    let b = Math.floor(Math.random() * 24) * 2;
    if (b === this.targetB()) b = (b + 2) % 48;
    this.targetB.set(b);
  }

  protected go(event: Event, id: string): void {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
