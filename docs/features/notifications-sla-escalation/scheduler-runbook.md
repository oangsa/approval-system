# SLA Scheduler & Operations Runbook — Issue #15 (B03)

**Status:** Operational runbook aligned with implementation (B03)\
**Authorities:** [SDS](sds.md), [API Contract](api-contract.md), [Data Contract](data-contract.md), [Product Specs](../../specs/specifications.md) (`BR-062`–`BR-067`)

---

## 1. Overview

Overdue approval reminders (`TASK_OVERDUE_REMINDER`) and administrator escalations (`TASK_ESCALATED`) must execute reliably even when Cloud Run scales to zero (`BR-065`). Processing runs via two entry points backed by the same `SlaService.ProcessDue` application service:

1. **HTTP Scheduled Endpoint (Production):** `POST /internal/jobs/sla-process` (mounted outside `/api/v1`), invoked every 1 minute by Google Cloud Scheduler using a dedicated OIDC service account (**B03**).
2. **CLI Runner (Local Dev & Manual Drills):** `npm run sla:process` (invoking `apps/api/scripts/process-sla.ts`).

---

## 2. Proxy Routing Requirement (`deploy/proxy.ts`)

In the production container (`deploy/start.ts` + `deploy/proxy.ts`), external HTTP traffic enters through `proxy.ts` before dispatching to `apiPort` or `webPort`:

- **Required Rule:** `deploy/proxy.ts` forwards only the exact internal job path `path === "/internal/jobs/sla-process"` to `apiPort` (alongside the existing `/api` and `/health` rules). Other `/internal` paths use the existing web fallback.
- **Security Note:** The exact job path must reach the API. Proxy routing is not authentication; `SlaJobRoutes` always enforces Google OIDC bearer verification (B03).

---

## 3. Environment Variables (Runtime API Service)

| Variable | Required In Production | Example / Value | Purpose |
| --- | --- | --- | --- |
| `SLA_JOB_OIDC_AUDIENCE` | Yes | `https://<CLOUD_RUN_SERVICE_URL>/internal/jobs/sla-process` (or configured service URL) | Exact `aud` claim required on incoming Google OIDC ID tokens. |
| `SLA_JOB_SERVICE_ACCOUNT_EMAIL` | Yes | `approval-sla-scheduler@cpe334-514311.iam.gserviceaccount.com` | Exact `email` claim required on incoming Google OIDC ID tokens (`email_verified: true`). |
| `SLA_BATCH_SIZE` | No (default `100`) | `100` (max `500`) | Default batch size when CLI omits `--batch-size`. |

If `SLA_JOB_OIDC_AUDIENCE` or `SLA_JOB_SERVICE_ACCOUNT_EMAIL` is unset at runtime, `POST /internal/jobs/sla-process` fails closed with `503 SERVICE_UNAVAILABLE`.

---

## 4. Production Provisioning (GCP `cpe334-514311`, `asia-southeast1`)

| Setting | Value | Rationale |
| --- | --- | --- |
| Scheduler Job Name | `approval-sla-process-schedule` | Single-purpose 1-minute SLA trigger |
| Schedule | `* * * * *` (`Asia/Bangkok`) | 1-minute resolution around 09:00–17:00 business boundaries |
| Target URI | `https://<CLOUD_RUN_SERVICE_URL>/internal/jobs/sla-process` | Reaches `apiPort` via `deploy/proxy.ts` |
| HTTP Method / Body | `POST`, `Content-Type: application/json`, body `{"batchSize":100}` | Bounded batch per execution |
| OIDC Service Account | `approval-sla-scheduler@cpe334-514311.iam.gserviceaccount.com` | Dedicated scheduler caller identity (B03) |
| OIDC Audience | `https://<CLOUD_RUN_SERVICE_URL>/internal/jobs/sla-process` | Exact audience match verified by `SchedulerIdentityVerifier` |

### Provisioning Commands (One-Time Setup)

```bash
# 1. Create dedicated Cloud Scheduler OIDC service account
gcloud iam service-accounts create approval-sla-scheduler \
  --project=cpe334-514311 \
  --display-name="Approval SLA Scheduler Caller"

# 2. If Cloud Run service requires IAM invoker, grant roles/run.invoker ONLY to this SA
gcloud run services add-iam-policy-binding approval-system \
  --project=cpe334-514311 \
  --region=asia-southeast1 \
  --member="serviceAccount:approval-sla-scheduler@cpe334-514311.iam.gserviceaccount.com" \
  --role="roles/run.invoker"

# 3. Create 1-minute Cloud Scheduler HTTP job with OIDC token
gcloud scheduler jobs create http approval-sla-process-schedule \
  --project=cpe334-514311 \
  --location=asia-southeast1 \
  --schedule="* * * * *" \
  --time-zone="Asia/Bangkok" \
  --uri="https://<CLOUD_RUN_SERVICE_URL>/internal/jobs/sla-process" \
  --http-method=POST \
  --headers="Content-Type=application/json" \
  --message-body='{"batchSize":100}' \
  --oidc-service-account-email="approval-sla-scheduler@cpe334-514311.iam.gserviceaccount.com" \
  --oidc-token-audience="https://<CLOUD_RUN_SERVICE_URL>/internal/jobs/sla-process"
```

---

## 5. Local CLI Invocation (`npm run sla:process`)

Ensure PostgreSQL is running and migrated through `0021_notifications-immutability-and-sla-backfill.sql`, then invoke:

```bash
# Default batch size (100)
npm run sla:process

# Custom bounded batch size (1..500)
npm run sla:process --workspace @workflow/api -- --batch-size=250
```

Expected stdout JSON summary:

```json
{"code":"SLA_PROCESS_COMPLETED","processedCount":2,"reminderCount":2,"escalationCount":4}
```

Re-running immediately afterward with no newly overdue slots produces `{"code":"SLA_PROCESS_COMPLETED","processedCount":0,"reminderCount":0,"escalationCount":0}` (or `processedCount > 0` with `reminderCount: 0, escalationCount: 0` if already recorded in `scheduled_job_events`).

---

## 6. Verification, Troubleshooting & Failure Recovery

### 6.1 Manual Verification Drill

1. Trigger once from CLI or Cloud Scheduler (`gcloud scheduler jobs run approval-sla-process-schedule --project=cpe334-514311 --location=asia-southeast1`).
2. Confirm `200 OK` JSON `{ processedCount, reminderCount, escalationCount }` and structured log `SLA_PROCESS_COMPLETED`.
3. Re-run immediately and verify `reminderCount === 0` and `escalationCount === 0` (idempotent deduplication).
4. Probe `POST /internal/jobs/sla-process` with a user Bearer token or spoofed `X-CloudScheduler: true` header and confirm `401`/`403` rejection.

### 6.2 Common Failure Modes & Recovery

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| `401 UNAUTHENTICATED` on scheduled trigger | Cloud Scheduler missing `--oidc-service-account-email`, or `Authorization` header stripped by upstream proxy | Verify Cloud Scheduler OIDC config and ensure `deploy/proxy.ts` forwards `Authorization` header unchanged. |
| `403 FORBIDDEN` on scheduled trigger | `aud` or `email` mismatch between Cloud Scheduler OIDC config and `SLA_JOB_OIDC_AUDIENCE` / `SLA_JOB_SERVICE_ACCOUNT_EMAIL` | Align Cloud Scheduler `--oidc-token-audience` / `--oidc-service-account-email` with Cloud Run env vars. |
| `404` or HTML response from `/internal/jobs/sla-process` | Exact job path routed to `webPort` instead of `apiPort` | Verify the exact `/internal/jobs/sla-process` rule and proxy regression test; do not broaden internal routing. |
| `503 SERVICE_UNAVAILABLE` | `SLA_JOB_OIDC_AUDIENCE` / `SLA_JOB_SERVICE_ACCOUNT_EMAIL` unset or transient Google JWKS / DB outage | Configure required env vars or inspect DB connectivity; job safely retries on next 1-minute tick without duplicate side effects. |
| Backlog of > `batchSize` overdue slots | High volume after outage or initial deployment | Temporarily run `POST /internal/jobs/sla-process` with `{"batchSize":500}` (or `npm run sla:process --workspace @workflow/api -- --batch-size=500`) until `processedCount < batchSize`. |
| Emergency Pause / Rollback | Need to halt SLA notifications during incident | Pause schedule via `gcloud scheduler jobs pause approval-sla-process-schedule --project=cpe334-514311 --location=asia-southeast1`; re-enable with `resume` once resolved. |
