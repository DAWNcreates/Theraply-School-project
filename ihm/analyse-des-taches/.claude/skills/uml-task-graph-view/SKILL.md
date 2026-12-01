---
name: uml-task-graph-view
description: Use when building or changing the task graph page (index.html, app.js, style.css): node and edge styling, UML notation, floating layout, animated edges, expand/collapse of sub-tasks, or the details panel.
---

# Task graph view: rules

## Libraries (CDN, free)
- Cytoscape.js
- cytoscape-cola with `infinite: true` so nodes keep floating gently.
Do not add other libraries without asking me first.

## Data → graph
- One Cytoscape node per task (sub-tasks are separate nodes, NOT compound nodes nested inside the parent box).
- One edge per `parent` link (type `composition`) and one per `dependsOn` entry (type `dependency`).

## UML notation (must follow)
| Relation | Line | Ends | Label |
|---|---|---|---|
| Composition (parent → sub-task) | solid | filled diamond on the **parent** side | none |
| Dependency (A needs B) | dashed | open (hollow) arrowhead pointing **to B** | `«depends»` |

In Cytoscape: composition uses `source-arrow-shape: diamond` with `source-arrow-fill: filled` and the edge's source = parent. Dependency uses `line-style: dashed`, `target-arrow-shape: vee` (or `triangle` with `target-arrow-fill: hollow`).

## Nodes
- Rounded rectangle with the title. Color by status: todo (neutral), in_progress (accent), done (muted + check mark).
- Parent nodes show a small badge with the number of sub-tasks and a ▸ / ▾ indicator.

## Interactions
- **Drag**: nodes are draggable; the force layout keeps running around them.
- **Single click** on a node: open a side panel (right) with title, id, status, full description, dependencies (clickable), and the sub-task list as a checklist. Close with ✕ or Escape.
- **Double click** on a parent node: collapse/expand. Collapse = hide all descendants and their edges; expand = show them again near the parent. Start with only top-level tasks expanded one level.
- Click on empty canvas: close the panel.

## Animation
- Dependency edges animate (dash offset moving with `requestAnimationFrame`) while the task they point to is not `done`.
- Expand/collapse and panel open/close use short transitions (200–300 ms). Respect `prefers-reduced-motion`: no floating, no dash animation.

## Code style
- `app.js` split into small functions: `loadTasks`, `buildElements`, `styleSheet`, `startLayout`, `animateEdges`, `toggleCollapse`, `openPanel`, `closePanel`.
- No hard-coded tasks in the code: everything comes from `tasks.json`.
- After any change: open the page, check the console has no errors, and tell me what to click to test it.
