// The four storyboards: three personas, six moments each, ideal journey (the app as designed).
(function () {
  const { room, win, plant, lamp, desk, table, frame, shelf, mug, confetti, sparkle, jasmine, papers, books, armchair, bed, heart, arm, minidev, zoom, person, avatar, phone, tablet, laptop, toast, icon, flower } = D;

  // ------------------------------------------------------------------ the cast
  const L = {
    youssef: { skin: '#D9A27E', hair: 'short', hairColor: '#2B2028', top: '#5867C9', collar: 'shirt', beard: true },
    lina: { skin: '#E6B593', hair: 'long', curly: true, hairColor: '#3A2622', top: '#E58FA6', collar: 'hoodie', earrings: true },
    habib: { skin: '#C98F6B', hair: 'white', hairColor: '#ECE9F2', top: '#8C7660', collar: 'cardigan', glasses: true, mustache: true, old: true },
    amel: { skin: '#E2B18E', hijab: '#9D7FD6', top: '#3FA796', collar: 'round' },
    sarra: { skin: '#DDA884', hair: 'bun', hairColor: '#4A2E26', top: '#5FB88E', collar: 'round', earrings: true },
    salma: { skin: '#E9BC98', hair: 'long', hairColor: '#6B4232', top: '#E9A93C', collar: 'round' },
    mehdi: { skin: '#C68E6A', hair: 'short', hairColor: '#1E1A22', top: '#3FA796', collar: 'round' },
  };
  const C = { rose: '#E07A8B', amber: '#E9A93C', gold: '#D99A1E', lav: '#9C7FD6', teal: '#3FA796', green: '#4FAE7F', sky: '#6A8FD8', blue: '#7A8FBF' };
  const mood = (label, score, face, color) => ({ label, score, face, color });
  const lock = (c = '#7E57C2') => `<span style="display:inline-block;width:14px;height:14px;flex:none">${icon('lock', c, 2.4)}</span>`;
  const checkBig = `<div style="display:grid;place-items:center;margin-top:6px"><div style="width:56px;height:56px;border-radius:50%;background:#3FA796;display:grid;place-items:center;box-shadow:0 8px 18px rgba(63,167,150,.35)"><div style="width:30px;height:30px">${icon('check', '#fff', 3)}</div></div></div>`;
  const center = (html) => `<div style="text-align:center">${html}</div>`;

  // Someone holding a small device, with dashed lines to the enlarged screen on the right.
  function holding(look, { x = 40, y = 130, s = 1.05, expr = 'smile', dev = [246, 258, 28, 48], to = [[470, 26], [470, 390]] } = {}) {
    const sx = x + 160 * s, sy = y + 206 * s, [dx, dy, dw, dh] = dev;
    return person({ ...look, expr, x, y, s }) + arm(sx, sy, dx + dw / 2, dy + dh - 6, look.top, look.skin, -10) + minidev(dx, dy, dw, dh)
      + `<circle cx="${dx + dw / 2}" cy="${dy + dh - 4}" r="13" fill="${look.skin}"/>` + zoom([[dx + dw, dy], [dx + dw, dy + dh]], to);
  }
  const atDesk = (look, expr, extra = '') => person({ ...look, expr, x: 40, y: 122, s: 1.05 }) + desk(8, 336, 714) + extra;

  const BOARDS = [];

  // ================================================================== 1 · Youssef, the new therapist
  BOARDS.push({
    no: 1, file: '01-youssef-inscription.html', short: 'Youssef · inscription',
    kicker: 'Storyboard 1 sur 4 · Thérapeute', title: 'Youssef rejoint Theraply',
    subtitle: "Un jeune psychologue crée son compte, prouve qu'il est diplômé et ouvre son agenda.",
    journey: "Du doute du jeune diplômé à la fierté d'être vérifié : l'inquiétude ne revient qu'au moment des justificatifs.",
    persona: { name: 'Youssef Ben Salah', age: 27, place: 'Tunis', role: 'Psychologue clinicien, jeune diplômé', look: L.youssef,
      situation: "Diplômé d'un master de psychologie clinique depuis trois mois, Youssef cherche ses premiers patients. Il n'a ni cabinet ni réseau.",
      goals: ['Exercer vite, sans louer de cabinet', 'Être reconnu comme un professionnel vérifié', 'Organiser son temps lui-même'],
      fears: ['Les démarches administratives', 'Ne trouver aucun patient'], tech: 4, quote: 'Je veux soigner des gens, pas remplir des formulaires.' },
    panels: [
      { title: 'Diplômé… et maintenant ?', feature: 'Découverte', mood: mood('Incertain', 2, 'worried', C.amber),
        text: "Trois mois après son master, Youssef n'a toujours pas de patients. Un ancien camarade de promotion lui parle de Theraply.",
        svg: room('day') + win(34, 40, 176, 136) + frame(250, 118, 84, 62, 'diploma') + atDesk(L.youssef, 'worried', mug(292, 306)),
        html: laptop(352, 90, 340, 212, U.ab('Theraply', 'Se connecter') + U.ui(U.h('Exercez en ligne, à votre rythme'),
          U.p('Des patients qui vous correspondent, un agenda que vous maîtrisez, des outils pour suivre chaque personne.'),
          U.chips(['Profils vérifiés', 'Séances vidéo et audio', 'Paiement sécurisé']), U.btn('Devenir thérapeute sur Theraply'), U.mini('Inscription gratuite · vérification de votre diplôme'))),
        bubble: [30, 24, 'Exercer en ligne… pourquoi pas ?', { think: true, w: 250, tx: 140 }] },
      { title: 'Un compte en deux minutes', feature: 'Inscription', mood: mood('Curieux', 3, 'smile', C.lav),
        text: 'Il choisit « Thérapeute », accepte les conditions et confirme son numéro de téléphone avec le code reçu par SMS.',
        svg: room('day') + shelf(262, 160, 150) + holding(L.youssef, { expr: 'smile' }),
        html: phone(470, 24, 202, 366, U.ab('Créer un compte') + U.ui(U.seg(['Patient', 'Thérapeute'], 1), U.in('E-mail', 'youssef.bensalah@example.test'),
          U.in('Mot de passe', '••••••••••'), U.in('Téléphone', '+216 •• ••• 482'), U.mini('Code reçu par SMS'), U.otp(['4', '8', '2', '1', '7', '']),
          U.ck("J'accepte les conditions et la politique de confidentialité"), U.btn('Créer mon compte'))),
        bubble: [26, 24, "Un code par SMS : au moins, c'est sérieux.", { w: 240, tx: 120 }] },
      { title: 'Se présenter', feature: 'Profil', mood: mood('Motivé', 3.5, 'smile', C.sky),
        text: "Il renseigne ses spécialités, ses approches, ses langues et ses formats de séance : c'est ce qui permettra de le proposer aux bons patients.",
        svg: room('day') + frame(262, 112, 70, 54, 'art') + atDesk(L.youssef, 'focused', plant(300, 311, .7)),
        html: laptop(334, 76, 370, 226, U.ab('Mon profil', 'Étape 2 sur 3') + U.cols(
          [U.in('Nom affiché', 'Youssef Ben Salah'), U.mini('Spécialités'), U.chips(['Anxiété*', 'Stress*', 'Sommeil*', 'Dépression', 'Deuil']), U.mini('Approches'), U.chips(['TCC*', 'Pleine conscience*', 'Systémique'])],
          [U.mini('Langues'), U.chips(['Français*', 'Anglais*']), U.mini('Formats'), U.chips(['Vidéo*', 'Audio*', 'Messagerie']), U.in('Tarif par séance', '60 DT'), U.btn('Enregistrer')])),
        bubble: [26, 24, "Anxiété, sommeil, TCC… c'est exactement ce que j'ai étudié.", { w: 270, tx: 130 }] },
      { title: "Prouver qu'il est psychologue", feature: 'Justificatifs', mood: mood('Stressé', 2.5, 'worried', C.rose),
        text: "Pour protéger les patients, chaque thérapeute est vérifié : Youssef dépose son diplôme et son autorisation d'exercer.",
        svg: room('day') + frame(256, 112, 80, 60, 'diploma') + atDesk(L.youssef, 'worried', papers(236, 322)),
        html: laptop(340, 80, 362, 222, U.ab('Justificatifs') + U.ui(U.p("Visibles uniquement par l'équipe de vérification."),
          U.row(U.in("N° d'autorisation", 'PSY-2026-0412'), U.in("Valable jusqu'au", '31/12/2028')), U.in('Autorité', 'Ministère de la Santé'),
          U.file('Diplôme — master de psychologie clinique'), U.file("Autorisation d'exercer"), U.btn('Envoyer pour vérification'))),
        bubble: [26, 24, "J'espère que tout est en ordre…", { think: true, w: 230, tx: 120 }] },
      { title: 'Vérifié !', feature: 'Vérification', mood: mood('Fier', 5, 'happy', C.gold),
        text: "Deux jours plus tard, l'équipe de Theraply a contrôlé ses pièces : son profil est vérifié et devient visible des patients.",
        svg: room('day') + confetti(20, 120, 420, 150, 34) + arm(126, 334, 112, 196, L.youssef.top, L.youssef.skin, -16) + arm(266, 334, 288, 196, L.youssef.top, L.youssef.skin, 16)
          + person({ ...L.youssef, expr: 'happy', x: 96, y: 130, s: 1.05 }) + sparkle(70, 150, 1.2) + sparkle(330, 170, .9, '#9C7FD6') + sparkle(360, 120, 1.1),
        html: phone(470, 24, 202, 366, U.ab('Theraply') + U.ui(checkBig, center(U.h('Profil vérifié')), center(U.p('Félicitations Youssef ! Votre profil apparaît désormais dans la recherche des patients.')),
          U.box(U.row(U.av(L.youssef), '<div class="grow"><b>Youssef Ben Salah</b><div class="mini">Psychologue clinicien</div></div>') + `<div style="margin-top:5px">${U.tag('Thérapeute vérifié ✓', 'ok')}</div>`),
          U.chips(['Anxiété', 'Stress', 'Sommeil', 'TCC']), U.btn('Ouvrir mon agenda'))),
        bubble: [24, 24, 'Ça y est, je suis thérapeute vérifié !', { w: 240, tx: 150 }] },
      { title: 'Ouvrir son agenda', feature: 'Disponibilités', mood: mood('Confiant', 4.5, 'smile', C.green),
        text: 'Il ouvre ses créneaux de la semaine et choisit la confirmation automatique : les patients pourront réserver directement.',
        svg: room('day') + win(34, 40, 176, 136) + atDesk(L.youssef, 'smile', mug(292, 306)),
        html: laptop(334, 76, 370, 226, U.ab('Mes disponibilités', 'Afrique/Tunis') + U.ui(
          U.slots(['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'], ['9 h', '10 h', '11 h', '14 h', '15 h', '16 h', '17 h'], (r, c) => (c < 5 && !(r === 2 && c === 2) && !(c === 4 && r > 4)) || (c === 5 && r < 2)),
          U.tg('Confirmer automatiquement les demandes'), U.row('<span class="grow mini">Séances de 50 minutes</span>', U.tag('31 créneaux ouverts')), U.btn('Publier mes créneaux'))),
        bubble: [26, 24, 'Je suis prêt pour mon premier patient.', { w: 240, tx: 130 }] },
    ],
    feedback: {
      quotes: ['Tout est guidé : je savais toujours quelle était l’étape suivante.', 'La vérification me rassure, et elle rassure mes futurs patients.', 'Mon agenda, c’est moi qui le décide.'],
      gives: ['Un compte et un numéro vérifié en quelques minutes', 'Un profil construit pour rencontrer les bons patients', 'Une vérification humaine de son diplôme', 'Un agenda en libre-service, sans secrétariat'],
    },
  });

  // ================================================================== 2 · Youssef and his first patient
  BOARDS.push({
    no: 2, file: '02-youssef-premier-patient.html', short: 'Youssef · 1er patient',
    kicker: 'Storyboard 2 sur 4 · Thérapeute', title: 'Youssef et sa première patiente',
    subtitle: 'De la première réservation au suivi entre les séances.',
    journey: "L'enthousiasme du premier rendez-vous, puis une confiance qui s'installe : chaque outil lui fait gagner du temps pour l'essentiel.",
    persona: { name: 'Youssef Ben Salah', age: 27, place: 'Tunis', role: 'Psychologue vérifié sur Theraply', look: L.youssef, expr: 'happy',
      situation: "Son profil est vérifié et son agenda est ouvert. Il attend sa première patiente, avec un peu de trac.",
      goals: ['Bien préparer chaque séance', 'Garder des notes qui restent à lui', 'Accompagner entre les séances'],
      fears: ['Arriver à une séance sans contexte', 'Voir des informations que le patient n’a pas choisi de donner'], tech: 4, quote: 'La première séance, on ne l’oublie pas.' },
    panels: [
      { title: 'Une première demande', feature: 'Réservation', mood: mood('Enthousiaste', 4.5, 'surprised', C.gold),
        text: 'Mardi matin, une notification : Lina, 18 ans, a réservé une première séance pour jeudi.',
        svg: room('day') + win(262, 40, 150, 120) + holding(L.youssef, { expr: 'surprised' }) + sparkle(300, 250, 1) + sparkle(318, 216, .7, '#9C7FD6'),
        html: phone(470, 24, 202, 366, `<div style="height:100%;background:linear-gradient(165deg,#5B3E9E,#9C7FD6 60%,#E9B8D8);color:#fff;padding:24px 10px 10px;display:flex;flex-direction:column;gap:8px">
          <div style="text-align:center;font-size:38px;font-weight:300;letter-spacing:-1px;line-height:1">09:41</div><div style="text-align:center;font-size:11px;opacity:.9;margin-bottom:6px">mardi 20 octobre</div>
          <div class="box" style="background:rgba(255,255,255,.94);color:#2A2440">${U.row(flower(14), '<b>Theraply</b>', '<span class="mini" style="margin-left:auto">à l’instant</span>')}<div style="margin-top:3px"><b>Nouveau rendez-vous</b><br>Lina B. a réservé jeudi 22 oct. à 14 h (vidéo). Confirmé automatiquement.</div></div>
          <div class="box" style="background:rgba(255,255,255,.82);color:#2A2440">${U.row(flower(14), '<b>Theraply</b>', '<span class="mini" style="margin-left:auto">à l’instant</span>')}<div style="margin-top:3px"><b>Message de Lina B.</b><br>Bonjour, c’est la première fois que je consulte…</div></div></div>`),
        bubble: [26, 24, 'Ma première patiente !', { w: 210, tx: 110 }] },
      { title: 'Préparer la séance', feature: 'Dossier patient', mood: mood('Concentré', 3.5, 'focused', C.sky),
        text: "Il relit ce que Lina a choisi de partager : ses motifs, son objectif et deux entrées de son journal. Rien de plus.",
        svg: room('day') + shelf(218, 172, 110) + atDesk(L.youssef, 'focused', mug(292, 306, false)),
        html: laptop(334, 76, 370, 226, U.ab('Dossier — Lina B.', 'Séance jeudi 14 h') + U.cols(
          [U.mini('Motifs'), U.chips(['Anxiété*', 'Sommeil*', 'Stress des études*']), U.mini('Objectif'), U.box('<b>Mieux dormir avant les examens</b>', 'soft'), U.mini('Préférences'), U.p('Vidéo · français · tarif étudiant')],
          [U.mini('Partagé avec vous'), U.box('<b>Nuit du 12 octobre</b><div class="mini">Journal · partagé par Lina</div>'), U.box("<b>Avant l'oral</b><div class=\"mini\">Journal · partagé par Lina</div>"),
            U.box(U.row(lock(), '<span class="mini">Le reste de son journal reste privé.</span>'), 'soft')])),
        bubble: [26, 24, "Elle partage ce qu'elle veut, et c'est très bien.", { w: 250, tx: 120 }] },
      { title: 'La première séance', feature: 'Séance vidéo', mood: mood('Engagé', 4, 'smile', C.teal),
        text: "Jeudi, 14 h. La séance vidéo commence à l'heure ; Lina raconte ses nuits blanches avant les examens.",
        svg: room('day') + frame(252, 112, 76, 58, 'art') + atDesk({ ...L.youssef, headphones: true }, 'smile', plant(300, 311, .7)),
        html: laptop(334, 70, 370, 232, U.ab('Séance avec Lina B.', '50 min') + `<div class="ui">${U.video({ o: L.lina, e: 'neutral' }, { o: L.youssef }, 'En cours · 18:42')}</div>`),
        bubble: [26, 24, 'Prenons le temps : on a cinquante minutes.', { w: 250, tx: 120 }] },
      { title: 'La note privée', feature: 'Notes privées', mood: mood('Serein', 4, 'calm', C.teal),
        text: "Après la séance, il note ses observations. Ses notes restent strictement privées : ni la patiente ni l'IA ne les lisent.",
        svg: room('eve') + lamp(290, 140) + atDesk(L.youssef, 'calm'),
        html: laptop(340, 76, 364, 226, U.ab('Note privée', 'Séance du 22 octobre') + U.ui(
          U.box(U.row(lock('#5B3E9E'), "<span><b>Visible par vous seul.</b> Jamais par la patiente, jamais par l'IA.</span>"), 'soft'),
          `<div class="box" style="flex:1;line-height:1.55;color:#4A4462">Anxiété anticipatoire avant les examens, ruminations le soir, endormissement tardif.<br><br>Pistes : restructuration des pensées (TCC), routine du coucher, écran coupé à 23 h.</div>`,
          U.btn('Enregistrer la note'))),
        bubble: [26, 24, 'Ici, je peux écrire librement.', { think: true, w: 220, tx: 120 }] },
      { title: 'Un exercice entre deux séances', feature: "Fiches d'exercice", mood: mood('Utile', 4.5, 'smile', C.green),
        text: "Il confie à Lina une fiche d'exercice reliée à son objectif, à remplir avant la prochaine séance.",
        svg: room('day') + win(262, 46, 140, 110) + atDesk(L.youssef, 'smile', books(240, 336)),
        html: laptop(340, 76, 364, 226, U.ab('Assigner une fiche') + U.ui(U.in('Modèle', 'Restructuration des pensées (TCC)'), U.row(U.in('Pour', 'Lina B.'), U.in('À rendre avant', 'lundi 26 oct.')),
          U.in('Objectif lié', 'Mieux dormir avant les examens'), U.p('Trois colonnes : la situation, la pensée automatique, une pensée plus juste.'), U.btn('Envoyer à Lina'))),
        bubble: [26, 24, 'Elle avancera aussi entre nos rendez-vous.', { w: 250, tx: 120 }] },
      { title: 'Le suivi', feature: 'Tableau de bord', mood: mood('Fier', 5, 'happy', C.gold),
        text: 'Trois semaines plus tard, son agenda se remplit. Lina a rempli sa fiche, et son humeur remonte.',
        svg: room('eve') + win(250, 40, 150, 120, { sky: 'eve' }) + atDesk(L.youssef, 'happy', mug(292, 306)),
        html: laptop(334, 76, 370, 226, U.ab('Tableau de bord', 'Semaine du 9 nov.') + U.cols(
          [U.box('<div class="mini">Cette semaine</div><b style="font-size:1.6em">9 séances</b>', 'soft'), U.box('<div class="mini">Lina B.</div><b>Fiche remplie ✓</b>', 'ok'), U.msg("Merci pour jeudi, j'ai mieux dormi.")],
          [U.mini('Humeur de Lina (partagée)'), U.chart([4, 4, 5, 5, 6, 7, 7], { h: 54 }), U.mini('Prochaines séances'), U.box(U.row('<b class="grow">Lina B.</b>', U.tag('jeu. 14 h'))), U.box(U.row('<b class="grow">Karim T.</b>', U.tag('ven. 10 h')))])),
        bubble: [26, 24, "C'est pour ça que j'ai choisi ce métier.", { w: 240, tx: 130 }] },
    ],
    feedback: {
      quotes: ['Je vois l’essentiel avant la séance, sans fouiller.', 'Mes notes restent à moi : c’est une condition de la confiance.', 'Les fiches font vivre la thérapie entre deux rendez-vous.'],
      gives: ['Des réservations qui arrivent seules, déjà confirmées', 'Le contexte choisi par le patient, et seulement lui', 'Des notes privées, isolées de tout le reste', 'Des exercices et un suivi d’humeur entre les séances'],
    },
  });

  // ================================================================== 3 · Lina, anxious student
  BOARDS.push({
    no: 3, file: '03-lina-anxiete.html', short: 'Lina · anxiété',
    kicker: 'Storyboard 3 sur 4 · Patiente', title: 'Lina apprend à apprivoiser son anxiété',
    subtitle: "Une étudiante de 18 ans, des nuits blanches avant les examens, et une aide qu'elle ose enfin demander.",
    journey: "La courbe part du plus bas — une nuit d'angoisse — et remonte à chaque étape où Lina se sent écoutée et garde la main.",
    persona: { name: 'Lina Mansouri', age: 18, place: 'Ariana', role: 'Étudiante en première année', look: L.lina, expr: 'worried', she: true,
      situation: "Depuis la rentrée, Lina dort mal et panique avant chaque examen. Elle n'ose pas en parler à ses parents, qui comptent beaucoup sur ses résultats.",
      goals: ['Comprendre ce qui lui arrive', 'Parler à quelqu’un sans être jugée', 'Une aide compatible avec un budget étudiant'],
      fears: ['Être jugée', 'Que d’autres lisent ce qu’elle écrit'], tech: 5, quote: "J'ai l'impression d'être la seule à paniquer comme ça." },
    panels: [
      { title: 'Les nuits blanches', feature: 'Découverte', night: true, mood: mood('Anxieuse', 1.5, 'worried', C.rose),
        text: "Il est presque 3 h. L'examen est dans deux jours et Lina n'arrive pas à dormir. Une amie lui a parlé de Theraply.",
        svg: room('night') + win(30, 28, 170, 140, { sky: 'night' }) + `<circle cx="252" cy="300" r="120" fill="url(#screenGlow)"/>` + bed(40, 176, 410).back
          + holding(L.lina, { x: 130, y: 132, s: 1, expr: 'worried', dev: [262, 290, 26, 44], to: [[476, 26], [476, 390]] }) + bed(40, 176, 410).front,
        html: phone(476, 24, 196, 366, `<div style="height:100%;display:flex;flex-direction:column;background:linear-gradient(170deg,#F3EEFB,#fff 50%)">
          <div class="row" style="padding:12px 14px 0;font-size:.85em;color:#6E6880"><b>02:47</b><span style="margin-left:auto">●●●</span></div>
          <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:0 14px;text-align:center">${flower(70)}<div class="uh" style="font-size:1.8em">Theraply</div><div class="up">Votre paix, notre priorité.</div></div>
          <div class="ui" style="flex:none;gap:7px">${U.btn('Commencer')}${U.btn2("J'ai déjà un compte")}${U.box('<span class="mini">Besoin d’aide tout de suite ? Appelez le <b>190</b>, jour et nuit.</span>', 'rose')}</div></div>`),
        bubble: [252, 30, 'Et si je ratais tout ?', { think: true, w: 260, tx: 30 }] },
      { title: 'Un questionnaire qui écoute', feature: "Questionnaire d'accueil", mood: mood('Rassurée', 3, 'smile', C.teal),
        text: 'Cinq courtes étapes, à son rythme : ses motifs, ses objectifs, ses préférences. Elle pourra tout modifier plus tard.',
        svg: room('day') + win(262, 40, 150, 120) + plant(420, 306, .9) + holding(L.lina, { expr: 'smile' }),
        html: phone(470, 24, 202, 366, U.ab('Mon profil', 'Étape 2 / 5') + U.ui(U.prog(40), U.h("Qu'est-ce qui vous amène ?"), U.p("Plusieurs réponses possibles. Rien n'est définitif."),
          U.chips(['Anxiété*', 'Sommeil*', 'Stress des études*', 'Relations', 'Humeur', 'Confiance en soi']), U.mini('Comment préférez-vous échanger ?'), U.chips(['Vidéo*', 'Messagerie*', 'Audio']),
          U.row(U.in('Langue', 'Français'), U.in('Budget', 'Tarif étudiant')), U.btn('Continuer'))),
        bubble: [26, 24, 'On me pose les bonnes questions, sans me juger.', { w: 260, tx: 120 }] },
      { title: 'Trois propositions, expliquées', feature: 'Matching expliqué', mood: mood('En confiance', 3.5, 'smile', C.lav),
        text: "Theraply lui propose trois thérapeutes et explique chaque choix. Elle choisit Youssef et décide de ce qu'il pourra voir.",
        svg: room('day') + frame(262, 70, 90, 66, 'art') + holding(L.lina, { expr: 'smile' }) + heart(300, 200, .9),
        html: phone(470, 20, 204, 374, U.ab('Pour vous') + U.ui(U.mini('Une recommandation, pas un avis clinique.'),
          `<div class="box" style="border-color:#BBA5E6;box-shadow:0 4px 12px rgba(126,87,194,.15)">${U.row(U.av(L.youssef), '<div class="grow"><b>Youssef Ben Salah</b><div class="mini">Psychologue · vérifié ✓</div></div>')}
            <div class="box soft" style="margin-top:6px"><b>Pourquoi ce choix ?</b><div class="mini">Spécialisé dans l'anxiété et le sommeil · parle français · séances vidéo · disponible jeudi</div></div></div>`,
          U.tg('Youssef pourra voir ce que je partage'), U.btn('Choisir Youssef'),
          U.box(U.row(U.av(L.salma), '<div class="grow"><b>Salma K.</b><div class="mini">Stress · pleine conscience</div></div>', U.av(L.mehdi))))),
        bubble: [26, 24, "Il connaît bien l'anxiété… et il est libre jeudi !", { w: 250, tx: 120 }] },
      { title: 'La première séance', feature: 'Séance vidéo', mood: mood('Soulagée', 4, 'calm', C.teal),
        text: "Jeudi, 14 h. Pour la première fois, elle raconte ses nuits sans se sentir ridicule. Youssef lui propose un premier exercice.",
        svg: room('day') + win(256, 46, 140, 110) + atDesk(L.lina, 'calm', books(244, 336)),
        html: laptop(334, 70, 370, 232, U.ab('Séance avec Youssef', '50 min') + `<div class="ui">${U.video({ o: L.youssef }, { o: L.lina, e: 'calm' }, 'En cours · 23:10')}</div>`),
        bubble: [26, 24, "Ce n'était pas si effrayant, finalement.", { w: 240, tx: 130 }] },
      { title: 'Écrire pour respirer', feature: 'Journal et humeur', mood: mood('Apaisée', 4, 'calm', C.teal),
        text: 'Chaque soir, elle note son humeur et quelques lignes. Son journal est privé par défaut ; elle partage une entrée quand elle le veut.',
        svg: room('eve') + lamp(372, 140) + win(262, 40, 140, 110, { sky: 'eve' }) + holding(L.lina, { expr: 'calm' }),
        html: phone(470, 20, 204, 374, U.ab('Mon journal', 'Ce soir') + U.ui(U.h("Avant l'oral"),
          `<div class="box soft" style="line-height:1.5">J'ai coupé mon téléphone à 23 h et noté trois pensées. Je me sens plus légère que d'habitude.</div>`,
          U.mini('Mon humeur ce soir'), U.sl('Humeur', 6, 10, '6/10', '#3FA796'), U.sl('Anxiété', 4, 10, '4/10', '#E07A8B'), U.sl('Sommeil', 7, 9, '7 h', '#6A8FD8'),
          U.tg('Partager cette entrée avec Youssef'), U.box(U.row(lock(), '<span class="mini">Privé par défaut : vous choisissez, entrée par entrée.</span>'), 'soft'), U.btn('Enregistrer'))),
        bubble: [26, 24, 'Écrire, ça vide ma tête avant de dormir.', { w: 240, tx: 130 }] },
      { title: 'Un mois plus tard', feature: 'Assistant IA', mood: mood('Confiante', 5, 'happy', C.green),
        text: "Avec son accord, l'assistant l'aide à repérer ce qui marche, à partir de ses propres écrits. Ses examens se sont bien passés.",
        svg: room('day') + win(262, 40, 150, 120) + holding(L.lina, { expr: 'happy' }) + sparkle(330, 210, 1.1) + sparkle(352, 250, .7, '#9C7FD6') + books(330, 342),
        html: phone(470, 20, 204, 374, U.ab('Mon mois', 'Novembre') + U.ui(U.mini('Mon humeur'), U.chart([3, 3, 4, 4, 5, 6, 6, 7], { color: '#3FA796', h: 50 }),
          U.mini('Assistant · avec mon accord'), U.msg("Qu'est-ce qui m'aide à dormir ?", true),
          U.msg("D'après votre journal, les soirs où vous coupez l'écran vers 23 h et notez trois pensées, vous dormez mieux."),
          U.mini('Sources : journal du 12 et du 19 octobre'), U.box("<span class=\"mini\">L'assistant ne remplace pas votre thérapeute.</span>", 'warm'))),
        bubble: [26, 24, "Je sais ce qui m'aide. Et à qui parler.", { w: 240, tx: 120 }] },
    ],
    feedback: {
      quotes: ['Personne ne lit mon journal si je ne le décide pas.', 'Les explications du choix m’ont donné confiance.', 'Voir ma courbe d’humeur remonter, ça motive.'],
      gives: ['Un premier pas possible à 3 h du matin, sans jugement', 'Un thérapeute choisi en connaissance de cause', 'Un journal privé, partagé entrée par entrée', 'Un assistant qui s’appuie sur ses propres écrits, avec son accord'],
    },
  });

  // ================================================================== 4 · Habib, grieving
  const chair = armchair(100, 150, 300);
  BOARDS.push({
    no: 4, file: '04-habib-deuil.html', short: 'Habib · deuil',
    kicker: 'Storyboard 4 sur 4 · Patient', title: 'Habib traverse son deuil',
    subtitle: 'Un instituteur à la retraite, quatre mois après la mort de sa femme, apprivoise une application… et sa peine.',
    journey: "La courbe la plus fragile : elle remonte lentement, replonge un soir difficile, et retrouve des jours plus doux grâce à une présence humaine.",
    persona: { name: 'Habib Gharbi', age: 72, place: 'Sousse', role: 'Instituteur à la retraite, veuf', look: L.habib, expr: 'sad',
      situation: "Fatma, sa femme depuis 46 ans, est décédée il y a quatre mois. Ses enfants vivent loin ; la maison est devenue silencieuse.",
      goals: ['Parler de Fatma à quelqu’un qui comprend', 'Ne pas peser sur ses enfants', 'Une application simple, en grands caractères'],
      fears: ['La technologie', 'Qu’on lui dise d’oublier'], tech: 1, quote: 'Je ne veux pas déranger mes enfants avec mon chagrin.' },
    panels: [
      { title: 'La maison silencieuse', feature: 'Avant Theraply', mood: mood('Triste', 1, 'sad', C.blue),
        text: "Depuis le départ de Fatma, il y a quatre mois, Habib passe ses soirées dans le fauteuil, avec sa photo.",
        svg: room('eve') + win(486, 44, 200, 150, { sky: 'eve' }) + lamp(450, 150) + chair.back + person({ ...L.habib, expr: 'sad', x: 150, y: 130, s: 1 })
          + frame(210, 268, 82, 64, 'couple') + `<circle cx="210" cy="306" r="13" fill="${L.habib.skin}"/><circle cx="292" cy="306" r="13" fill="${L.habib.skin}"/>` + chair.front
          + table(540, 286, 120) + mug(588, 258, true),
        bubble: [26, 26, 'Quarante-six ans ensemble… et maintenant ?', { think: true, w: 250, tx: 180 }] },
      { title: "Sa fille l'aide à commencer", feature: 'Inscription accompagnée', mood: mood('Hésitant', 2, 'neutral', C.amber),
        text: "En visite pour le week-end, sa fille Sarra installe Theraply avec lui. Le texte est agrandi, les étapes sont courtes.",
        svg: room('day') + win(30, 36, 150, 120) + `<rect x="8" y="232" width="440" height="140" rx="40" fill="#A08AD8"/>`
          + person({ ...L.habib, expr: 'neutral', x: 18, y: 140, s: .95 }) + person({ ...L.sarra, expr: 'smile', x: 214, y: 156, s: .9, flip: true })
          + `<rect x="0" y="318" width="456" height="70" rx="30" fill="#8F78CF"/>` + minidev(186, 286, 66, 46, 8)
          + `<circle cx="186" cy="320" r="12" fill="${L.habib.skin}"/><circle cx="252" cy="322" r="12" fill="${L.sarra.skin}"/>` + zoom([[252, 286], [252, 332]], [[470, 28], [470, 384]]),
        html: tablet(470, 26, 236, 360, U.ab('Créer votre compte') + U.ui(U.tg('Texte agrandi'), U.in('Prénom', 'Habib'), U.in('E-mail', 'habib.gharbi@example.test'), U.in('Téléphone', '+216 •• ••• 731'),
          U.ck("J'accepte les conditions"), U.btn('Continuer')), 'big')
          + D.bubble(232, 58, 'Regarde, papa : le texte est plus grand.', { w: 210, tx: 74 }),
        bubble: [20, 22, "Si c'est simple, j'essaie.", { w: 200, tx: 70 }] },
      { title: 'Quelqu’un qui comprend le deuil', feature: 'Matching', mood: mood('Touché', 3, 'smile', C.lav),
        text: "Theraply lui propose Amel, spécialisée dans le deuil, qui accepte les séances audio : il préfère entendre une voix.",
        svg: room('day') + frame(262, 100, 70, 90, 'couple') + plant(410, 306, .9) + holding(L.habib, { expr: 'smile', dev: [238, 262, 50, 40], to: [[440, 28], [440, 388]] }),
        html: tablet(440, 26, 262, 364, U.ab('Thérapeutes pour vous') + U.ui(U.mini('Une recommandation, pas un avis clinique.'),
          `<div class="box" style="border-color:#BBA5E6">${U.row(U.av(L.amel), '<div class="grow"><b>Amel Trabelsi</b><div class="mini">Psychologue · vérifiée ✓</div></div>')}<div style="margin-top:6px">${U.chips(['Deuil', 'Personnes âgées'])}</div></div>`,
          U.box('<b>Pourquoi ce choix ?</b><div class="mini">Spécialisée dans le deuil · séances audio possibles · parle français</div>', 'soft'), U.btn('Choisir Amel')), 'big'),
        bubble: [26, 24, "Elle a l'air douce. Et pas besoin de caméra.", { w: 250, tx: 120 }] },
      { title: 'Parler, enfin', feature: 'Séance audio', mood: mood('Ému', 3, 'tearful', C.lav),
        text: "Pendant la séance, il parle de Fatma pour la première fois depuis l'enterrement. Amel écoute, sans le presser.",
        svg: room('eve') + lamp(56, 150) + chair.back + person({ ...L.habib, expr: 'tearful', x: 150, y: 130, s: 1 }) + minidev(214, 270, 72, 52, 8)
          + `<circle cx="214" cy="306" r="13" fill="${L.habib.skin}"/><circle cx="286" cy="306" r="13" fill="${L.habib.skin}"/>` + chair.front + zoom([[286, 270], [286, 322]], [[452, 34], [452, 384]]),
        html: tablet(452, 32, 252, 352, `<div style="height:100%;background:linear-gradient(170deg,#5B3E9E,#9C7FD6);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px">
          <div style="position:relative;width:104px;height:104px;margin-bottom:10px"><div style="position:absolute;inset:-16px;border-radius:50%;border:2px solid rgba(255,255,255,.35)"></div><div style="position:absolute;inset:-32px;border-radius:50%;border:2px solid rgba(255,255,255,.16)"></div>
          <div class="av" style="width:104px;height:104px;border:4px solid #fff">${avatar(L.amel)}</div></div><b style="font-size:1.4em">Amel Trabelsi</b><span style="opacity:.88">Séance audio · 41:08</span>
          <div class="row" style="gap:16px;margin-top:8px"><span style="width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.22)"></span><span style="width:40px;height:40px;border-radius:50%;background:#E25C73"></span></div></div>`, 'big'),
        bubble: [26, 24, "Ça fait du bien d'en parler à quelqu'un.", { w: 240, tx: 180 }] },
      { title: 'Un soir plus difficile', feature: 'Agent de sécurité', night: true, mood: mood('Soutenu', 2.5, 'neutral', C.blue),
        text: "Un soir, il écrit qu'il n'a plus goût à rien. Theraply lui montre aussitôt des numéros d'aide et prévient Amel, qui l'appelle le lendemain matin.",
        svg: room('night') + lamp(56, 150) + chair.back + person({ ...L.habib, expr: 'sad', x: 150, y: 130, s: 1 }) + minidev(214, 270, 72, 52, 8)
          + `<circle cx="214" cy="306" r="13" fill="${L.habib.skin}"/><circle cx="286" cy="306" r="13" fill="${L.habib.skin}"/>` + chair.front,
        html: tablet(440, 24, 266, 364, U.ab('Mon journal') + U.ui(`<div class="box soft">Je n'ai plus goût à rien sans elle.</div>`,
          `<div class="box rose"><b style="font-size:1.08em">Vous n'êtes pas seul.</b><div style="margin-top:4px">Ce que vous vivez est très lourd. Si vous êtes en danger, appelez le 190, jour et nuit.</div></div>`,
          U.btn('Appeler le 190', 'red'), U.btn2('Écrire à Amel'), U.mini('Amel a été prévenue et vous recontactera.')), 'big')
          + toast(226, 120, 200, 'Le lendemain, 9 h', 'Amel vous appelle.', 'phone', '#3FA796'),
        bubble: [24, 24, "Quelqu'un a entendu. Je ne suis pas seul.", { w: 200, tx: 140 }] },
      { title: 'Des jours plus doux', feature: "Fiche d'exercice · suivi", mood: mood('Apaisé', 4, 'calm', C.teal),
        text: "Les semaines passent. Il écrit des lettres à Fatma, comme Amel le lui a proposé. Le chagrin est là, mais les jours sont plus doux.",
        svg: room('day') + win(250, 36, 170, 130) + jasmine(-6, -4, 1.75) + holding(L.habib, { expr: 'calm', dev: [238, 262, 50, 40], to: [[440, 26], [440, 388]] }) + heart(330, 210, .8, '#E58FA6'),
        html: tablet(440, 24, 266, 364, U.ab('Mon journal') + U.ui(U.h('Lettre à Fatma'), U.mini('Exercice proposé par Amel'),
          `<div class="box soft" style="line-height:1.45">Ma chère Fatma, ce matin j'ai arrosé ton jasmin. Les petits-enfants ont appelé…</div>`,
          U.mini('Mon humeur, 8 semaines'), U.chart([2, 2, 3, 3, 2, 3, 4, 4], { color: '#3FA796', h: 46 }), U.box(U.row('<b class="grow">Prochaine séance</b>', U.tag('mardi 10 h')), 'soft')), 'big'),
        bubble: [150, 26, "Je parle d'elle avec le sourire, maintenant.", { w: 230, tx: 24 }] },
    ],
    feedback: {
      quotes: ['Les grandes lettres, c’est ce qui m’a convaincu d’essayer.', 'J’ai choisi d’entendre une voix, pas de me voir sur un écran.', 'Le soir où ça n’allait pas, quelqu’un a répondu.'],
      gives: ['Une inscription accompagnée, en grands caractères', 'Une thérapeute spécialisée dans le deuil, en séances audio', 'Un filet de sécurité : numéros d’aide et thérapeute prévenue', 'Des exercices qui donnent une place au souvenir'],
    },
  });

  window.BOARDS = BOARDS;
  window.CAST = L;
})();
