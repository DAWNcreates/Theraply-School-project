# Task Graph — project context

## What this is
A standalone web page that shows my project tasks as an interactive, animated graph.
Pipeline: `tasks.txt` (my raw tasks, plain text) → `tasks.json` (structured data) → `index.html` (the graph).
After editing `tasks.txt`, rebuild the data with `python build_tasks.py` (section 6 of tasks.txt holds one UML use-case fiche per task).

## Stack (keep it simple, everything free)
- One standalone page: `index.html` + `app.js` + `style.css`. No build step, no npm, no framework.
- Libraries loaded from a CDN (cdnjs / unpkg / jsdelivr):
  - Cytoscape.js (graph rendering)
  - cytoscape-cola (continuous force layout, so nodes float)
- Run with a local server (`python -m http.server`) because the page fetches `tasks.json`.

## Domain vocabulary
- **Task**: a unit of work. Can contain sub-tasks.
- **Sub-task**: a task whose `parent` is another task (UML composition).
- **Dependency**: task B cannot start before task A is done (UML dependency).

## Skills in this project
- `user-stories-to-graph`: converting tasks.txt into tasks.json.
- `uml-task-graph-view`: everything about how the graph looks and behaves.

## How to work in this repo
- Use plan mode first for anything bigger than a small fix.
- Work in small steps; after each step, tell me exactly how to test it.
- Never invent tasks, links or details that are not in `tasks.txt`. If something is unclear, ask.
- After changing JS, check there are no console errors.
- Comment the code in English and keep functions small: I want to understand and maintain it myself.
