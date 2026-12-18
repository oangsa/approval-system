# Polling

### KB-POL-001: Return the refresh promise to the visible polling helper
- **Symptom:** A second refresh starts while the first request is still pending.
- **Root cause:** The helper treats a void callback as finished immediately. It can track only work represented by the returned promise.
- **Prevention:** Return or await the full request in both callbacks. The helper skips busy ticks and coalesces visibility restores into one refresh after settlement.
- **Guardrail:** `apps/web/tests/components/visiblePolling.test.ts`
