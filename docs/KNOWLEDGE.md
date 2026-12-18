# Engineering Knowledge Base

Match a symptom or task below and open the matching domain files. Use the [feature map](feature-map.md) for verification commands.

## Trust Pyramid — Executable First

1. For each new bug or subtle trap, encode prevention at the lowest feasible layer. Start with type or API design, lint rules or database constraints, then use property, unit, integration or E2E tests as needed.
2. Add a lesson only when the guard alone leaves a diagnostic clue or architectural reason unclear, such as why validation order matters.
3. Keep one source per lesson. Before assigning a new ID, check the target domain file. If the root cause overlaps, update the existing `KB-*` entry. Link to the guardrail and prune obsolete lessons and routes.

## Knowledge Routing Table

| Domain | Load When (Symptoms / Tasks) | Source Paths | Knowledge File |
| --- | --- | --- | --- |
| Decisions | A historical rejection retry returns 422 or reason validation changes | `apps/api/src/Domains/Approvals` `apps/api/src/Applications/Approvals` `apps/api/src/Infrastructures/Database/Repositories/DecisionRepository.ts` `apps/api/src/Infrastructures/Database/migrations/0014_jittery_mysterio.sql` | `docs/knowledge/decisions.md` |
| Polling | Refreshes overlap or a tab becomes visible during a request | `apps/web/app/lib/visiblePolling.ts` `apps/web/app/modules/notifications` | `docs/knowledge/polling.md` |

## Fallback & Multi-Domain Rule

- Load every matching domain when a task spans multiple subsystems.
- For an unmapped path or an unfamiliar error without a keyword match, check parent subsystem paths or search `docs/knowledge/` before editing.

## Compact Entry Template

Give each lesson a unique title and a stable, globally unique ID. Use uppercase letters or digits for the domain and three digits for the number. Keep the ID when revising a lesson.

Include each required field below exactly once. Optional fields are limited to `Preconditions`, `Boundary`, `Evidence` and `Related`. Use one bullet per field with a non-empty value. No other fields are allowed.

Keep this index within 120 lines and each domain file within 200 lines. If automation is infeasible, replace the guardrail path with `Prose only — <reason it cannot be automated>`.

```markdown
### KB-<DOMAIN>-<NNN>: <Short descriptive title>
- **Symptom:** <Observable failure or trap>
- **Root cause:** <Technical explanation>
- **Prevention:** <Specific action or invariant>
- **Guardrail:** `<repo-relative test/lint/migration path>`
```
