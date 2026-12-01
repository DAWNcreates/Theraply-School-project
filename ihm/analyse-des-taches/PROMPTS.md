# Prompts to give Claude Code, in order

Setup: put `CLAUDE.md` and the `.claude/` folder at the root of an empty project folder,
add your tasks in `tasks.txt`, then start Claude Code in that folder.
Commit (or copy the folder) after every step that works.

---

## Step 1: data only (plan mode ON, Shift+Tab)
> Read tasks.txt and convert it into tasks.json using the user-stories-to-graph skill.
> Do not build any UI yet. Show me the summary and your Questions list.

Then: answer its questions, read tasks.json yourself, fix anything wrong.
This step decides the quality of everything after it.

## Step 2: static graph
> Using the uml-task-graph-view skill, create index.html, app.js and style.css that load
> tasks.json and draw all tasks with the correct UML edges (composition and «depends»).
> No animation and no panel yet. Tell me how to run it.

## Step 3: details panel
> Add the single-click details panel described in the skill.

## Step 4: expand / collapse
> Add double-click collapse/expand of sub-tasks as described in the skill.

## Step 5: movement
> Turn on the floating cola layout and the animated dependency edges, with draggable nodes.
> Respect prefers-reduced-motion.

## Step 6: polish
> Use the frontend-design skill to improve the visual design without changing behavior.

---

## When something is wrong
- Be specific: "clicking T2.1 opens T2's panel" beats "the click is broken".
- Paste the console error.
- If it's a rule it keeps forgetting, ask: "Add this rule to the uml-task-graph-view skill."
