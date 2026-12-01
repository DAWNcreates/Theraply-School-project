---
name: user-stories-to-graph
description: Use when converting the plain-text tasks in tasks.txt into tasks.json, or when adding, editing or re-checking tasks, sub-tasks, dependencies or parent/child links.
---

# Converting tasks.txt into tasks.json

## Output format
```json
{
  "tasks": [
    {
      "id": "T1",
      "title": "Short title (max ~6 words)",
      "description": "Original wording from tasks.txt, unchanged",
      "status": "todo",
      "parent": null,
      "dependsOn": []
    },
    {
      "id": "T1.1",
      "title": "...",
      "description": "...",
      "status": "todo",
      "parent": "T1",
      "dependsOn": ["T1.2"]
    }
  ]
}
```

- `status`: `todo` | `in_progress` | `done` (default `todo` unless the text says otherwise).
- `parent`: id of the containing task (UML composition), or `null` for top-level tasks.
- `dependsOn`: ids of tasks that must be finished first (UML dependency).
- Ids: top-level `T1, T2…`, sub-tasks `T1.1, T1.2…`, sub-sub-tasks `T1.1.1…`.

## Rules
1. Keep the original wording in `description`. Only `title` is a summary.
2. A sub-task is something that is *part of* another task (it only makes sense inside it). That is `parent`, not `dependsOn`.
3. A dependency is an *order* constraint ("after", "once X is done", "requires", "based on"). Only create one when the text says or clearly implies it. Never invent links to make the graph look fuller.
4. Never create a dependency between a task and its own parent or child: composition already expresses that.
5. No cycles in `dependsOn`. If the text implies one, report it instead of writing it.
6. Validate before finishing: every id in `parent`/`dependsOn` exists, ids are unique, no cycles.

## When something is ambiguous
Do not guess. After writing the JSON, print:

```
## Questions
- T3 / T5: "after the setup" — which task is "the setup"?
```

## Final report
Print a short summary: number of tasks, sub-tasks and dependencies, then the Questions list.
