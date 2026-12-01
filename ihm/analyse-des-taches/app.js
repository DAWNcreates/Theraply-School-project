/* ==========================================================================
   Theraply task graph — app.js

   tasks.json → Cytoscape graph that follows UML notation:
     - composition (group ◆— task): solid line, filled diamond on the parent
     - dependency (A needs B): dashed line, open arrow to B, label «depends»

   Three views of the same tasks:
     - Fleur   (flower): profiles around the Theraply flower; a click opens a
                profile into its modules, a module into its tasks, a task into
                its steps. One branch open at a time, so it stays calm.
     - Aplatir (grid):   everything open, in aligned columns (one per module).
     - Libre   (float):  a force layout that keeps floating.

   Each node gets an HTML "card" laid over the canvas, so cards can be styled
   and animated with CSS. Cytoscape still handles clicks, drags and zoom.
   ========================================================================== */
(function () {
  'use strict';

  // ---------- Settings (look and behaviour only; no task data here) ----------

  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Card size per element type (graph units, before zoom)
  const NODE_SIZE = {
    root: { w: 190, h: 190 },
    profil: { w: 250, h: 112 },
    module: { w: 240, h: 112 },
    tache: { w: 230, h: 104 },
    etape: { w: 218, h: 98 }
  };

  const STEREOTYPE = { profil: 'profil', module: 'module', tache: 'tâche', etape: 'étape' };

  // Words used when counting children of each type
  const CHILD_WORD = {
    profil: ['module', 'modules'],
    module: ['tâche', 'tâches'],
    tache: ['étape', 'étapes']
  };

  const STATUS_LABEL = { todo: 'À faire', in_progress: 'En cours', done: 'Terminé' };

  // Canvas colours (edges are drawn by Cytoscape, not by CSS)
  const EDGE_COLOR = {
    composition: '#d6c0f5',
    diamond: '#7b2bbe',
    stem: '#e4d3fb',
    dependency: '#b583f0',
    arrow: '#9d4edd',
    label: '#7b2bbe',
    highlight: '#5a199b',
    done: '#d9d0e6'
  };

  const ROOT_ID = '__root'; // the Theraply flower in the middle of the Fleur view

  // Fleur view geometry
  const FLOWER = {
    profileX: 290, // distance of each profile from the central flower
    profileRowGap: 300, // used only if there are more than two profiles
    moduleRadius: 330, // modules sit on an arc around their profile
    moduleSpread: 64, // degrees above and below the horizontal
    moduleStretch: 1.15, // arc a little taller than wide
    columnOffset: 345, // tasks: a column further out from their module
    stepOffset: 315, // steps: a column further out from their task
    gap: 22, // space between cards in a column
    bend: 1 / 1600 // how much a column curves back toward its parent
  };

  // Aplatir view geometry
  const GRID = {
    colWidth: 290, // a column fits a card plus two levels of indent
    gapX: 64,
    gapY: 18,
    rowGap: 90,
    sectionGap: 70,
    labelHeight: 78,
    indent: 30, // sub-items are shifted right, like a tree (see .rail in CSS)
    targetZoom: 0.92,
    margin: 56,
    top: 132
  };

  const DASH_PATTERN = [7, 6];
  const DASH_SPEED = 0.45; // pixels per frame along dependency edges
  const FLOAT_STRENGTH = 0.55; // Libre view: how far nodes drift
  const GRAVITY = 0.004; // Libre view: pull toward the centre
  const LEAVE_MS = 280; // collapse animation length (matches .card.is-leaving)
  const MOVE_MS = 750; // cards gliding to a new place
  const INTRO_MS = 2300; // time the flower blooms before flying to the header
  const SETTLE_MS = 1100; // Libre view: time to spread after a big change
  const MODE_KEY = 'theraply-graph-mode';
  const MODES = ['flower', 'grid', 'float'];

  // ---------- State ----------

  const state = {
    cy: null,
    tasks: [],
    priorities: [],
    byId: new Map(),
    children: new Map(),
    requiredBy: new Map(),
    collapsed: new Set(),
    cards: new Map(),
    layout: null,
    plan: null, // target positions of the current Fleur / Aplatir layout
    animatedEdges: null,
    dashOffset: 0,
    selectedId: null,
    hoverId: null,
    motionOn: !REDUCED_MOTION,
    floatSeeds: new Map(),
    mode: 'flower',
    ficheId: null, // task whose use-case fiche is open
    logo: null // copy of the splash flower, taken before the splash is removed
  };

  const $ = (id) => document.getElementById(id);

  // ---------- Small helpers ----------

  function escapeHtml(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sizeOf(id) {
    if (id === ROOT_ID) return NODE_SIZE.root;
    return NODE_SIZE[state.byId.get(id).type] || NODE_SIZE.tache;
  }

  function kidsOf(id) {
    return state.children.get(id) || [];
  }

  function hasChildren(id) {
    return kidsOf(id).length > 0;
  }

  function isOpen(id) {
    return hasChildren(id) && !state.collapsed.has(id);
  }

  function topLevel() {
    return state.tasks.filter((task) => !task.parent);
  }

  function ancestorsOf(id) {
    const list = [];
    let parent = state.byId.get(id).parent;
    while (parent) {
      list.push(parent);
      parent = state.byId.get(parent).parent;
    }
    return list;
  }

  function descendantsOf(id) {
    return kidsOf(id).flatMap((kid) => [kid, ...descendantsOf(kid)]);
  }

  function siblingsOf(id) {
    const parent = state.byId.get(id).parent;
    const list = parent ? kidsOf(parent) : topLevel().map((task) => task.id);
    return list.filter((other) => other !== id);
  }

  // UML: an abstract use case is not described by scenarios
  function isAbstract(task) {
    return Boolean(task.usecase && task.usecase.nature === 'abstrait');
  }

  function stereotypeOf(task) {
    return isAbstract(task) ? 'tâche abstraite' : STEREOTYPE[task.type] || task.type;
  }

  function countWord(type, n) {
    const words = CHILD_WORD[type] || ['élément', 'éléments'];
    return `${n} ${n > 1 ? words[1] : words[0]}`;
  }

  function priorityKey(priority) {
    return normalize(priority || '').replace(/[^a-z]/g, '');
  }

  // "Patient › Réservation et paiement" — where a task lives
  function pathOf(id) {
    return ancestorsOf(id)
      .reverse()
      .map((ancestor) => state.byId.get(ancestor).title)
      .join(' › ');
  }

  // Copy the flower drawn in the splash (index.html)
  function cloneLogo(extraClass) {
    if (!state.logo) state.logo = document.querySelector('#splash-logo svg').cloneNode(true);
    const svg = state.logo.cloneNode(true);
    svg.classList.remove('logo--bloom');
    if (extraClass) svg.classList.add(extraClass);
    return svg;
  }

  // ---------- Data ----------

  async function loadTasks() {
    const response = await fetch('tasks.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }

  // Build lookup tables: id → task, id → children, id → tasks that need it
  function indexTasks(tasks) {
    state.tasks = tasks;
    tasks.forEach((task) => {
      state.byId.set(task.id, task);
      state.children.set(task.id, []);
      state.requiredBy.set(task.id, []);
    });
    tasks.forEach((task) => {
      if (task.parent) state.children.get(task.parent).push(task.id);
      task.dependsOn.forEach((dep) => state.requiredBy.get(dep).push(task.id));
    });
  }

  // ---------- Graph elements and style ----------

  function buildElements() {
    const root = { group: 'nodes', data: { id: ROOT_ID, w: NODE_SIZE.root.w, h: NODE_SIZE.root.h, shape: 'ellipse' } };
    const nodes = state.tasks.map((task) => {
      const size = sizeOf(task.id);
      return { group: 'nodes', data: { id: task.id, w: size.w, h: size.h, shape: 'round-rectangle' } };
    });

    // Decorative stems from the central flower to each profile (not UML)
    const stems = topLevel().map((task) => ({
      group: 'edges',
      classes: 'stem',
      data: { id: `stem:${task.id}`, source: ROOT_ID, target: task.id }
    }));

    // Composition: source = parent, so the diamond sits on the parent side
    const compositions = state.tasks
      .filter((task) => task.parent)
      .map((task) => ({
        group: 'edges',
        classes: 'composition',
        data: { id: `comp:${task.parent}>${task.id}`, source: task.parent, target: task.id }
      }));

    // Dependency: A needs B → arrow from A pointing to B
    const dependencies = state.tasks.flatMap((task) =>
      task.dependsOn.map((dep) => ({
        group: 'edges',
        classes: 'dependency',
        data: { id: `dep:${task.id}>${dep}`, source: task.id, target: dep }
      }))
    );

    return [root, ...nodes, ...stems, ...compositions, ...dependencies];
  }

  function styleSheet() {
    return [
      {
        // Nodes are invisible hit areas: the HTML cards are drawn on top
        selector: 'node',
        style: {
          width: 'data(w)',
          height: 'data(h)',
          shape: 'data(shape)',
          'background-opacity': 0,
          'border-width': 0,
          'overlay-opacity': 0
        }
      },
      {
        selector: 'edge',
        style: {
          'curve-style': 'bezier',
          'overlay-opacity': 0,
          'transition-property': 'opacity, line-color, width',
          'transition-duration': 250
        }
      },
      {
        selector: 'edge.stem',
        style: { width: 3, 'line-color': EDGE_COLOR.stem, 'curve-style': 'straight' }
      },
      {
        selector: 'edge.composition',
        style: {
          width: 2,
          'line-color': EDGE_COLOR.composition,
          'source-arrow-shape': 'diamond',
          'source-arrow-fill': 'filled',
          'source-arrow-color': EDGE_COLOR.diamond,
          'target-arrow-shape': 'none',
          'arrow-scale': 1.6
        }
      },
      {
        selector: 'edge.dependency',
        style: {
          width: 1.7,
          'line-color': EDGE_COLOR.dependency,
          'line-style': 'dashed',
          'line-dash-pattern': DASH_PATTERN,
          'target-arrow-shape': 'vee',
          'target-arrow-color': EDGE_COLOR.arrow,
          'arrow-scale': 1.3,
          label: '«depends»',
          'font-family': 'DM Sans, system-ui, sans-serif',
          'font-size': 10,
          'font-weight': 600,
          color: EDGE_COLOR.label,
          'text-background-color': '#ffffff',
          'text-background-opacity': 0.95,
          'text-background-padding': 3,
          'text-background-shape': 'roundrectangle',
          'text-border-color': '#ead9ff',
          'text-border-width': 1,
          'text-border-opacity': 1,
          'min-zoomed-font-size': 8
        }
      },
      {
        // Dependencies of hidden tasks, shown on their visible group
        selector: 'edge.meta',
        style: { width: 'mapData(count, 1, 8, 1.7, 4)', opacity: 0.75 }
      },
      {
        // Fleur and Aplatir: dependencies stay in the background until hovered
        selector: 'edge.dependency.faint',
        style: { opacity: 0.08, 'text-opacity': 0 }
      },
      {
        // Steps follow each other: their order stays readable
        selector: 'edge.dependency.step-order',
        style: { opacity: 0.85, 'text-opacity': 1 }
      },
      {
        // Links of the selected task stay visible while its panel is open
        selector: 'edge.is-sel',
        style: {
          opacity: 0.95,
          'text-opacity': 1,
          'line-color': EDGE_COLOR.arrow,
          'target-arrow-color': EDGE_COLOR.highlight
        }
      },
      {
        selector: 'edge.to-done',
        style: { 'line-color': EDGE_COLOR.done, 'target-arrow-color': EDGE_COLOR.done }
      },
      {
        selector: 'edge.is-dim',
        style: { opacity: 0.06 }
      },
      {
        selector: 'edge.is-hl',
        style: {
          opacity: 1,
          'text-opacity': 1,
          width: 2.8,
          'line-color': EDGE_COLOR.highlight,
          'target-arrow-color': EDGE_COLOR.highlight,
          'z-index': 10
        }
      },
      {
        // Aplatir: composition is drawn as an HTML tree rail (see .rail),
        // so the canvas line is hidden. Last rule, so hover cannot bring it back.
        selector: 'edge.composition.tree',
        style: { opacity: 0 }
      }
    ];
  }

  function createGraph(elements) {
    return cytoscape({
      container: $('cy'),
      elements,
      style: styleSheet(),
      minZoom: 0.15,
      maxZoom: 2.5,
      boxSelectionEnabled: false,
      autounselectify: true
    });
  }

  // ---------- HTML cards ----------

  // Icons carry their own size and colours, so they stay small outlines
  // even if the stylesheet is missing or stale
  const ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"';
  const PERSON_ICON = `<svg ${ICON_ATTRS} width="30" height="30"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>`;
  const CLOCK_ICON = `<svg ${ICON_ATTRS} width="13" height="13"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`;

  function cardHtml(task) {
    const kids = kidsOf(task.id).length;
    const info = task.type === 'profil' || task.type === 'module'
      ? `<button class="card__info" type="button" tabindex="-1" data-info="${task.id}" title="Fiche du groupe" aria-label="Fiche du groupe">i</button>`
      : '';
    const badge = kids
      ? `<span class="card__badge">${countWord(task.type, kids)} <span class="card__chevron">▸</span></span>`
      : '';
    return `
      <span class="card__accent"></span>
      <div class="card__top">
        <span class="card__stereo">«${stereotypeOf(task)}»</span>
        ${cardTopRight(task)}
      </div>
      <div class="card__title">${task.type === 'profil' ? PERSON_ICON : ''}${escapeHtml(task.title)}</div>
      <div class="card__foot">${cardFootLeft(task)}${badge}${info}</div>`;
  }

  // Priority for tasks, reference for the others
  function cardTopRight(task) {
    if (task.priority) {
      return `<span class="prio prio--${priorityKey(task.priority)}">${escapeHtml(task.priority)}</span>`;
    }
    return `<span class="card__ref">${escapeHtml(task.ref || '')}</span>`;
  }

  function cardFootLeft(task) {
    if (task.frequency) return `<span class="card__extra">${CLOCK_ICON}${escapeHtml(task.frequency)}</span>`;
    if (task.actions) return `<span class="card__extra">${task.actions.length} actions</span>`;
    return '<span class="card__extra"></span>';
  }

  function createCard(task) {
    const size = sizeOf(task.id);
    const node = document.createElement('div');
    node.className = `node node--${task.type}`;
    node.style.width = size.w + 'px';
    node.style.height = size.h + 'px';
    node.style.display = 'none';

    // Tree rail used in the Aplatir view: ◆ under the parent, elbow into this card
    const rail = document.createElement('span');
    rail.className = 'rail';
    rail.innerHTML = '<span class="rail__diamond"></span>';
    node.appendChild(rail);

    const card = document.createElement('div');
    card.className = `card card--${task.type} status-${task.status}`;
    if (task.priority) card.classList.add('prio-' + priorityKey(task.priority));
    if (task.type === 'tache' && hasChildren(task.id)) card.classList.add('has-scenario');
    if (isAbstract(task)) card.classList.add('is-abstract');
    card.innerHTML = cardHtml(task);
    node.appendChild(card);
    return { node, card, w: size.w, h: size.h, visible: false };
  }

  // The central flower: the Theraply logo with a short invitation under it
  function createRootCard() {
    const size = NODE_SIZE.root;
    const node = document.createElement('div');
    node.className = 'node node--root';
    node.style.width = size.w + 'px';
    node.style.height = size.h + 'px';
    node.style.display = 'none';
    const card = document.createElement('div');
    card.className = 'card card--root';
    card.appendChild(cloneLogo('logo--alive'));
    const label = document.createElement('span');
    label.className = 'root__hint';
    label.textContent = 'Choisissez un profil';
    card.appendChild(label);
    node.appendChild(card);
    return { node, card, w: size.w, h: size.h, visible: false };
  }

  function renderCards() {
    const layer = $('card-layer');
    const lanes = document.createElement('div');
    lanes.id = 'lane-layer';
    lanes.className = 'lanes';
    layer.appendChild(lanes); // first child: section headings sit under the cards

    const root = createRootCard();
    state.cards.set(ROOT_ID, root);
    layer.appendChild(root.node);

    state.tasks.forEach((task) => {
      const entry = createCard(task);
      state.cards.set(task.id, entry);
      layer.appendChild(entry.node);
    });
    // Profiles pop in one after the other when the intro ends
    topLevel().forEach((task, i) => state.cards.get(task.id).card.style.setProperty('--delay', `${350 + i * 160}ms`));
  }

  // Keep every card glued to its node (runs after each Cytoscape frame)
  function syncCards() {
    const zoom = state.cy.zoom();
    state.cy.nodes().forEach((node) => {
      const entry = state.cards.get(node.id());
      if (!entry.visible) return;
      const p = node.renderedPosition();
      const x = p.x - (entry.w * zoom) / 2;
      const y = p.y - (entry.h * zoom) / 2;
      entry.node.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    });
    syncGrid(zoom);
    syncLanes(zoom);
  }

  // Move the dotted background with pan and zoom, so the canvas feels physical
  function syncGrid(zoom) {
    const pan = state.cy.pan();
    let size = 28 * zoom;
    while (size < 16) size *= 2; // keep the dots readable when zoomed out
    const stage = $('stage').style;
    stage.setProperty('--grid-size', `${size}px`);
    stage.setProperty('--grid-x', `${pan.x}px`);
    stage.setProperty('--grid-y', `${pan.y}px`);
  }

  // Section headings live in graph coordinates, under the cards
  function syncLanes(zoom) {
    const pan = state.cy.pan();
    $('lane-layer').style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  }

  // ---------- Visibility (open / closed groups) ----------

  function isVisible(id) {
    if (id === ROOT_ID) return state.mode === 'flower';
    // Aplatir: profiles become section headings instead of cards
    if (state.mode === 'grid' && !state.byId.get(id).parent) return false;
    return ancestorsOf(id).every((ancestor) => !state.collapsed.has(ancestor));
  }

  // The node that stands in for a hidden task: its top-most closed ancestor
  function visibleRep(id) {
    let rep = id;
    ancestorsOf(id).forEach((ancestor) => {
      if (state.collapsed.has(ancestor)) rep = ancestor;
    });
    return rep;
  }

  function visibleIds() {
    const ids = state.tasks.filter((task) => isVisible(task.id)).map((task) => task.id);
    if (isVisible(ROOT_ID)) ids.push(ROOT_ID);
    return new Set(ids);
  }

  function setNodeVisible(node, visible) {
    const entry = state.cards.get(node.id());
    node.style('display', visible ? 'element' : 'none');
    entry.visible = visible;
    entry.node.style.display = visible ? '' : 'none';
    entry.card.classList.remove('is-leaving');
  }

  function applyVisibility() {
    const cy = state.cy;
    const visible = visibleIds();
    cy.batch(() => {
      cy.nodes().forEach((node) => setNodeVisible(node, visible.has(node.id())));
      cy.edges().not('.meta').forEach((edge) => {
        const shown = visible.has(edge.source().id()) && visible.has(edge.target().id());
        edge.style('display', shown ? 'element' : 'none');
      });
      rebuildMetaEdges(visible);
      markDoneTargets();
    });
    state.cards.forEach((entry, id) => entry.card.classList.toggle('is-expanded', id !== ROOT_ID && isOpen(id)));
    document.body.classList.toggle('flower-idle', !topLevel().some((task) => isOpen(task.id)));
    state.animatedEdges = cy.edges('.dependency').filter((edge) => edge.visible() && !edge.hasClass('to-done'));
  }

  // A dependency whose end is hidden is re-drawn between the visible groups,
  // so closing a group never hides the fact that two branches depend on each other.
  function rebuildMetaEdges(visible) {
    const cy = state.cy;
    cy.remove('edge.meta');
    const counts = new Map();
    state.tasks.forEach((task) =>
      task.dependsOn.forEach((dep) => {
        if (visible.has(task.id) && visible.has(dep)) return; // the real edge is shown
        const from = visibleRep(task.id);
        const to = visibleRep(dep);
        if (from === to || !visible.has(from) || !visible.has(to)) return;
        if (state.byId.get(from).dependsOn.includes(to)) return;
        const key = `${from}>${to}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      })
    );
    const faint = state.mode !== 'float' ? ' faint' : '';
    cy.add(
      [...counts].map(([key, count]) => {
        const [source, target] = key.split('>');
        return { group: 'edges', classes: 'dependency meta' + faint, data: { id: `meta:${key}`, source, target, count } };
      })
    );
  }

  // Edges pointing to a finished task stop moving and turn grey;
  // edges between two steps of the same scenario show the order
  function markDoneTargets() {
    state.cy.edges('.dependency').forEach((edge) => {
      const target = state.byId.get(edge.target().id());
      const source = state.byId.get(edge.source().id());
      edge.toggleClass('to-done', target.status === 'done');
      edge.toggleClass('step-order', source.type === 'etape' && target.type === 'etape');
    });
  }

  // Change which groups are open, with entering / leaving animations
  function changeCollapsed(mutate) {
    const before = visibleIds();
    mutate();
    const after = visibleIds();
    const entering = [...after].filter((id) => !before.has(id));
    const leaving = [...before].filter((id) => !after.has(id));

    placeEntering(entering, before);
    if (leaving.length && !REDUCED_MOTION) {
      animateLeaving(leaving);
      setTimeout(refreshGraph, LEAVE_MS);
    } else {
      refreshGraph();
    }
  }

  function refreshGraph() {
    applyVisibility();
    startLayout();
    // Re-apply the hover highlight so new cards are lit, not dimmed
    const hovered = state.hoverId && state.cy.getElementById(state.hoverId);
    if (hovered && hovered.visible()) {
      state.hoverId = null;
      highlightNeighborhood(hovered);
    }
  }

  // New cards start on their parent, then glide out to their place (a bloom)
  function placeEntering(ids, before) {
    const groups = new Map(); // anchor id → entering ids
    ids.forEach((id) => {
      if (id === ROOT_ID) return;
      const anchorId = ancestorsOf(id).find((ancestor) => before.has(ancestor)) || id;
      if (!groups.has(anchorId)) groups.set(anchorId, []);
      groups.get(anchorId).push(id);
    });
    groups.forEach((group, anchorId) => {
      const anchor = state.cy.getElementById(anchorId).position();
      group.forEach((id, i) => {
        // Libre: start on a ring so the force layout untangles them quickly
        const ring = state.mode === 'float' ? 1 : 0;
        const angle = (i / group.length) * Math.PI * 2;
        state.cy.getElementById(id).position({
          x: anchor.x + Math.cos(angle) * 200 * ring,
          y: anchor.y + Math.sin(angle) * 120 * ring
        });
        state.cards.get(id).card.style.setProperty('--delay', `${Math.min(i, 12) * 45}ms`);
      });
    });
  }

  // Leaving cards shrink into the node that will stand in for them
  function animateLeaving(ids) {
    ids.forEach((id) => {
      if (id === ROOT_ID) return;
      const from = state.cy.getElementById(id).position();
      const to = state.cy.getElementById(visibleRep(id)).position();
      const card = state.cards.get(id).card;
      card.style.setProperty('--to-x', `${to.x - from.x}px`);
      card.style.setProperty('--to-y', `${to.y - from.y}px`);
      card.classList.add('is-leaving');
    });
  }

  // Open or close a group. In the Fleur view only one branch is open at a
  // time: opening a group closes its brothers and sisters.
  function toggleCollapse(id) {
    if (!hasChildren(id)) return;
    const opening = state.collapsed.has(id);
    changeCollapsed(() => {
      if (!opening) {
        closeBranch(id);
        return;
      }
      state.collapsed.delete(id);
      if (state.mode === 'flower') siblingsOf(id).forEach(closeBranch);
    });
    if (state.mode === 'flower') frameAfterToggle(id, opening);
  }

  // Close a group and everything inside it
  function closeBranch(id) {
    [id, ...descendantsOf(id)].forEach((each) => {
      if (hasChildren(each)) state.collapsed.add(each);
    });
  }

  // Profiles open, modules closed: the overview used by the Libre view
  function openProfilesOnly() {
    state.tasks.forEach((task) => closeBranch(task.id));
    topLevel().forEach((task) => state.collapsed.delete(task.id));
  }

  function closeAll() {
    changeCollapsed(() => state.tasks.forEach((task) => closeBranch(task.id)));
    if (state.mode === 'flower') setTimeout(() => frameIds(null), 60);
    else setTimeout(() => fitGraph(900), LEAVE_MS + (state.mode === 'float' ? SETTLE_MS : 60));
  }

  // ---------- Layouts ----------

  function startLayout(animate = true) {
    if (state.mode === 'flower') runPreset(flowerPlan(), animate);
    else if (state.mode === 'grid') layoutGrid(animate);
    else startForceLayout();
  }

  // Glide every visible card to a computed position
  function runPreset(positions, animate) {
    state.plan = { positions };
    if (state.layout) state.layout.stop();
    state.layout = state.cy.nodes(':visible').layout({
      name: 'preset',
      positions: (node) => positions[node.id()] || node.position(),
      animate: animate && !REDUCED_MOTION,
      animationDuration: MOVE_MS,
      animationEasing: 'ease-in-out-cubic',
      fit: false
    });
    state.layout.run();
  }

  // ---------- Fleur view ----------

  // Positions of every visible card around the central flower. Profiles on
  // the left and right; each open branch grows outward on its own side.
  function flowerPlan() {
    const positions = { [ROOT_ID]: { x: 0, y: 0 } };
    const profiles = topLevel();
    const perSide = Math.ceil(profiles.length / 2);
    profiles.forEach((profile, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2) - (perSide - 1) / 2;
      const pos = { x: side * FLOWER.profileX, y: row * FLOWER.profileRowGap };
      positions[profile.id] = pos;
      if (isOpen(profile.id)) placeArc(profile.id, pos, side, positions);
    });
    return positions;
  }

  // Modules on an arc around their profile. The open module turns to the
  // middle of the arc, facing outward, so its tasks have room.
  function placeArc(parentId, anchor, side, positions) {
    const kids = kidsOf(parentId);
    const open = kids.find(isOpen);
    const order = open ? rotateToMiddle(kids, open) : kids;
    order.forEach((id, k) => {
      const t = order.length === 1 ? 0 : k / (order.length - 1) - 0.5; // -0.5 … 0.5
      const angle = (t * 2 * FLOWER.moduleSpread * Math.PI) / 180;
      const pos = {
        x: anchor.x + side * FLOWER.moduleRadius * Math.cos(angle),
        y: anchor.y + FLOWER.moduleRadius * Math.sin(angle) * FLOWER.moduleStretch
      };
      positions[id] = pos;
      if (isOpen(id)) placeColumn(id, pos, side, positions, FLOWER.columnOffset);
    });
  }

  // Reorder a list (as a circle) so that `id` lands in the middle slot
  function rotateToMiddle(list, id) {
    const n = list.length;
    const shift = list.indexOf(id) - Math.floor((n - 1) / 2);
    return list.map((_, k) => list[(k + shift + n) % n]);
  }

  // Children of an open card in a column further out, gently curved back
  // toward their parent like the petals of a flower
  function placeColumn(parentId, anchor, side, positions, offset) {
    const kids = kidsOf(parentId);
    const heights = kids.map((id) => sizeOf(id).h);
    const total = heights.reduce((sum, h) => sum + h, 0) + FLOWER.gap * (kids.length - 1);
    let y = anchor.y - total / 2;
    kids.forEach((id, k) => {
      const centerY = y + heights[k] / 2;
      const dy = centerY - anchor.y;
      const pos = { x: anchor.x + side * (offset - dy * dy * FLOWER.bend), y: centerY };
      positions[id] = pos;
      y += heights[k] + FLOWER.gap;
      if (isOpen(id)) placeColumn(id, pos, side, positions, FLOWER.stepOffset);
    });
  }

  // After a bloom, frame the open group with its children; after a close,
  // frame everything that is still visible
  function frameAfterToggle(id, opened) {
    if (!opened) {
      frameIds(null);
      return;
    }
    const task = state.byId.get(id);
    const ids = [id, ...kidsOf(id)];
    if (task.parent) ids.push(task.parent);
    else ids.push(ROOT_ID);
    frameIds(ids);
  }

  // Move the camera so the given cards (at their target positions) fit in
  // the free space: below the header, above the toolbar, left of the panel
  function frameIds(ids) {
    const plan = state.plan;
    if (!plan) return;
    const list = (ids || Object.keys(plan.positions)).filter((id) => plan.positions[id]);
    if (!list.length) return;
    const box = boundsOf(list, plan.positions);
    const view = freeView();
    const zoom = Math.min(view.w / box.w, view.h / box.h, 1.05);
    const pan = {
      x: view.x + view.w / 2 - (box.x1 + box.w / 2) * zoom,
      y: view.y + view.h / 2 - (box.y1 + box.h / 2) * zoom
    };
    moveCamera({ zoom, pan }, MOVE_MS);
  }

  function boundsOf(ids, positions) {
    const pad = 70;
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    ids.forEach((id) => {
      const p = positions[id];
      const s = sizeOf(id);
      x1 = Math.min(x1, p.x - s.w / 2);
      y1 = Math.min(y1, p.y - s.h / 2);
      x2 = Math.max(x2, p.x + s.w / 2);
      y2 = Math.max(y2, p.y + s.h / 2);
    });
    return { x1: x1 - pad, y1: y1 - pad, w: x2 - x1 + pad * 2, h: y2 - y1 + pad * 2 };
  }

  // The part of the screen not covered by the header, toolbar or panel
  function freeView() {
    const cy = state.cy;
    const panel = $('panel');
    const panelOpen = panel.classList.contains('is-open') && window.innerWidth > 600;
    const right = panelOpen ? panel.offsetWidth + 24 : 0;
    const top = window.innerWidth > 600 ? 104 : 84;
    const bottom = 86;
    return { x: 0, y: top, w: Math.max(cy.width() - right, 200), h: Math.max(cy.height() - top - bottom, 200) };
  }

  function moveCamera(viewport, duration) {
    if (!duration || REDUCED_MOTION) state.cy.viewport(viewport);
    else state.cy.animate(viewport, { duration, easing: 'ease-in-out-cubic' });
  }

  // ---------- Aplatir view (columns) ----------

  // A card and its visible sub-items, depth first, each with its depth
  function stackOf(rootId) {
    const stack = [];
    const walk = (id, depth) => {
      stack.push({ id, depth });
      if (state.collapsed.has(id)) return;
      kidsOf(id).forEach((kid) => walk(kid, depth + 1));
    };
    walk(rootId, 0);
    return stack;
  }

  function stackHeight(stack) {
    const cards = stack.reduce((sum, { id }) => sum + sizeOf(id).h, 0);
    return cards + GRID.gapY * (stack.length - 1);
  }

  // How many columns fit the screen at a comfortable zoom
  function gridColumns() {
    const room = (state.cy.width() - GRID.margin * 2) / GRID.targetZoom + GRID.gapX;
    return Math.max(1, Math.floor(room / (GRID.colWidth + GRID.gapX)));
  }

  // Cards of one column: the module on top, its tasks and steps below, indented
  function placeStack(stack, x0, y0, positions) {
    let y = y0;
    stack.forEach(({ id, depth }) => {
      const size = sizeOf(id);
      positions[id] = { x: x0 + depth * GRID.indent + size.w / 2, y: y + size.h / 2 };
      y += size.h + GRID.gapY;
    });
  }

  // One section per profile, one column per module. Rows are aligned:
  // a row is as tall as its tallest column.
  function gridPlan() {
    const cols = gridColumns();
    const step = GRID.colWidth + GRID.gapX;
    const positions = {};
    const sections = [];
    let y = 0;
    let width = 0;
    topLevel().forEach((profile) => {
      const members = kidsOf(profile.id);
      const sectionWidth = Math.min(cols, members.length) * step - GRID.gapX;
      width = Math.max(width, sectionWidth);
      sections.push({ id: profile.id, y, width: sectionWidth });
      y += GRID.labelHeight;
      for (let start = 0; start < members.length; start += cols) {
        const row = members.slice(start, start + cols).map(stackOf);
        row.forEach((stack, col) => placeStack(stack, col * step, y, positions));
        y += Math.max(...row.map(stackHeight)) + GRID.rowGap;
      }
      y += GRID.sectionGap;
    });
    return { positions, sections, width, height: y, rails: railsFor(positions) };
  }

  // Each visible sub-item gets a rail from the card above it (its parent or
  // previous sibling) down to its own middle. Heights are in graph units.
  function railsFor(positions) {
    const rails = {};
    Object.keys(positions).forEach((id) => {
      const task = state.byId.get(id);
      if (!task.parent || !positions[task.parent]) return;
      const siblings = kidsOf(task.parent);
      const prev = siblings[siblings.indexOf(id) - 1];
      const parentBottom = positions[task.parent].y + sizeOf(task.parent).h / 2;
      const top = prev ? positions[prev].y : parentBottom;
      rails[id] = { height: positions[id].y - top, first: !prev };
    });
    return rails;
  }

  function applyRails(rails) {
    state.cards.forEach((entry, id) => {
      const rail = rails && rails[id];
      entry.node.classList.toggle('has-rail', Boolean(rail));
      entry.node.classList.toggle('rail-first', Boolean(rail && rail.first));
      if (rail) entry.node.style.setProperty('--rail-h', `${rail.height}px`);
    });
  }

  function layoutGrid(animate = true) {
    const plan = gridPlan();
    runPreset(plan.positions, animate);
    state.plan = plan;
    renderLanes(plan.sections);
    applyRails(plan.rails);
  }

  // Section headings ("Patient · 5 modules · 31 tâches"), reused between
  // reflows so they slide to their new place instead of blinking
  function renderLanes(sections) {
    const layer = $('lane-layer');
    if (layer.children.length !== sections.length) {
      layer.innerHTML = sections.map((section, i) => laneHtml(section, i)).join('');
    }
    sections.forEach((section, i) => {
      const lane = layer.children[i];
      lane.style.top = `${section.y}px`;
      lane.style.width = `${section.width}px`;
    });
  }

  function laneHtml(section, i) {
    const profile = state.byId.get(section.id);
    const modules = kidsOf(profile.id);
    const tasks = modules.reduce((sum, id) => sum + kidsOf(id).length, 0);
    return `<div class="lane" style="--delay:${i * 140}ms">
      <span class="lane__title">${escapeHtml(profile.title)}</span>
      <span class="lane__count">${countWord('profil', modules.length)} · ${countWord('module', tasks)}</span>
    </div>`;
  }

  // Frame the columns: as wide as the screen allows, starting under the header
  function alignGridView(duration) {
    const plan = state.plan;
    if (!plan || !plan.sections) return;
    const cy = state.cy;
    const zoom = Math.min(Math.max((cy.width() - GRID.margin * 2) / plan.width, 0.45), 1.05);
    moveCamera({ zoom, pan: { x: (cy.width() - plan.width * zoom) / 2, y: GRID.top } }, duration);
  }

  // The wheel scrolls like a page in every view; Ctrl + wheel (or a pinch) zooms
  function onWheel(event) {
    if (!state.cy) return;
    event.preventDefault();
    event.stopPropagation(); // keep Cytoscape from zooming
    const cy = state.cy;
    if (event.ctrlKey || event.metaKey) {
      const box = $('cy').getBoundingClientRect();
      const level = Math.min(Math.max(cy.zoom() * Math.exp(-event.deltaY * 0.0015), cy.minZoom()), cy.maxZoom());
      cy.zoom({ level, renderedPosition: { x: event.clientX - box.left, y: event.clientY - box.top } });
    } else {
      // Shift + wheel scrolls sideways on a mouse without a horizontal wheel
      const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
      const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
      cy.panBy({ x: -dx, y: -dy });
    }
    if (state.mode === 'grid') clampGridPan();
  }

  // Scrolling stops at the first and last row
  function clampGridPan() {
    const plan = state.plan;
    if (!plan || !plan.sections) return;
    const cy = state.cy;
    const zoom = cy.zoom();
    const pan = cy.pan();
    const clamp = (value, a, b) => Math.min(Math.max(value, Math.min(a, b)), Math.max(a, b));
    cy.pan({
      x: clamp(pan.x, GRID.margin - plan.width * zoom + 200, cy.width() - GRID.margin - 200),
      y: clamp(pan.y, cy.height() - 140 - plan.height * zoom, GRID.top)
    });
  }

  // ---------- Libre view (force layout that keeps floating) ----------

  // Spread the first nodes on a golden-angle spiral so cola starts untangled
  function placeSpiral() {
    [...visibleIds()].forEach((id, i) => {
      const radius = 90 * Math.sqrt(i + 1);
      const angle = i * 2.39996;
      state.cy.getElementById(id).position({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    });
  }

  function startForceLayout() {
    state.plan = null;
    if (state.layout) state.layout.stop();
    state.layout = state.cy.elements(':visible').layout({
      name: 'cola',
      animate: !REDUCED_MOTION,
      infinite: !REDUCED_MOTION, // keeps running: nodes float and react to drags
      fit: false,
      randomize: false,
      centerGraph: false,
      avoidOverlap: true,
      handleDisconnected: false,
      nodeSpacing: 22,
      edgeLength: (edge) => (edge.hasClass('composition') ? 150 : 290),
      maxSimulationTime: 4000
    });
    state.layout.run();
  }

  // Each frame, nudge the nodes inside the cola solver, which then relaxes
  // the graph again: a slow personal drift (the float) and a soft pull toward
  // the centre, stronger vertically on wide screens.
  function floatNodes() {
    const step = (time) => {
      requestAnimationFrame(step);
      if (state.mode !== 'float') return;
      const descent = state.motionOn && state.layout && state.layout.adaptor && state.layout.adaptor._descent;
      if (!descent) return;
      const movable = movableColaNodes(descent);
      driftNodes(descent, movable, time / 1000);
      pullToCenter(descent, movable);
    };
    requestAnimationFrame(step);
  }

  // Visible, not-dragged nodes with their index in the cola solver
  function movableColaNodes(descent) {
    const list = [];
    state.cy.nodes(':visible').forEach((node) => {
      const cola = node.scratch('cola');
      if (!cola || cola.index === undefined || cola.index >= descent.x[0].length || node.grabbed()) return;
      list.push({ id: node.id(), i: cola.index });
    });
    return list;
  }

  function driftNodes(descent, movable, t) {
    movable.forEach(({ id, i }) => {
      const seed = floatSeed(id);
      descent.x[0][i] += Math.cos(t * seed.speed + seed.phase) * FLOAT_STRENGTH;
      descent.x[1][i] += Math.sin(t * seed.speed * 0.8 + seed.phase) * FLOAT_STRENGTH;
    });
  }

  function pullToCenter(descent, movable) {
    if (!movable.length) return;
    const [xs, ys] = descent.x;
    const cx = movable.reduce((sum, { i }) => sum + xs[i], 0) / movable.length;
    const cy = movable.reduce((sum, { i }) => sum + ys[i], 0) / movable.length;
    const aspect = Math.min(Math.max(window.innerWidth / window.innerHeight, 0.6), 2.2);
    movable.forEach(({ i }) => {
      xs[i] += (cx - xs[i]) * (GRAVITY / aspect);
      ys[i] += (cy - ys[i]) * (GRAVITY * aspect);
    });
  }

  function floatSeed(id) {
    if (!state.floatSeeds.has(id)) {
      state.floatSeeds.set(id, { speed: 0.5 + Math.random() * 0.5, phase: Math.random() * Math.PI * 2 });
    }
    return state.floatSeeds.get(id);
  }

  // Dependency edges "flow" toward the task they need while it is not done
  function animateEdges() {
    const period = DASH_PATTERN[0] + DASH_PATTERN[1];
    const step = () => {
      requestAnimationFrame(step);
      if (!state.motionOn || !state.animatedEdges) return;
      state.dashOffset = (state.dashOffset - DASH_SPEED) % period;
      state.cy.batch(() => state.animatedEdges.style('line-dash-offset', state.dashOffset));
    };
    requestAnimationFrame(step);
  }

  function setMotion(on) {
    state.motionOn = on;
    document.body.classList.toggle('motion-paused', !on);
    const button = $('btn-motion');
    button.setAttribute('aria-pressed', String(!on));
    button.title = on ? 'Mettre le mouvement en pause' : 'Relancer le mouvement';
  }

  // ---------- Switching views ----------

  function setMode(mode, animate = true) {
    state.mode = mode;
    MODES.forEach((each) => {
      document.body.classList.toggle(`mode-${each}`, each === mode);
      $(`mode-${each}`).setAttribute('aria-pressed', String(each === mode));
    });
    document.body.style.setProperty('--mode-index', MODES.indexOf(mode));
    state.cy.batch(() => {
      state.cy.edges('.composition').toggleClass('tree', mode === 'grid');
      state.cy.edges('.dependency').toggleClass('faint', mode !== 'float');
    });
    if (mode === 'flower') state.tasks.forEach((task) => closeBranch(task.id)); // a fresh flower
    if (mode === 'grid') state.collapsed.clear(); // Aplatir: everything open
    if (mode === 'float') openProfilesOnly(); // Libre: a calm overview, not a web
    if (mode !== 'grid') {
      $('lane-layer').innerHTML = '';
      applyRails(null);
    }
    if (mode === 'float') placeSpiral();
    applyVisibility();
    startLayout(animate);
    frameMode(animate);
    rememberMode(mode);
  }

  function frameMode(animate) {
    if (state.mode === 'flower') frameIds(null);
    else if (state.mode === 'grid') alignGridView(animate ? 800 : 0);
    else if (animate) setTimeout(() => fitGraph(900), SETTLE_MS);
    else fitGraph();
  }

  function rememberMode(mode) {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch (error) {
      // storage can be blocked (private window): the choice is just not remembered
    }
  }

  function savedMode() {
    try {
      const mode = localStorage.getItem(MODE_KEY);
      return MODES.includes(mode) ? mode : 'flower';
    } catch (error) {
      return 'flower';
    }
  }

  // ---------- Camera ----------

  function fitGraph(duration) {
    if (!state.cy) return;
    if (state.mode === 'grid') {
      alignGridView(duration);
      return;
    }
    if (state.mode === 'flower') {
      frameIds(null);
      return;
    }
    const eles = state.cy.elements(':visible');
    if (!duration) state.cy.fit(eles, 110);
    else state.cy.animate({ fit: { eles, padding: 110 } }, { duration, easing: 'ease-in-out-cubic' });
  }

  // Bring a node to the middle of the free space (left of the panel)
  function centerOn(id, zoomLevel) {
    const cy = state.cy;
    const node = cy.getElementById(id);
    if (!node.visible()) return;
    const zoom = zoomLevel || Math.max(cy.zoom(), 0.85);
    const view = freeView();
    const p = (state.plan && state.plan.positions[id]) || node.position();
    moveCamera({ zoom, pan: { x: view.x + view.w / 2 - p.x * zoom, y: view.y + view.h / 2 - p.y * zoom } }, 650);
  }

  // If the panel now covers a card, slide the view so the card stays visible
  function keepVisible(id) {
    const node = state.cy.getElementById(id);
    if (!node.visible()) return;
    const view = freeView();
    const x = node.renderedPosition().x;
    if (x < view.x + 60 || x > view.x + view.w - 60) centerOn(id, state.cy.zoom());
  }

  // Open what hides the task, select it, show its card and fly to it
  function focusTask(id) {
    const hiddenBy = ancestorsOf(id).filter((ancestor) => state.collapsed.has(ancestor));
    if (hiddenBy.length) {
      changeCollapsed(() =>
        hiddenBy.forEach((ancestor) => {
          state.collapsed.delete(ancestor);
          if (state.mode === 'flower') siblingsOf(ancestor).forEach(closeBranch);
        })
      );
    }
    clearHighlight();
    selectTask(id);
    if (state.byId.get(id).type === 'tache') openFiche(id);
    else openPanel(id);
    setTimeout(() => centerOn(id), hiddenBy.length ? LEAVE_MS + 150 : 0);
  }

  // ---------- Hover highlight and selection ----------

  function highlightNeighborhood(node) {
    const hood = node.closedNeighborhood(':visible');
    state.cy.batch(() => {
      state.cy.edges().addClass('is-dim').removeClass('is-hl');
      hood.edges().removeClass('is-dim').addClass('is-hl');
    });
    state.cards.forEach((entry, id) => entry.card.classList.toggle('is-dim', !hood.getElementById(id).length));
    state.cards.get(node.id()).card.classList.add('is-hover');
    state.hoverId = node.id();
  }

  function clearHighlight() {
    if (!state.hoverId) return;
    state.hoverId = null;
    state.cy.edges().removeClass('is-dim is-hl');
    state.cards.forEach((entry) => entry.card.classList.remove('is-dim', 'is-hover'));
  }

  function selectTask(id) {
    if (state.selectedId) state.cards.get(state.selectedId).node.classList.remove('is-selected');
    state.selectedId = id;
    state.cy.edges('.is-sel').removeClass('is-sel');
    if (!id) return;
    state.cards.get(id).node.classList.add('is-selected');
    state.cy.getElementById(id).connectedEdges('.dependency').addClass('is-sel');
  }

  // A click: groups open (bloom), tasks and steps show their card.
  // A task with a detailed scenario also opens its steps.
  function onNodeTap(id) {
    if (id === ROOT_ID) {
      closeAll();
      return;
    }
    const task = state.byId.get(id);
    const isGroup = task.type === 'profil' || task.type === 'module';
    if (isGroup) {
      toggleCollapse(id);
      return;
    }
    selectTask(id);
    if (task.type === 'tache') openFiche(id);
    else openPanel(id);
    if (hasChildren(id)) toggleCollapse(id);
    else if (task.type !== 'tache') setTimeout(() => keepVisible(id), 320);
  }

  // ---------- Use-case fiche (UML / DDS), opened by a click on a task ----------

  const SCENARIO_TABS = [
    { key: 'nominal', label: 'Nominal' },
    { key: 'alternatives', label: 'Alternatif' },
    { key: 'exceptions', label: 'Exception' }
  ];

  function openFiche(id, tab = 'nominal') {
    closePanel();
    state.ficheId = id;
    selectTask(id);
    $('fiche-body').innerHTML = ficheHtml(state.byId.get(id));
    $('fiche-body').scrollTop = 0;
    renderFicheNav(id);
    showTab(tab);
    const fiche = $('fiche');
    fiche.hidden = false;
    requestAnimationFrame(() => fiche.classList.add('is-open'));
    document.body.classList.add('fiche-open');
  }

  function closeFiche() {
    const fiche = $('fiche');
    if (!state.ficheId) return;
    state.ficheId = null;
    fiche.classList.remove('is-open');
    document.body.classList.remove('fiche-open');
    setTimeout(() => {
      if (!state.ficheId) fiche.hidden = true;
    }, REDUCED_MOTION ? 0 : 320);
    selectTask(null);
  }

  // Tasks of the same module, in the order of the document
  function ficheSiblings(id) {
    return kidsOf(state.byId.get(id).parent);
  }

  function renderFicheNav(id) {
    const list = ficheSiblings(id);
    const i = list.indexOf(id);
    const prev = list[i - 1];
    const next = list[i + 1];
    $('fiche-prev').disabled = !prev;
    $('fiche-next').disabled = !next;
    $('fiche-prev').dataset.goto = prev || '';
    $('fiche-next').dataset.goto = next || '';
    $('fiche-prev-title').textContent = prev ? state.byId.get(prev).title : '';
    $('fiche-next-title').textContent = next ? state.byId.get(next).title : '';
    $('fiche-position').textContent = `${i + 1} / ${list.length}`;
  }

  function ficheHtml(task) {
    const uc = task.usecase || { nature: 'abstrait' };
    const blocks = [ficheHeader(task, uc), ficheIdentity(task, uc)];
    if (uc.nature === 'abstrait') blocks.push(ficheAbstract());
    else blocks.push(ficheConditions(uc), ficheScenarios(uc));
    blocks.push(ficheRelations(task));
    return blocks.filter(Boolean).map((html, i) => `<section class="fiche__section" style="--i:${i}">${html}</section>`).join('');
  }

  function ficheHeader(task, uc) {
    const origin = uc.origin === 'document'
      ? '<span class="origin origin--doc">Issu du document</span>'
      : uc.origin
        ? '<span class="origin origin--draft" title="Rédigé à partir des tableaux 5.1, à valider">Proposé — à valider</span>'
        : '';
    return `
      <p class="fiche__kicker">Fiche de cas d’utilisation · ${escapeHtml(uc.code || task.id)}</p>
      <p class="fiche__stereo">«${uc.nature === 'abstrait' ? 'cas d’utilisation abstrait' : 'cas d’utilisation'}»</p>
      <h2 class="fiche__title${uc.nature === 'abstrait' ? ' is-abstract' : ''}" id="fiche-title">${escapeHtml(task.title)}</h2>
      <div class="fiche__meta">
        <span class="fiche__path">${escapeHtml(pathOf(task.id))}</span>
        ${origin}
      </div>`;
  }

  // The DDS identification table
  function ficheIdentity(task, uc) {
    const level = task.priority && state.priorities.find((p) => p.level === task.priority);
    const rows = [
      ['Acteur principal', uc.actor],
      ['Acteurs secondaires', uc.secondary && uc.secondary.length ? uc.secondary.join(', ') : uc.actor ? 'Aucun' : ''],
      ['Description', task.description],
      ['Objectif', uc.objective ? capitalize(uc.objective) : ''],
      ['Priorité', task.priority
        ? `<span class="prio prio--${priorityKey(task.priority)}">${escapeHtml(task.priority)}</span>${level ? ` <span class="muted">${escapeHtml(level.interface)}</span>` : ''}`
        : '', true],
      ['Fréquence', task.frequency],
      ['Source', task.source]
    ].filter(([, value]) => value);
    return `<h3>Identification</h3>
      <dl class="idtable">${rows
        .map(([label, value, html]) => `<div><dt>${label}</dt><dd>${html ? value : escapeHtml(value)}</dd></div>`)
        .join('')}</dl>`;
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function ficheAbstract() {
    return `<div class="callout">
      <strong>Cas d’utilisation abstrait</strong>
      <p>Selon les règles UML, un cas abstrait n’est pas décrit par des scénarios : il regroupe des
      comportements que décrivent les cas d’utilisation concrets. Son nom est écrit en italique.</p>
    </div>`;
  }

  function ficheConditions(uc) {
    const list = (items) => `<ul class="bullets">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    return `<div class="conditions">
      <div class="conditions__box conditions__box--pre"><h3>Préconditions</h3>${list(uc.preconditions)}</div>
      <div class="conditions__box conditions__box--post"><h3>Postconditions</h3>${list(uc.postconditions)}</div>
    </div>`;
  }

  // Three scenarios in tabs: nominal, alternatif, exception
  function ficheScenarios(uc) {
    const tabs = SCENARIO_TABS.map(
      ({ key, label }) => `<button class="tab" type="button" role="tab" data-tab="${key}" aria-selected="false">
        ${label}<span class="tab__count">${(uc[key] || []).length}</span></button>`
    ).join('');
    const panels = SCENARIO_TABS.map(({ key }) => `<div class="tabpanel" role="tabpanel" data-panel="${key}" hidden>${scenarioList(key, uc[key] || [])}</div>`).join('');
    return `<h3>Scénarios</h3>
      <div class="tabs" role="tablist"><span class="tabs__pill" aria-hidden="true"></span>${tabs}</div>
      ${panels}
      ${uc.note ? `<p class="fiche__note">${escapeHtml(uc.note)}</p>` : ''}`;
  }

  function scenarioList(key, items) {
    if (!items.length) return '<p class="muted">Aucun scénario de ce type.</p>';
    if (key === 'nominal') {
      return `<ol class="flow">${items
        .map((step, i) => `<li style="--s:${i}"><span class="flow__num">${i + 1}</span><div>
            <p>${escapeHtml(step.text)}</p>
            ${step.actions && step.actions.length ? `<ul class="flow__actions">${step.actions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>` : ''}
          </div></li>`)
        .join('')}</ol>`;
    }
    return `<ul class="cases cases--${key}">${items.map((item, i) => caseItem(item, i)).join('')}</ul>`;
  }

  // "2a. Text" → a small step badge followed by the text
  function caseItem(text, i) {
    const m = text.match(/^(\d+[a-z])\.\s*(.+)$/);
    const badge = m ? m[1] : `${i + 1}`;
    return `<li style="--s:${i}"><span class="cases__code">${escapeHtml(badge)}</span><p>${escapeHtml(m ? m[2] : text)}</p></li>`;
  }

  function ficheRelations(task) {
    const chip = (id, why) => {
      const other = state.byId.get(id);
      return `<button class="relation" type="button" data-goto="${id}" title="${escapeHtml(why || '')}">
        <span class="relation__title">${escapeHtml(other.title)}</span>
        <span class="relation__where">${escapeHtml(pathOf(id))}</span></button>`;
    };
    const needs = task.dependsOn.map((id) => chip(id, task.dependsOnReasons && task.dependsOnReasons[id]));
    const toward = reasonsToward(task.id);
    const neededBy = state.requiredBy.get(task.id)
      .filter((id) => state.byId.get(id).type === 'tache')
      .map((id) => chip(id, toward[id]));
    if (!needs.length && !neededBy.length) return '';
    return `<h3>Relations «depends»</h3><div class="relations">
      ${needs.length ? `<div><h4>Dépend de</h4>${needs.join('')}</div>` : ''}
      ${neededBy.length ? `<div><h4>Requis par</h4>${neededBy.join('')}</div>` : ''}
    </div>`;
  }

  function showTab(key) {
    const body = $('fiche-body');
    const tabs = [...body.querySelectorAll('.tab')];
    if (!tabs.length) return;
    tabs.forEach((tab, i) => {
      const active = tab.dataset.tab === key;
      tab.setAttribute('aria-selected', String(active));
      if (active) body.querySelector('.tabs').style.setProperty('--tab-index', i);
    });
    body.querySelectorAll('.tabpanel').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== key;
    });
  }

  function onFicheKey(event) {
    if (event.key === 'Escape') closeFiche();
    if (event.key === 'ArrowLeft' && $('fiche-prev').dataset.goto) openFiche($('fiche-prev').dataset.goto);
    if (event.key === 'ArrowRight' && $('fiche-next').dataset.goto) openFiche($('fiche-next').dataset.goto);
    const tab = SCENARIO_TABS[Number(event.key) - 1];
    if (tab) showTab(tab.key);
  }

  function bindFiche() {
    $('fiche-close').addEventListener('click', closeFiche);
    $('fiche-backdrop').addEventListener('click', closeFiche);
    $('fiche').addEventListener('click', (event) => {
      const tab = event.target.closest('[data-tab]');
      if (tab) showTab(tab.dataset.tab);
      const link = event.target.closest('[data-goto]');
      if (link && link.dataset.goto) {
        const id = link.dataset.goto;
        if (link.classList.contains('relation')) {
          closeFiche();
          focusTask(id);
        } else {
          openFiche(id);
        }
      }
    });
  }

  // ---------- Details panel ----------

  function openPanel(id) {
    const task = state.byId.get(id);
    const body = $('panel-body');
    body.innerHTML = panelHtml(task);
    body.scrollTop = 0;
    const panel = $('panel');
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
  }

  function closePanel() {
    const panel = $('panel');
    panel.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    selectTask(null);
  }

  function panelHtml(task) {
    const sections = [
      panelHeader(task),
      panelDescription(task),
      panelList('Remarque', task.note ? [task.note] : [], 'note'),
      panelList('Tableau de bord recommandé (5.4)', task.dashboard || []),
      panelList('Actions', task.actions || []),
      panelChildren(task),
      panelList('Cas d’utilisation (5.2)', task.useCases || []),
      panelParent(task),
      panelLinks('Dépend de', task.dependsOn, task.dependsOnReasons),
      panelLinks('Requis par', state.requiredBy.get(task.id), reasonsToward(task.id)),
      panelMeta(task)
    ].filter(Boolean);
    return sections.map((html, i) => `<section class="panel__section" style="--i:${i}">${html}</section>`).join('');
  }

  function panelHeader(task) {
    const where = pathOf(task.id);
    const chips = [
      task.priority ? `<span class="chip"><span class="prio prio--${priorityKey(task.priority)}">${escapeHtml(task.priority)}</span>Priorité</span>` : '',
      task.frequency ? `<span class="chip chip--freq">${CLOCK_ICON}${escapeHtml(task.frequency)}</span>` : '',
      task.status !== 'todo' ? `<span class="chip chip--status status-${task.status}">${STATUS_LABEL[task.status] || task.status}</span>` : ''
    ].join('');
    return `
      <p class="panel__stereo">«${stereotypeOf(task)}»${task.ref ? ' · ' + escapeHtml(task.ref) : ''}</p>
      <h2 class="panel__title" id="panel-title">${escapeHtml(task.title)}</h2>
      ${where ? `<p class="panel__path">${escapeHtml(where)}</p>` : ''}
      ${chips ? `<div class="chips">${chips}</div>` : ''}
      ${priorityHint(task)}`;
  }

  // What the priority means for the interface (from the 5.4 table)
  function priorityHint(task) {
    const level = task.priority && state.priorities.find((p) => p.level === task.priority);
    return level ? `<p class="panel__hint">${escapeHtml(level.interface)}</p>` : '';
  }

  function panelDescription(task) {
    const title = task.objective ? 'Objectif' : 'Description';
    const text = task.objective || task.description;
    return `<h3>${title}</h3><p class="panel__desc">${escapeHtml(text)}</p>`;
  }

  function panelList(title, items, variant) {
    if (!items.length) return '';
    const cls = variant ? `bullets bullets--${variant}` : 'bullets';
    return `<h3>${title}</h3><ul class="${cls}">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
  }

  // Modules of a profile, tasks of a module, steps of a task (numbered)
  function panelChildren(task) {
    const kids = kidsOf(task.id);
    if (!kids.length) return '';
    const title = { profil: 'Modules', module: 'Tâches', tache: 'Étapes' }[task.type] || 'Contenu';
    const numbered = task.type === 'tache';
    const items = kids
      .map((id, i) => {
        const kid = state.byId.get(id);
        const left = numbered
          ? `<span class="step-num">${i + 1}</span>`
          : kid.priority
            ? `<span class="prio prio--${priorityKey(kid.priority)}">${escapeHtml(kid.priority)}</span>`
            : `<span class="link__ref">${escapeHtml(kid.ref || '')}</span>`;
        return `<li><button class="link" type="button" data-goto="${id}">
          ${left}<span class="link__title">${escapeHtml(kid.title)}</span><span class="link__arrow">→</span>
        </button></li>`;
      })
      .join('');
    return `<h3>${title} · ${kids.length}</h3><ul class="links${numbered ? ' links--steps' : ''}">${items}</ul>`;
  }

  function panelParent(task) {
    if (!task.parent) return '';
    return `<h3>Fait partie de</h3><ul class="links">${linkItem(task.parent)}</ul>`;
  }

  // Why task `id` is needed by others (the reason is stored on the other task)
  function reasonsToward(id) {
    const reasons = {};
    state.requiredBy.get(id).forEach((other) => {
      const why = state.byId.get(other).dependsOnReasons;
      if (why && why[id]) reasons[other] = why[id];
    });
    return reasons;
  }

  function panelLinks(title, ids, reasons) {
    if (!ids.length) return '';
    return `<h3>${title}</h3><ul class="links">${ids.map((id) => linkItem(id, reasons && reasons[id])).join('')}</ul>`;
  }

  function linkItem(id, reason) {
    const task = state.byId.get(id);
    return `<li><button class="link" type="button" data-goto="${id}">
      <span class="link__body">
        <span class="link__title">${escapeHtml(task.title)}</span>
        <span class="link__where">${escapeHtml(pathOf(id) || '«' + (STEREOTYPE[task.type] || task.type) + '»')}</span>
        ${reason ? `<span class="link__why">${escapeHtml(reason)}</span>` : ''}
      </span>
      <span class="link__arrow">→</span>
    </button></li>`;
  }

  function panelMeta(task) {
    return task.source ? `<div class="panel__meta">Source : <strong>${escapeHtml(task.source)}</strong></div>` : '';
  }

  // ---------- Help card ----------

  function renderHelp() {
    $('help-priorities').innerHTML = state.priorities
      .map(
        (p) => `<li><span class="prio prio--${priorityKey(p.level)}">${escapeHtml(p.level)}</span>
          <span>${escapeHtml(p.criterion)} <em>${escapeHtml(p.interface)}</em></span></li>`
      )
      .join('');
  }

  function toggleHelp(open) {
    const card = $('help-card');
    const show = open ?? card.hidden;
    card.hidden = !show;
    $('help-button').setAttribute('aria-expanded', String(show));
  }

  // ---------- Search ----------

  function normalize(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  function findTasks(query) {
    const q = normalize(query.trim());
    if (!q) return [];
    return state.tasks.filter((task) =>
      normalize(`${task.ref} ${task.title} ${task.description} ${(task.actions || []).join(' ')}`).includes(q)
    );
  }

  function renderResults(matches, query) {
    const list = $('search-results');
    state.cards.forEach((entry, id) => entry.card.classList.toggle('is-match', matches.some((t) => t.id === id)));
    if (!query.trim()) {
      list.hidden = true;
      return;
    }
    list.innerHTML = matches.length
      ? matches
          .slice(0, 12)
          .map(
            (task, i) => `<li><button class="search__result${i === 0 ? ' is-active' : ''}" type="button" data-goto="${task.id}">
              <small>«${STEREOTYPE[task.type] || task.type}» · ${escapeHtml(pathOf(task.id) || task.ref || '')}</small>
              <span>${escapeHtml(task.title)}</span>
            </button></li>`
          )
          .join('')
      : '<li class="search__empty">Aucune tâche ne correspond.</li>';
    list.hidden = false;
  }

  function bindSearch() {
    const input = $('search');
    const list = $('search-results');
    const clear = () => {
      input.value = '';
      renderResults([], '');
    };
    input.addEventListener('input', () => renderResults(findTasks(input.value), input.value));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') clear();
      if (event.key === 'Enter') {
        const first = findTasks(input.value)[0];
        if (first) {
          focusTask(first.id);
          list.hidden = true;
        }
      }
    });
    // mousedown fires before the input loses focus, so the click is not lost
    list.addEventListener('mousedown', (event) => {
      const button = event.target.closest('[data-goto]');
      if (!button) return;
      event.preventDefault();
      focusTask(button.dataset.goto);
      list.hidden = true;
    });
    input.addEventListener('blur', () => {
      list.hidden = true;
    });
  }

  // ---------- Events ----------

  function bindGraphEvents() {
    const cy = state.cy;
    const container = $('cy');
    cy.on('render', syncCards);
    cy.on('tap', 'node', (event) => onNodeTap(event.target.id()));
    cy.on('tap', (event) => {
      if (event.target === cy) closePanel();
    });
    cy.on('mouseover', 'node', (event) => {
      highlightNeighborhood(event.target);
      container.style.cursor = 'pointer';
    });
    cy.on('mouseout', 'node', () => {
      clearHighlight();
      container.style.cursor = '';
    });
    // The panel and toolbar sit above the canvas: Cytoscape never sees the mouse leave
    document.addEventListener('pointerover', (event) => {
      if (state.hoverId && !container.contains(event.target)) {
        clearHighlight();
        container.style.cursor = '';
      }
    });
    cy.on('drag', 'node', (event) => state.cards.get(event.target.id()).card.classList.add('is-grabbed'));
    cy.on('free', 'node', (event) => state.cards.get(event.target.id()).card.classList.remove('is-grabbed'));
  }

  function bindUi() {
    $('panel-close').addEventListener('click', closePanel);
    $('panel-body').addEventListener('click', (event) => {
      const button = event.target.closest('[data-goto]');
      if (button) focusTask(button.dataset.goto);
    });
    // The ⓘ button on a group card opens the group's details
    $('card-layer').addEventListener('click', (event) => {
      const button = event.target.closest('[data-info]');
      if (!button) return;
      selectTask(button.dataset.info);
      openPanel(button.dataset.info);
      setTimeout(() => keepVisible(button.dataset.info), 320);
    });
    MODES.forEach((mode) => $(`mode-${mode}`).addEventListener('click', () => state.mode !== mode && setMode(mode)));
    $('btn-collapse').addEventListener('click', closeAll);
    $('btn-fit').addEventListener('click', () => fitGraph(700));
    $('brand-logo').addEventListener('click', closeAll);
    $('btn-motion').addEventListener('click', () => setMotion(!state.motionOn));
    if (REDUCED_MOTION) $('btn-motion').hidden = true; // nothing moves anyway
    $('help-button').addEventListener('click', () => toggleHelp());
    document.addEventListener('keydown', (event) => {
      if (state.ficheId) {
        onFicheKey(event);
        return;
      }
      if (event.key !== 'Escape') return;
      closePanel();
      toggleHelp(false);
    });
    bindFiche();
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.help')) toggleHelp(false);
    });
    // Capture phase on the stage: runs before Cytoscape's own wheel zoom
    $('stage').addEventListener('wheel', onWheel, { capture: true, passive: false });
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.mode === 'float') return;
        startLayout(false);
        frameMode(false);
      }, 250);
    });
    bindSearch();
  }

  // ---------- Intro (flower bloom → flies into the header) ----------

  function mountLogos() {
    $('brand-logo').appendChild(cloneLogo('logo--alive'));
    const watermark = document.createElement('div');
    watermark.className = 'panel__watermark';
    watermark.appendChild(cloneLogo());
    $('panel').prepend(watermark);
  }

  function splitLetters(element) {
    const text = element.textContent;
    element.setAttribute('aria-label', text);
    element.innerHTML = [...text].map((ch, i) => `<span class="char" style="--i:${i}" aria-hidden="true">${escapeHtml(ch)}</span>`).join('');
  }

  // Returns a promise that resolves when the page is ready to be used
  function playIntro() {
    const splash = $('splash');
    if (REDUCED_MOTION) {
      splash.remove();
      document.body.classList.add('is-ready', 'logo-landed');
      return Promise.resolve();
    }
    splitLetters($('splash-tagline'));
    return new Promise((resolve) => {
      let done = false;
      const go = () => {
        if (done) return;
        done = true;
        flyLogoToHeader().then(resolve);
      };
      // Counted from page load: slow CDN scripts do not make the intro longer
      setTimeout(go, Math.max(300, INTRO_MS - performance.now()));
      splash.addEventListener('click', go, { once: true });
    });
  }

  function flyLogoToHeader() {
    const splash = $('splash');
    const from = $('splash-logo').getBoundingClientRect();
    const to = $('brand-logo').getBoundingClientRect();
    const headerOffset = 16; // the header is still sliding down by this much
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + headerOffset + to.height / 2 - (from.top + from.height / 2);
    const scale = to.width / from.width;

    splash.classList.add('is-flying');
    document.body.classList.add('is-ready');

    const flight = $('splash-logo').animate(
      [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
      { duration: 900, easing: 'cubic-bezier(0.7, 0, 0.2, 1)', fill: 'forwards' }
    );
    return flight.finished.then(() => {
      document.body.classList.add('logo-landed');
      splash.remove();
    });
  }

  // ---------- Errors ----------

  function showLoadError(error) {
    const box = $('load-error');
    box.hidden = false;
    box.innerHTML = `<strong>Impossible de charger tasks.json.</strong><br>
      Lancez la page avec un serveur local : <code>python -m http.server</code>
      puis ouvrez <code>http://localhost:8000</code>.<br><small>(${escapeHtml(error.message)})</small>`;
    console.error('tasks.json could not be loaded:', error);
  }

  // ---------- Start ----------

  async function init() {
    mountLogos(); // before the intro: it removes the splash flower we copy
    const introDone = playIntro();
    let data;
    try {
      data = await loadTasks();
    } catch (error) {
      showLoadError(error);
      return;
    }

    indexTasks(data.tasks);
    state.priorities = data.priorities || [];
    state.tasks.forEach((task) => closeBranch(task.id)); // start with the profiles only

    state.cy = createGraph(buildElements());
    renderCards();
    renderHelp();
    bindGraphEvents();
    bindUi();
    setMode(savedMode(), false);
    setMotion(state.motionOn);

    if (!REDUCED_MOTION) {
      animateEdges();
      floatNodes();
    }

    await introDone;
    setTimeout(() => fitGraph(900), 200);
  }

  init();
})();
