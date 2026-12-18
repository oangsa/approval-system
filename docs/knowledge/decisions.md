# Decisions

### KB-DEC-001: Check replay before applying the new rejection minimum
- **Symptom:** A previously accepted short REJECT reason fails today's ten-code-unit minimum.
- **Root cause:** An exact retry retrieves an immutable result. The transport and database must still accept the historical shape.
- **Prevention:** Resolve the current actor and check the scoped key and payload hash first. Apply the stricter schema only on a replay miss, before locking the task.
- **Guardrail:** `apps/api/tests/postgres/decisions.test.ts`
