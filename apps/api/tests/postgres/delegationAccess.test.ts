import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import { AssignmentService } from "../../src/Applications/Assignments/AssignmentService";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { ApprovalTaskService } from "../../src/Applications/Approvals/ApprovalTaskService";
import { AttachmentService } from "../../src/Applications/Requests/AttachmentService";
import { CommentService } from "../../src/Applications/Requests/CommentService";
import type { IActor } from "../../src/Domains/Identity/Identity";
import { readEnvironment } from "../../src/Infrastructures/Configuration/environment";
import { AssignmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AssignmentRepository";
import { ApprovalTaskUnitOfWork } from "../../src/Infrastructures/Database/Repositories/ApprovalTaskRepository";
import { AttachmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AttachmentRepository";
import { CommentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/CommentRepository";
import { DecisionUnitOfWork } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { approvalCycles, approvalStages, approvalDecisions, decisionIdempotencyRecords, requests, requestAuditEvents, requestOutboxEvents, approvalSlots, reviewerDelegations } from "../../src/Infrastructures/Database/schema";
import { TokenProvider } from "../../src/Infrastructures/Security/TokenProvider";
import { InMemoryPrivateObjectStorage } from "../../src/Infrastructures/Storage";
import { createIdentityComposition } from "../../src/Presentations/composition";
import { createApplication } from "../../src/Presentations/createApplication";
import { createTestDatabase } from "../helpers/testDatabase";
import { managementFixture } from "../helpers/reviewerManagementFixture";
const database = createTestDatabase();
const db = database.connection;
const assignments = new AssignmentService(new AssignmentUnitOfWork(db));
afterAll(() => database.Close());
async function fixture(parallel = false)
{
    const item = await managementFixture(db, { parallel });
    const storage = new InMemoryPrivateObjectStorage();
    const attachments = new AttachmentService(new AttachmentUnitOfWork(db), storage);
    const comments = new CommentService(new CommentUnitOfWork(db));
    const draft = await item.draft();
    const file = await attachments.UploadAttachment({ actor: item.owner.actor, requestId: draft.id, fileName: "evidence.pdf", declaredMediaType: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4\nsubmitted evidence\n%%EOF") });
    const request = await item.service.Mutate(item.owner.actor, "submit", draft.id, { expectedVersion: 0 }, randomUUID());
    const slotId = request.currentApprovers.find((row) => row.reviewer.id === item.original.id)!.slotId;
    const environment = readEnvironment({ NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL, AUTH_JWT_SECRET: "issue14-persisted-access-test-secret-0123456789", AUTH_JWT_ISSUER: "issue14-tests", AUTH_JWT_AUDIENCE: "issue14-api", AUTH_ALLOWED_ORIGINS: "http://localhost:3000", AUTH_COOKIE_SECURE: "false" });
    const identity = await createIdentityComposition(environment, database);
    const app = createApplication(undefined, identity, item.service, new ApprovalTaskService(new ApprovalTaskUnitOfWork(db)), new DecisionService(new DecisionUnitOfWork(db)), undefined, undefined, undefined, undefined, { assignments, comments, attachments });
    const tokens = new TokenProvider(environment.AUTH_JWT_SECRET, { Now: () => new Date() }, environment.AUTH_JWT_ISSUER, environment.AUTH_JWT_AUDIENCE);
    async function send(method: string, path: string, actor: IActor | null, body?: unknown, key: string | null = randomUUID())
    {
        const token = actor ? await tokens.Sign(actor.account.id, actor.family.id, actor.account.authVersion) : null;
        return app.handle(new Request(`http://localhost/api/v1${path}`, { method, headers: { origin: "http://localhost:3000", ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    }
    async function operations(actor = item.delegate.actor)
    {
        return Promise.all([
            send("GET", `/requests/${request.id}`, actor),
            send("GET", `/requests/${request.id}/comments`, actor),
            send("POST", `/requests/${request.id}/comments`, actor, { body: "Delegated discussion" }),
            send("GET", `/requests/${request.id}/attachments`, actor),
            send("GET", `/attachments/${file.id}/download`, actor),
        ]);
    }
    return { ...item, file, request, slotId, attachments, send, operations, app };
}
async function delegate(item: Awaited<ReturnType<typeof fixture>>, taskIds: string[] | undefined = [item.slotId], offset = 0)
{
    return assignments.Create(item.original.actor, { delegateUserId: item.delegate.id, startsAt: new Date(Date.now() - 1000 + offset).toISOString(), endsAt: new Date(Date.now() + 3_600_000 + offset).toISOString(), scope: taskIds ? { taskIds } : {} }, randomUUID());
}

test("DEL-PG-01 valid persisted grant authorizes both access paths and submitted evidence, never upload/delete", async () =>
{
    const item = await fixture();
    await delegate(item);
    const responses = await item.operations();
    expect(responses.map((response) => response.status)).toEqual([200, 200, 201, 200, 200]);
    expect(await responses[4]!.text()).toContain("%PDF-1.4");
    await expect(item.attachments.UploadAttachment({ actor: item.delegate.actor, requestId: item.request.id, fileName: "injected.pdf", declaredMediaType: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4\n%%EOF") })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await item.send("DELETE", `/requests/${item.request.id}/attachments/${item.file.id}`, item.delegate.actor)).status).toBe(404);
    expect((await item.send("GET", `/requests/${item.request.id}/comments`, item.admin.actor)).status).toBe(404);
    const waiting = await item.service.Revisions(item.delegate.actor, item.request.id, { pageNumber: 1, pageSize: 20 });
    expect(waiting.items.length).toBeGreaterThan(0);
});
async function decisionState(item: Awaited<ReturnType<typeof fixture>>)
{
    const [request] = await db.select().from(requests).where(eq(requests.id, item.request.id));
    return {
        request,
        cycles: await db.select().from(approvalCycles).where(eq(approvalCycles.requestId, item.request.id)),
        stages: await db.select().from(approvalStages).where(eq(approvalStages.cycleId, request!.currentCycleId!)),
        slot: await db.select().from(approvalSlots).where(eq(approvalSlots.id, item.slotId)),
        votes: await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, item.slotId)),
        audit: await db.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, item.request.id)),
        outbox: await db.select().from(requestOutboxEvents).where(sql`${requestOutboxEvents.payload}->>'requestId' = ${item.request.id}`),
        replies: await db.select().from(decisionIdempotencyRecords).where(eq(decisionIdempotencyRecords.scope, `POST /api/v1/approval-tasks/${item.slotId}/decisions`)),
    };
}
for (const state of ["future", "expired", "revoked", "out-of-scope", "reassigned"] as const)
{
    test(`DEL-PG-01 ${state} persisted delegation returns safe404 on comments/files/detail`, async () =>
    {
        const item = await fixture();
        if (state === "expired") await db.insert(reviewerDelegations).values({ id: randomUUID(), originalReviewerId: item.original.id, delegateUserId: item.delegate.id, startsAt: new Date(Date.now() - 20_000), endsAt: new Date(Date.now() - 10_000), taskIds: [item.slotId] });
        else if (state === "out-of-scope")
        {
            const other = await item.submit();
            await delegate(item, [other.currentApprovers[0]!.slotId]);
        }
        else
        {
            const row = await delegate(item, [item.slotId], state === "future" ? 3_600_000 : 0);
            if (state === "revoked") await assignments.Revoke(item.original.actor, row.id, row.version);
            if (state === "reassigned") await assignments.Reassign(item.admin.actor, item.slotId, { reviewerId: item.replacement.id, expectedVersion: 0, reason: "Invalidate old grantor assignment" }, randomUUID());
        }
        const before = await decisionState(item);
        const denied = await item.send("POST", `/approval-tasks/${item.slotId}/decisions`, item.delegate.actor, { decision: "APPROVE", expectedVersion: 0 });
        expect(denied.status).toBe(404);
        expect(await denied.json()).toMatchObject({ code: "NOT_FOUND", statusCode: 404 });
        expect(await decisionState(item)).toEqual(before);
        const responses = await item.operations();
        expect(responses.map((response) => response.status)).toEqual([404, 404, 404, 404, 404]);
        for (const response of responses) expect(await response.json()).toMatchObject({ code: "NOT_FOUND", statusCode: 404 });
    });
}
test("DEL-PG-01 reassignment/revocation preserves independent slot and owner entitlement", async () =>
{
    const item = await fixture(true);
    const delegation = await delegate(item);
    await assignments.Reassign(item.admin.actor, item.slotId, { reviewerId: item.replacement.id, expectedVersion: 0, reason: "Move original slot" }, randomUUID());
    await assignments.Revoke(item.original.actor, delegation.id, delegation.version);
    expect((await item.operations()).map((response) => response.status)).toEqual([200, 200, 201, 200, 200]);
    expect((await item.operations(item.owner.actor)).map((response) => response.status)).toEqual([200, 200, 201, 200, 200]);
});
test("DEL-PG-01 invalid overlapping grant does not hide a valid grant, expiry end is exclusive", async () =>
{
    const item = await fixture();
    await db.insert(reviewerDelegations).values({ id: randomUUID(), originalReviewerId: item.original.id, delegateUserId: item.delegate.id, startsAt: new Date(Date.now() - 20_000), endsAt: new Date(Date.now() - 1), taskIds: [item.slotId] });
    expect((await item.operations()).every((response) => response.status === 404)).toBe(true);
    await delegate(item);
    expect((await item.operations()).map((response) => response.status)).toEqual([200, 200, 201, 200, 200]);
});
test("RDB-API-01 authenticated routes, CORS key, strict errors, paged minimal responses and stable replay", async () =>
{
    const item = await fixture();
    expect((await item.send("POST", "/delegations/search", null, {})).status).toBe(401);
    expect((await item.send("POST", "/admin/approval-tasks/search", item.original.actor, {})).status).toBe(403);
    expect((await item.send("POST", "/admin/approval-tasks/search", item.admin.actor, { searchTerm: { name: "title", value: "private" } })).status).toBe(422);
    expect((await item.send("POST", "/reviewers/eligible/search", item.original.actor, {})).status).toBe(404);
    const candidates = await item.send("POST", "/delegations/eligible-reviewers/search", item.original.actor, { scope: { taskIds: [item.slotId] } });
    expect(candidates.status).toBe(200); expect(candidates.headers.has("x-pagination")).toBe(true);
    const candidateRows = await candidates.json() as Record<string, unknown>[];
    expect(candidateRows.every((row) => Object.keys(row).sort().join(",") === "displayName,id")).toBe(true);
    const delegationBody = { delegateUserId: item.delegate.id, startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString(), scope: {} };
    expect((await item.send("POST", "/delegations", item.original.actor, delegationBody, null)).status).toBe(422);
    expect((await item.send("POST", "/delegations", item.original.actor, delegationBody, "invalid")).status).toBe(422);
    const creationKey = randomUUID();
    const created = await item.send("POST", "/delegations", item.original.actor, delegationBody, creationKey);
    expect(created.status).toBe(201);
    const replay = await item.send("POST", "/delegations", item.original.actor, delegationBody, creationKey);
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(await created.json());
    const conflict = await item.send("POST", "/delegations", item.original.actor, { ...delegationBody, delegateUserId: item.replacement.id }, creationKey);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const list = await item.send("POST", "/delegations/search", item.original.actor, {});
    expect(list.status).toBe(200); expect(await list.json()).toHaveLength(1);
    const body = { items: [{ taskId: item.slotId, decision: "APPROVE", expectedVersion: 0 }] }, key = randomUUID();
    expect((await item.send("POST", "/approval-tasks/bulk-decisions", item.delegate.actor, { items: [...body.items, ...body.items] })).status).toBe(422);
    const accepted = await item.send("POST", "/approval-tasks/bulk-decisions", item.delegate.actor, body, key);
    expect(accepted.status).toBe(200); const result = await accepted.json();
    expect(result).toMatchObject({ succeeded: 1, failed: 0 });
    expect(await (await item.send("POST", "/approval-tasks/bulk-decisions", item.delegate.actor, body, key)).json()).toEqual(result);
    const preflight = await item.app.handle(new Request("http://localhost/api/v1/approval-tasks/bulk-decisions", { method: "OPTIONS", headers: { origin: "http://localhost:3000", "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type,idempotency-key" } }));
    expect(preflight.status).toBe(204); expect(preflight.headers.get("access-control-allow-headers")).toContain("Idempotency-Key");
    expect(await db.select().from(approvalSlots).where(eq(approvalSlots.id, item.slotId))).toHaveLength(1);
});

test("DEL-PG-01 handled delegate retains only historical revision access after cycle closes", async () =>
{
    const item = await fixture();
    await delegate(item);
    const response = await item.send("POST", `/approval-tasks/${item.slotId}/decisions`, item.delegate.actor, { decision: "APPROVE", expectedVersion: 0 });
    expect(response.status).toBe(201);
    expect((await item.operations()).map((result) => result.status)).toEqual([404, 404, 404, 404, 404]);
    expect((await item.send("GET", `/requests/${item.request.id}/revisions/${item.request.submittedRevision!.id}`, item.delegate.actor)).status).toBe(200);
});

test("formal decision HTTP retains former-direct conflict and valid delegate authority", async () =>
{
    const item = await fixture();
    await delegate(item);
    await assignments.Reassign(item.admin.actor, item.slotId, { reviewerId: item.replacement.id, expectedVersion: 0, reason: "Synthetic reviewer coverage" }, randomUUID());
    const before = await decisionState(item);
    const stale = await item.send("POST", `/approval-tasks/${item.slotId}/decisions`, item.original.actor, { decision: "APPROVE", expectedVersion: 0 });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: "APPROVAL_TASK_STALE", statusCode: 409 });
    expect(await decisionState(item)).toEqual(before);

    const valid = await fixture();
    const grant = await delegate(valid);
    const accepted = await valid.send("POST", `/approval-tasks/${valid.slotId}/decisions`, valid.delegate.actor, { decision: "APPROVE", expectedVersion: 0 });
    expect(accepted.status).toBe(201);
    const votes = await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, valid.slotId));
    expect(votes).toHaveLength(1);
    expect(votes[0]).toMatchObject({ actorId: valid.delegate.id, actingForId: valid.original.id, delegationId: grant.id });
});
