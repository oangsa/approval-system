# Engineering Knowledge Base

Match a symptom or task below and open only the relevant domain file. Use the [feature map](feature-map.md) for verification commands.

## Trust Pyramid — Executable First

1. For each new bug or subtle trap, encode prevention at the lowest feasible layer. Start with type or API design, lint rules or database constraints, then use property, unit, integration or E2E tests as needed.
2. Add a lesson only when the guard alone leaves a diagnostic clue or architectural reason unclear, such as why validation order matters.
3. Keep one source per lesson. Update or consolidate existing entries, point to the enforcing test, rule or migration instead of copying code, and prune obsolete lessons and routes.

## Knowledge Routing Table

| Domain | Load When (Symptoms / Tasks) | Source Paths | Knowledge File |
| --- | --- | --- | --- |
| Decisions | A historical rejection retry returns 422 or reason validation changes | `apps/api/src/Applications/Approvals/DecisionService.ts` `apps/api/src/Infrastructures/Database/migrations/0014_jittery_mysterio.sql` | `docs/knowledge/decisions.md` |
| Polling | Refreshes overlap or a tab becomes visible during a request | `apps/web/app/lib/visiblePolling.ts` | `docs/knowledge/polling.md` |

## Compact Entry Template

Use this format for every lesson. If automation is infeasible, replace the guardrail path with `Prose only — <reason it cannot be automated>`.

```markdown
### <Short descriptive title>
- **Symptom:** <Observable failure or trap>
- **Root cause:** <Technical explanation>
- **Prevention:** <Specific action or invariant>
- **Guardrail:** `<repo-relative test/lint/migration path>`
```
