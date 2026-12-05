import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, expect, test } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
    attachmentSchema,
    type CreateRequest,
    type PublishedRequestType,
    type UserRole,
} from "@workflow/contracts";
import { createTestDatabase } from "../helpers/testDatabase";
import { AttachmentCleanupWorker } from "../../src/Applications/Requests/AttachmentCleanupWorker";
import { AttachmentService } from "../../src/Applications/Requests/AttachmentService";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import type { IActor } from "../../src/Domains/Identity/Identity";
import { PrivateObjectStorageError } from "../../src/Domains/Requests/AttachmentPorts";
import { readEnvironment } from "../../src/Infrastructures/Configuration/environment";
import { AttachmentCleanupRepository } from "../../src/Infrastructures/Database/Repositories/AttachmentCleanupRepository";
import { AttachmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AttachmentRepository";
import { IdentityRepository } from "../../src/Infrastructures/Database/Repositories/IdentityRepository";
import { RequestUnitOfWork } from "../../src/Infrastructures/Database/Repositories/RequestRepository";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
import { assertTestDatabaseTarget } from "../../src/Infrastructures/Database/testDatabaseTargetGuard";
import {
    approvalPolicyVersions,
    attachmentCleanupJobs,
    attachments,
    attachmentUploadReservations,
    departmentMemberships,
    departments,
    requestTypes,
    requestTypeVersions,
    reviewerAssignmentRules,
    sessionFamilies,
    userRoles,
    users,
} from "../../src/Infrastructures/Database/schema";
import { TokenProvider } from "../../src/Infrastructures/Security/TokenProvider";
import { InMemoryPrivateObjectStorage } from "../../src/Infrastructures/Storage";
import { createIdentityComposition } from "../../src/Presentations/composition";
import { createApplication } from "../../src/Presentations/createApplication";

const execFileAsync = promisify(execFile);

const database = createTestDatabase();
const observer = createTestDatabase();
const db = database.connection;

const requestService = new RequestService(new RequestUnitOfWork(db));

afterAll(async () =>
{
    await database.Close();
    await observer.Close();
});

function sha256Hex(bytes: Uint8Array): string
{
    return createHash("sha256").update(bytes).digest("hex");
}

function pdfBytes(label: string): Uint8Array
{
    return new TextEncoder().encode(`%PDF-1.7\n%cleanup-${label}\n`);
}

async function seedActor(displayName: string, roles: readonly UserRole[]): Promise<{ id: string; actor: IActor }>
{
    const id = randomUUID();
    const familyId = randomUUID();
    await db.transaction(async (tx) =>
    {
        await tx.insert(users).values({
            id,
            email: `${id}@example.test`,
            displayName,
            passwordHash: "not-for-login",
        });
        await tx.insert(userRoles).values(roles.map((roleCode) => ({ userId: id, roleCode })));
        await tx.insert(sessionFamilies).values({
            id: familyId,
            userId: id,
            authVersion: 0,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 3_600_000),
        });
    });

    const actor = (await new IdentityRepository(db).ReadCurrentIdentity(id, familyId))!;
    return { id, actor };
}

async function seedDraftFixture()
{
    const owner = await seedActor("Cleanup Owner", ["REQUESTER"]);
    const reviewer = await seedActor("Cleanup Reviewer", ["REVIEWER"]);
    const departmentId = randomUUID();
    const typeId = randomUUID();
    const versionId = randomUUID();
    const policyId = randomUUID();

    const definition: PublishedRequestType = {
        ...seededDefinition,
        id: typeId,
        versionId,
        code: `REC_${typeId.slice(0, 8)}`,
        monetary: false,
        supportsLineItems: false,
    };

    await db.transaction(async (tx) =>
    {
        await tx.insert(departments).values({
            id: departmentId,
            code: `DEPT_${departmentId.slice(0, 8)}`,
            name: `Operations ${departmentId}`,
        });
        await tx.insert(departmentMemberships).values({
            userId: owner.id,
            departmentId,
            isPrimary: true,
        });
        await tx.insert(requestTypes).values({ id: typeId, code: definition.code });
        await tx.insert(requestTypeVersions).values({
            id: versionId,
            typeId,
            versionNumber: 1,
            definition,
        });
        await tx.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, typeId));
        await tx.insert(approvalPolicyVersions).values({
            id: policyId,
            typeId,
            code: `POL_${policyId.slice(0, 8)}`,
            versionNumber: 1,
            priority: 1,
            stages: [{ stageNumber: 1, reviewerAssignmentKeys: ["review"], slaBusinessMinutes: 480 }],
        });
        await tx.insert(reviewerAssignmentRules).values({
            id: randomUUID(),
            assignmentKey: "review",
            departmentId,
            reviewerId: reviewer.id,
        });
    });

    const content: CreateRequest = {
        typeId,
        formDefinitionVersionId: versionId,
        title: "Cleanup test request",
        justification: "Verify durable reservation reconciliation and cleanup worker",
        priority: "MEDIUM",
        fields: { category: "OPERATIONS" },
    };

    const draft = await requestService.Mutate(owner.actor, "create", null, content, randomUUID());
    return {
        owner,
        draft,
        requestId: draft.id,
        workingRevisionId: draft.workingRevision!.id,
    };
}

test("ATT-REC-01 expired UPLOADING reservation with committed attachments row heals to FINALIZED and preserves live object", async () =>
{
    const fx = await seedDraftFixture();
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `attachments/${fx.requestId}/${fx.workingRevisionId}/${attachmentId}`;
    const payload = pdfBytes("rec-01");
    const now = new Date();
    const storage = new InMemoryPrivateObjectStorage();
    await storage.PutObject({ storageKey, contentType: "application/pdf", bytes: payload });

    await db.transaction(async (tx) =>
    {
        await tx.insert(attachments).values({
            id: attachmentId,
            requestId: fx.requestId,
            revisionId: fx.workingRevisionId,
            uploadedBy: fx.owner.id,
            fileName: "committed.pdf",
            mediaType: "application/pdf",
            sizeBytes: payload.byteLength,
            storageKey,
            sha256: sha256Hex(payload),
            uploadedAt: new Date(now.getTime() - 120_000),
        });
        await tx.insert(attachmentUploadReservations).values({
            id: reservationId,
            attachmentId,
            requestId: fx.requestId,
            revisionId: fx.workingRevisionId,
            uploadedBy: fx.owner.id,
            storageKey,
            fileName: "committed.pdf",
            mediaType: "application/pdf",
            sizeBytes: payload.byteLength,
            sha256: sha256Hex(payload),
            status: "UPLOADING",
            createdAt: new Date(now.getTime() - 400_000),
            updatedAt: new Date(now.getTime() - 400_000),
            expiresAt: new Date(now.getTime() - 60_000),
        });
    });

    try
    {
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage, () => now);
        const summary = await worker.RunOnce({ now });
        expect(summary.reconciledUploading).toBeGreaterThanOrEqual(1);

        const healed = (await observer.connection
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.id, reservationId)))[0]!;
        expect(healed.status).toBe("FINALIZED");
        expect(healed.finalizedAt).not.toBeNull();
        expect(storage.Has(storageKey)).toBe(true);
        expect(await observer.connection.select().from(attachments).where(eq(attachments.id, attachmentId))).toHaveLength(1);
        expect(await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.storageKey, storageKey))).toHaveLength(0);
    }
    finally
    {
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
        await db.delete(attachments).where(eq(attachments.id, attachmentId));
    }
});

test("ATT-REC-02 expired UPLOADING reservation without attachments row transitions to ABANDONED, deletes orphan object, and marks job SUCCEEDED", async () =>
{
    const fx = await seedDraftFixture();
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `attachments/${fx.requestId}/${fx.workingRevisionId}/${attachmentId}`;
    const payload = pdfBytes("rec-02");
    const now = new Date();
    const storage = new InMemoryPrivateObjectStorage();
    await storage.PutObject({ storageKey, contentType: "application/pdf", bytes: payload });

    await db.insert(attachmentUploadReservations).values({
        id: reservationId,
        attachmentId,
        requestId: fx.requestId,
        revisionId: fx.workingRevisionId,
        uploadedBy: fx.owner.id,
        storageKey,
        fileName: "orphan.pdf",
        mediaType: "application/pdf",
        sizeBytes: payload.byteLength,
        sha256: sha256Hex(payload),
        status: "UPLOADING",
        createdAt: new Date(now.getTime() - 400_000),
        updatedAt: new Date(now.getTime() - 400_000),
        expiresAt: new Date(now.getTime() - 60_000),
    });

    try
    {
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage, () => now);
        const summary = await worker.RunOnce({ now });
        expect(summary.reconciledUploading).toBeGreaterThanOrEqual(1);
        expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);

        const abandoned = (await observer.connection
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.id, reservationId)))[0]!;
        expect(abandoned.status).toBe("ABANDONED");
        expect(abandoned.abandonedAt).not.toBeNull();
        expect(storage.Has(storageKey)).toBe(false);

        const jobs = await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.reservationId, reservationId));
        expect(jobs).toHaveLength(1);
        expect(jobs[0]).toMatchObject({
            reason: "STALE_RESERVATION",
            status: "SUCCEEDED",
            storageKey,
        });
        expect(jobs[0]?.completedAt).not.toBeNull();
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-03 unexpired UPLOADING reservation is left untouched", async () =>
{
    const fx = await seedDraftFixture();
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `attachments/${fx.requestId}/${fx.workingRevisionId}/${attachmentId}`;
    const payload = pdfBytes("rec-03");
    const now = new Date();
    const storage = new InMemoryPrivateObjectStorage();
    await storage.PutObject({ storageKey, contentType: "application/pdf", bytes: payload });

    await db.insert(attachmentUploadReservations).values({
        id: reservationId,
        attachmentId,
        requestId: fx.requestId,
        revisionId: fx.workingRevisionId,
        uploadedBy: fx.owner.id,
        storageKey,
        fileName: "inflight.pdf",
        mediaType: "application/pdf",
        sizeBytes: payload.byteLength,
        sha256: sha256Hex(payload),
        status: "UPLOADING",
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + 180_000),
    });

    try
    {
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage, () => now);
        await worker.RunOnce({ now });

        const current = (await observer.connection
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.id, reservationId)))[0]!;
        expect(current.status).toBe("UPLOADING");
        expect(current.finalizedAt).toBeNull();
        expect(current.abandonedAt).toBeNull();
        expect(storage.Has(storageKey)).toBe(true);
        expect(await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.storageKey, storageKey))).toHaveLength(0);
    }
    finally
    {
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-04 ABANDONED tombstone missing cleanup job is reconciled and orphan object is deleted", async () =>
{
    const fx = await seedDraftFixture();
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `attachments/${fx.requestId}/${fx.workingRevisionId}/${attachmentId}`;
    const payload = pdfBytes("rec-04");
    const now = new Date();
    const storage = new InMemoryPrivateObjectStorage();
    await storage.PutObject({ storageKey, contentType: "application/pdf", bytes: payload });

    await db.insert(attachmentUploadReservations).values({
        id: reservationId,
        attachmentId,
        requestId: fx.requestId,
        revisionId: fx.workingRevisionId,
        uploadedBy: fx.owner.id,
        storageKey,
        fileName: "tombstone.pdf",
        mediaType: "application/pdf",
        sizeBytes: payload.byteLength,
        sha256: sha256Hex(payload),
        status: "ABANDONED",
        createdAt: new Date(now.getTime() - 120_000),
        updatedAt: new Date(now.getTime() - 60_000),
        expiresAt: new Date(now.getTime() - 60_000),
        abandonedAt: new Date(now.getTime() - 60_000),
    });

    try
    {
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage, () => now);
        const summary = await worker.RunOnce({ now });
        expect(summary.reconciledTombstones).toBeGreaterThanOrEqual(1);
        expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
        expect(storage.Has(storageKey)).toBe(false);

        const jobs = await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.reservationId, reservationId));
        expect(jobs).toHaveLength(1);
        expect(jobs[0]).toMatchObject({
            reason: "STALE_RESERVATION",
            status: "SUCCEEDED",
            storageKey,
        });
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-05 concurrent worker runs use FOR UPDATE SKIP LOCKED to claim disjoint jobs and delete each object once", async () =>
{
    const now = new Date();
    const storage = new InMemoryPrivateObjectStorage();
    const deleteCounts = new Map<string, number>();

    storage.SetFaultHooks({
        onDeleteObject: async (key) =>
        {
            deleteCounts.set(key, (deleteCounts.get(key) ?? 0) + 1);
            await Promise.resolve();
        },
    });

    const jobSpecs = Array.from({ length: 6 }, (_, index) =>
    {
        const id = randomUUID();
        const attachmentId = randomUUID();
        return {
            id,
            attachmentId,
            storageKey: `attachments/skip-locked/${index}/${attachmentId}`,
        };
    });

    for (const spec of jobSpecs)
    {
        await storage.PutObject({
            storageKey: spec.storageKey,
            contentType: "application/pdf",
            bytes: pdfBytes(spec.id),
        });
    }

    await db.insert(attachmentCleanupJobs).values(
        jobSpecs.map((spec, index) => ({
            id: spec.id,
            reservationId: null,
            attachmentId: spec.attachmentId,
            storageKey: spec.storageKey,
            reason: "WORKING_DELETED" as const,
            status: "PENDING" as const,
            attemptCount: 0,
            maxAttempts: 10,
            nextAttemptAt: new Date(now.getTime() - (10 - index) * 1000),
            createdAt: now,
            updatedAt: now,
        })),
    );

    const jobIds = jobSpecs.map((spec) => spec.id);
    try
    {
        // Hold explicit FOR UPDATE row locks on the first two jobs and prove ClaimDueJobs skips them immediately.
        const lockedIds = [jobSpecs[0]!.id, jobSpecs[1]!.id];
        const unlockedIds = jobSpecs.slice(2).map((spec) => spec.id);
        let lockAcquired!: () => void;
        let releaseLock!: () => void;
        const lockReady = new Promise<void>((resolve) =>
        {
            lockAcquired = resolve;
        });
        const lockHold = new Promise<void>((resolve) =>
        {
            releaseLock = resolve;
        });

        const lockHolder = db.transaction(async (tx) =>
        {
            await tx.execute(sql`
                SELECT id FROM public.attachment_cleanup_jobs
                WHERE id IN (${lockedIds[0]}, ${lockedIds[1]})
                FOR UPDATE
            `);
            lockAcquired();
            await lockHold;
        });

        let claimedWhileLocked: Awaited<ReturnType<AttachmentCleanupRepository["ClaimDueJobs"]>>;
        try
        {
            await lockReady;
            const observerRepo = new AttachmentCleanupRepository(observer.connection);
            claimedWhileLocked = await observerRepo.ClaimDueJobs(now, 10, 60_000);
        }
        finally
        {
            releaseLock();
            await lockHolder;
        }

        const claimedLockedSet = new Set(claimedWhileLocked.map((job) => job.id));
        for (const id of lockedIds)
        {
            expect(claimedLockedSet.has(id)).toBe(false);
        }
        for (const id of unlockedIds)
        {
            expect(claimedLockedSet.has(id)).toBe(true);
        }

        // Reset all 6 jobs back to PENDING so two concurrent AttachmentCleanupWorker runs race over the full batch.
        await db
            .update(attachmentCleanupJobs)
            .set({
                status: "PENDING",
                claimToken: null,
                leaseExpiresAt: null,
                updatedAt: now,
            })
            .where(inArray(attachmentCleanupJobs.id, jobIds));

        const workerA = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage, () => now);
        const workerB = new AttachmentCleanupWorker(new AttachmentCleanupRepository(observer.connection), storage, () => now);

        const [summaryA, summaryB] = await Promise.all([
            workerA.RunOnce({ now, batchSize: 3 }),
            workerB.RunOnce({ now, batchSize: 3 }),
        ]);

        expect(summaryA.claimedJobs + summaryB.claimedJobs).toBe(6);
        expect(summaryA.succeededJobs + summaryB.succeededJobs).toBe(6);
        expect(summaryA.staleClaims + summaryB.staleClaims).toBe(0);

        for (const spec of jobSpecs)
        {
            expect(deleteCounts.get(spec.storageKey)).toBe(1);
            expect(storage.Has(spec.storageKey)).toBe(false);
        }

        const completedRows = await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(inArray(attachmentCleanupJobs.id, jobIds));
        expect(completedRows.every((row) => row.status === "SUCCEEDED")).toBe(true);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(inArray(attachmentCleanupJobs.id, jobIds));
    }
});

test("ATT-REC-06 expired PROCESSING lease is reclaimed by second worker while stale claim_token updates 0 rows", async () =>
{
    const now = new Date();
    const jobId = randomUUID();
    const attachmentId = randomUUID();
    const staleClaimToken = randomUUID();
    const storageKey = `attachments/lease-reclaim/${attachmentId}`;
    const storage = new InMemoryPrivateObjectStorage();
    await storage.PutObject({ storageKey, contentType: "application/pdf", bytes: pdfBytes("rec-06") });

    await db.insert(attachmentCleanupJobs).values({
        id: jobId,
        reservationId: null,
        attachmentId,
        storageKey,
        reason: "WORKING_DELETED",
        status: "PROCESSING",
        attemptCount: 0,
        maxAttempts: 10,
        nextAttemptAt: new Date(now.getTime() - 600_000),
        leaseExpiresAt: new Date(now.getTime() - 10_000),
        claimToken: staleClaimToken,
        createdAt: new Date(now.getTime() - 600_000),
        updatedAt: new Date(now.getTime() - 310_000),
    });

    try
    {
        const observerRepo = new AttachmentCleanupRepository(observer.connection);
        const workerB = new AttachmentCleanupWorker(observerRepo, storage, () => now);
        const summary = await workerB.RunOnce({ now });
        expect(summary.claimedJobs).toBeGreaterThanOrEqual(1);
        expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
        expect(storage.Has(storageKey)).toBe(false);

        const staleRepo = new AttachmentCleanupRepository(db);
        expect(await staleRepo.MarkJobSucceeded(jobId, staleClaimToken, now)).toBe(false);
        expect(await staleRepo.MarkJobAttemptFailed(jobId, staleClaimToken, "STALE_WORKER_ERROR", now)).toBe("STALE_CLAIM");

        const row = (await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(row.status).toBe("SUCCEEDED");
        expect(row.claimToken).toBeNull();
        expect(row.leaseExpiresAt).toBeNull();
        expect(row.lastError).toBeNull();
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId));
    }
});

test("ATT-REC-07 fault-injectable storage fails attempts 1..3 with sanitized errors and backoff (+1m, +2m, +4m) then succeeds on attempt 4", async () =>
{
    const baseTime = new Date("2026-11-28T06:00:00.000Z");
    const jobId = randomUUID();
    const attachmentId = randomUUID();
    const storageKey = `attachments/backoff/${attachmentId}`;
    const storage = new InMemoryPrivateObjectStorage();
    await storage.PutObject({ storageKey, contentType: "application/pdf", bytes: pdfBytes("rec-07") });

    let deleteAttempts = 0;
    storage.SetFaultHooks({
        onDeleteObject: async (key) =>
        {
            deleteAttempts++;
            if (deleteAttempts <= 3)
            {
                throw new Error(`gs://approval-system-attachments/${key} transient outage #${deleteAttempts}`);
            }
        },
    });

    await db.insert(attachmentCleanupJobs).values({
        id: jobId,
        reservationId: null,
        attachmentId,
        storageKey,
        reason: "COMMIT_CONFLICT",
        status: "PENDING",
        attemptCount: 0,
        maxAttempts: 10,
        nextAttemptAt: baseTime,
        createdAt: baseTime,
        updatedAt: baseTime,
    });

    try
    {
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage);

        const t1 = baseTime;
        const r1 = await worker.RunOnce({ now: t1 });
        expect(r1.retriedJobs).toBe(1);
        const j1 = (await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(j1.status).toBe("PENDING");
        expect(j1.attemptCount).toBe(1);
        expect(j1.nextAttemptAt.getTime()).toBe(t1.getTime() + 1 * 60_000);
        expect(j1.lastError).toBe("[redacted] transient outage #1");
        expect(j1.lastError).not.toContain(storageKey);

        const t2 = new Date(t1.getTime() + 1 * 60_000);
        const r2 = await worker.RunOnce({ now: t2 });
        expect(r2.retriedJobs).toBe(1);
        const j2 = (await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(j2.attemptCount).toBe(2);
        expect(j2.nextAttemptAt.getTime()).toBe(t2.getTime() + 2 * 60_000);

        const t3 = new Date(t2.getTime() + 2 * 60_000);
        const r3 = await worker.RunOnce({ now: t3 });
        expect(r3.retriedJobs).toBe(1);
        const j3 = (await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(j3.attemptCount).toBe(3);
        expect(j3.nextAttemptAt.getTime()).toBe(t3.getTime() + 4 * 60_000);

        const t4 = new Date(t3.getTime() + 4 * 60_000);
        const r4 = await worker.RunOnce({ now: t4 });
        expect(r4.succeededJobs).toBe(1);
        const j4 = (await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(j4.status).toBe("SUCCEEDED");
        expect(j4.completedAt).not.toBeNull();
        expect(storage.Has(storageKey)).toBe(false);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId));
    }
});

test("ATT-REC-08 job at attempt_count = 9 and max_attempts = 10 transitions to FAILED on attempt 10 and clears lease fields", async () =>
{
    const now = new Date();
    const jobId = randomUUID();
    const attachmentId = randomUUID();
    const storageKey = `attachments/exhausted/${attachmentId}`;
    const storage = new InMemoryPrivateObjectStorage({
        onDeleteObject: async () =>
        {
            throw new PrivateObjectStorageError("STORAGE_UNAVAILABLE", "Persistent storage failure");
        },
    });

    await db.insert(attachmentCleanupJobs).values({
        id: jobId,
        reservationId: null,
        attachmentId,
        storageKey,
        reason: "WORKING_DELETED",
        status: "PENDING",
        attemptCount: 9,
        maxAttempts: 10,
        nextAttemptAt: now,
        createdAt: new Date(now.getTime() - 3_600_000),
        updatedAt: now,
    });

    try
    {
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage, () => now);
        const summary = await worker.RunOnce({ now });
        expect(summary.failedJobs).toBe(1);

        const failed = (await observer.connection.select().from(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(failed.status).toBe("FAILED");
        expect(failed.attemptCount).toBe(10);
        expect(failed.leaseExpiresAt).toBeNull();
        expect(failed.claimToken).toBeNull();
        expect(failed.lastError).toBe("STORAGE_UNAVAILABLE");
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId));
    }
});

test("ATT-REC-09 HTTP DELETE succeeds 204 while storage is offline and cleanup worker deletes object once storage recovers", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const attachmentService = new AttachmentService(new AttachmentUnitOfWork(db), storage);

    const environment = readEnvironment({
        NODE_ENV: "test",
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        AUTH_JWT_SECRET: "issue13-rec09-pg-test-secret-0123456789012",
        AUTH_JWT_ISSUER: "issue13-pg-tests",
        AUTH_JWT_AUDIENCE: "issue13-api",
        AUTH_ALLOWED_ORIGINS: "http://localhost:3000",
        AUTH_COOKIE_SECURE: "false",
    });
    const identity = await createIdentityComposition(environment, database);
    const app = createApplication(
        undefined,
        identity,
        requestService,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { attachments: attachmentService, attachmentStorage: storage },
    );
    const token = await new TokenProvider(
        environment.AUTH_JWT_SECRET,
        { Now: () => new Date() },
        environment.AUTH_JWT_ISSUER,
        environment.AUTH_JWT_AUDIENCE,
    ).Sign(fx.owner.id, fx.owner.actor.family.id, fx.owner.actor.account.authVersion);

    const form = new FormData();
    const bytes = pdfBytes("rec-09-offline");
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    form.append("file", new File([buffer], "offline-delete.pdf", { type: "application/pdf" }));
    form.append("workingRevisionId", fx.workingRevisionId);

    const uploadRes = await app.handle(
        new Request(`http://localhost/api/v1/requests/${fx.requestId}/attachments`, {
            method: "POST",
            headers: { authorization: `Bearer ${token}` },
            body: form,
        }),
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = attachmentSchema.parse(await uploadRes.json());
    const storedKey = storage.Keys().find((key) => key.includes(uploaded.id))!;
    expect(storedKey).toBeDefined();

    // Simulate storage outage during HTTP DELETE: DELETE still succeeds 204 atomically.
    storage.SetFaultHooks({
        onDeleteObject: async () =>
        {
            throw new PrivateObjectStorageError("STORAGE_UNAVAILABLE", "Storage offline");
        },
    });

    const deleteRes = await app.handle(
        new Request(`http://localhost/api/v1/requests/${fx.requestId}/attachments/${uploaded.id}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${token}` },
        }),
    );
    expect(deleteRes.status).toBe(204);
    expect(storage.Has(storedKey)).toBe(true);

    const pendingJob = (await observer.connection
        .select()
        .from(attachmentCleanupJobs)
        .where(and(eq(attachmentCleanupJobs.attachmentId, uploaded.id), eq(attachmentCleanupJobs.reason, "WORKING_DELETED"))))[0]!;
    expect(pendingJob.status).toBe("PENDING");

    try
    {
        // Recover storage and run cleanup worker.
        storage.ClearFaultHooks();
        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), storage);
        const summary = await worker.RunOnce();
        expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
        expect(storage.Has(storedKey)).toBe(false);

        const completedJob = (await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.id, pendingJob.id)))[0]!;
        expect(completedJob.status).toBe("SUCCEEDED");
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, pendingJob.id));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.attachmentId, uploaded.id));
    }
});

test("ATT-REC-10 CLI script apps/api/scripts/cleanup-attachments.ts processes due jobs against test DB and exits 0 cleanly", async () =>
{
    const fx = await seedDraftFixture();
    const testDatabaseUrl = assertTestDatabaseTarget(process.env);
    const jobId = randomUUID();
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const expiredAttachmentId = randomUUID();
    const now = new Date();
    const jobStorageKey = `attachments/cli-job/${attachmentId}`;
    const expiredStorageKey = `attachments/cli-res/${expiredAttachmentId}`;

    await db.insert(attachmentCleanupJobs).values({
        id: jobId,
        reservationId: null,
        attachmentId,
        storageKey: jobStorageKey,
        reason: "WORKING_DELETED",
        status: "PENDING",
        attemptCount: 0,
        maxAttempts: 10,
        nextAttemptAt: new Date(now.getTime() - 5_000),
        createdAt: now,
        updatedAt: now,
    });

    await db.insert(attachmentUploadReservations).values({
        id: reservationId,
        attachmentId: expiredAttachmentId,
        requestId: fx.requestId,
        revisionId: fx.workingRevisionId,
        uploadedBy: fx.owner.id,
        storageKey: expiredStorageKey,
        fileName: "cli-expired.pdf",
        mediaType: "application/pdf",
        sizeBytes: 32,
        sha256: "d".repeat(64),
        status: "UPLOADING",
        createdAt: new Date(now.getTime() - 400_000),
        updatedAt: new Date(now.getTime() - 400_000),
        expiresAt: new Date(now.getTime() - 60_000),
    });

    try
    {
        const apiRoot = fileURLToPath(new URL("../..", import.meta.url));
        const result = await execFileAsync(
            process.execPath,
            ["--import", "tsx", "scripts/cleanup-attachments.ts"],
            {
                cwd: apiRoot,
                env: {
                    ...process.env,
                    NODE_ENV: "test",
                    DATABASE_URL: testDatabaseUrl,
                    ATTACHMENT_STORAGE_DRIVER: "memory",
                },
            },
        );

        const lastLine = result.stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? "{}";
        const parsed = JSON.parse(lastLine) as {
            code: string;
            reconciledUploading: number;
            succeededJobs: number;
        };
        expect(parsed.code).toBe("ATTACHMENT_CLEANUP_COMPLETED");
        expect(parsed.reconciledUploading).toBeGreaterThanOrEqual(1);
        expect(parsed.succeededJobs).toBeGreaterThanOrEqual(2);

        const finishedJob = (await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(finishedJob.status).toBe("SUCCEEDED");

        const finishedReservation = (await observer.connection
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.id, reservationId)))[0]!;
        expect(finishedReservation.status).toBe("ABANDONED");

        const reconciledJob = (await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.reservationId, reservationId)))[0]!;
        expect(reconciledJob.status).toBe("SUCCEEDED");
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId));
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-11 expired reservation already reclaimed by cleanup cannot finalize a dangling attachment", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const unit = new AttachmentUnitOfWork(db);
    const cleanupRepo = new AttachmentCleanupRepository(db);
    const worker = new AttachmentCleanupWorker(cleanupRepo, storage);

    const bytes = pdfBytes("expiry-race");
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/expiry-race.pdf`;
    const pastExpiry = new Date(Date.now() - 60_000);

    try
    {
        await unit.Run((repo) =>
            repo.CreateUploadReservation({
                id: reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "expiry-race.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
                expiresAt: pastExpiry,
            }),
        );

        await storage.PutObject({ storageKey, contentType: "application/pdf", bytes });

        // Cleanup runs after the 5-minute reservation TTL expires and removes the unfinalized object.
        const summary = await worker.RunOnce({ now: new Date() });
        expect(summary.reconciledUploading).toBeGreaterThanOrEqual(1);
        expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
        expect(storage.Has(storageKey)).toBe(false);

        // Late finalization after cleanup must reject with REQUEST_STALE and never insert dangling metadata.
        const finalized = await unit.Run((repo) =>
            repo.FinalizeUpload({
                actor: fx.owner.actor,
                reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "expiry-race.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
            }),
        );

        expect(finalized).toEqual({ status: "CONFLICT", errorCode: "REQUEST_STALE" });

        const rows = await observer.connection
            .select()
            .from(attachments)
            .where(eq(attachments.id, attachmentId));
        expect(rows).toHaveLength(0);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-12 object written after initial cleanup SUCCEEDED is removed on next reconciliation interval", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const unit = new AttachmentUnitOfWork(db);
    const cleanupRepo = new AttachmentCleanupRepository(db);
    let currentTime = new Date("2026-11-28T10:00:00.000Z");
    const worker = new AttachmentCleanupWorker(cleanupRepo, storage, () => currentTime);

    const bytes = pdfBytes("late-write");
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/late-write.pdf`;

    try
    {
        await unit.Run((repo) =>
            repo.CreateUploadReservation({
                id: reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "late-write.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
                expiresAt: new Date(currentTime.getTime() - 60_000),
            }),
        );

        // First cleanup runs while delayed storage write has not completed yet.
        const firstRun = await worker.RunOnce({ now: currentTime });
        expect(firstRun.reconciledUploading).toBeGreaterThanOrEqual(1);
        expect(firstRun.succeededJobs).toBeGreaterThanOrEqual(1);

        const abandonedReservation = (await observer.connection
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.id, reservationId)))[0]!;
        expect(abandonedReservation.status).toBe("ABANDONED");

        const initialJob = (await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.reservationId, reservationId)))[0]!;
        expect(initialJob.status).toBe("SUCCEEDED");

        // Delayed storage write completes after cleanup succeeded; API never finalizes.
        await storage.PutObject({ storageKey, contentType: "application/pdf", bytes });
        expect(storage.Has(storageKey)).toBe(true);

        // Advance injected clock by 10 minutes to next reconciliation interval.
        currentTime = new Date(currentTime.getTime() + 10 * 60_000);
        const secondRun = await worker.RunOnce({ now: currentTime });
        expect(secondRun.reconciledTombstones).toBeGreaterThanOrEqual(1);
        expect(secondRun.succeededJobs).toBeGreaterThanOrEqual(1);
        expect(storage.Has(storageKey)).toBe(false);

        const attachmentRows = await observer.connection
            .select()
            .from(attachments)
            .where(eq(attachments.id, attachmentId));
        expect(attachmentRows).toHaveLength(0);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-13 reconciliation leaves finalized attachment metadata and binary untouched", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const unit = new AttachmentUnitOfWork(db);
    const cleanupRepo = new AttachmentCleanupRepository(db);
    const worker = new AttachmentCleanupWorker(cleanupRepo, storage);

    const bytes = pdfBytes("finalized-live");
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/finalized-live.pdf`;

    try
    {
        await unit.Run((repo) =>
            repo.CreateUploadReservation({
                id: reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "finalized-live.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
                expiresAt: new Date(Date.now() - 60_000),
            }),
        );
        await storage.PutObject({ storageKey, contentType: "application/pdf", bytes });

        const finalized = await unit.Run((repo) =>
            repo.FinalizeUpload({
                actor: fx.owner.actor,
                reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "finalized-live.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
            }),
        );
        expect(finalized.status).toBe("FINALIZED");

        const summary = await worker.RunOnce({ now: new Date(Date.now() + 20 * 60_000) });
        expect(summary.failedJobs).toBe(0);
        expect(storage.Has(storageKey)).toBe(true);

        const rows = await observer.connection.select().from(attachments).where(eq(attachments.id, attachmentId));
        expect(rows).toHaveLength(1);
    }
    finally
    {
        await db.delete(attachments).where(eq(attachments.id, attachmentId));
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.attachmentId, attachmentId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-14 two workers reconciling the same tombstone produce no duplicate active cleanup job", async () =>
{
    const fx = await seedDraftFixture();
    const repo1 = new AttachmentCleanupRepository(db);
    const repo2 = new AttachmentCleanupRepository(observer.connection);
    const now = new Date("2026-11-28T11:00:00.000Z");

    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/concurrent-tombstone.pdf`;

    try
    {
        await db.insert(attachmentUploadReservations).values({
            id: reservationId,
            attachmentId,
            requestId: fx.requestId,
            revisionId: fx.workingRevisionId,
            uploadedBy: fx.owner.id,
            storageKey,
            fileName: "concurrent-tombstone.pdf",
            mediaType: "application/pdf",
            sizeBytes: 32,
            sha256: "e".repeat(64),
            status: "ABANDONED",
            createdAt: new Date(now.getTime() - 120_000),
            updatedAt: new Date(now.getTime() - 60_000),
            expiresAt: new Date(now.getTime() - 60_000),
            abandonedAt: new Date(now.getTime() - 60_000),
        });

        await Promise.all([
            repo1.ReconcileAbandonedTombstones(now, 100),
            repo2.ReconcileAbandonedTombstones(now, 100),
        ]);

        const jobs = await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.reservationId, reservationId));
        expect(jobs).toHaveLength(1);
        expect(jobs[0]!.status).toBe("PENDING");
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-15 terminal FAILED cleanup job reports failedJobs=1, sanitizes error, and is not reset by future reconciliation", async () =>
{
    const fx = await seedDraftFixture();
    const cleanupRepo = new AttachmentCleanupRepository(db);
    let currentTime = new Date("2026-11-28T12:00:00.000Z");

    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const jobId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/terminal-fail.pdf`;

    const failingStorage = {
        PutObject: async () => undefined,
        ReadObjectStream: async () =>
        {
            throw new Error("unused");
        },
        HeadObject: async () => ({ exists: false }),
        DeleteObject: async () =>
        {
            throw new Error(`GCS delete failed for gs://approval-system-attachments/${storageKey} with private_key=secret`);
        },
    };
    const worker = new AttachmentCleanupWorker(cleanupRepo, failingStorage, () => currentTime);

    try
    {
        await db.insert(attachmentUploadReservations).values({
            id: reservationId,
            attachmentId,
            requestId: fx.requestId,
            revisionId: fx.workingRevisionId,
            uploadedBy: fx.owner.id,
            storageKey,
            fileName: "terminal-fail.pdf",
            mediaType: "application/pdf",
            sizeBytes: 32,
            sha256: "f".repeat(64),
            status: "ABANDONED",
            createdAt: new Date(currentTime.getTime() - 600_000),
            updatedAt: new Date(currentTime.getTime() - 600_000),
            expiresAt: new Date(currentTime.getTime() - 500_000),
            abandonedAt: new Date(currentTime.getTime() - 500_000),
        });

        await db.insert(attachmentCleanupJobs).values({
            id: jobId,
            reservationId,
            attachmentId,
            storageKey,
            reason: "STALE_RESERVATION",
            status: "PENDING",
            attemptCount: 9,
            maxAttempts: 10,
            nextAttemptAt: new Date(currentTime.getTime() - 1_000),
            createdAt: currentTime,
            updatedAt: currentTime,
        });

        const firstRun = await worker.RunOnce({ now: currentTime });
        expect(firstRun.failedJobs).toBe(1);

        const failedJob = (await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(failedJob.status).toBe("FAILED");
        expect(failedJob.attemptCount).toBe(10);
        expect(failedJob.lastError).toBeTruthy();
        expect(failedJob.lastError).not.toContain(storageKey);
        expect(failedJob.lastError).not.toContain("gs://");

        // Advancing clock past recheck interval must NOT reopen terminal FAILED job.
        currentTime = new Date(currentTime.getTime() + 20 * 60_000);
        const laterRun = await worker.RunOnce({ now: currentTime });
        expect(laterRun.failedJobs).toBe(0);

        const stillFailed = (await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.id, jobId)))[0]!;
        expect(stillFailed.status).toBe("FAILED");
        expect(stillFailed.attemptCount).toBe(10);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, jobId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-16 recheck interval not reached does not prematurely reprocess SUCCEEDED tombstone", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const unit = new AttachmentUnitOfWork(db);
    const cleanupRepo = new AttachmentCleanupRepository(db);
    let currentTime = new Date("2026-11-28T13:00:00.000Z");
    const worker = new AttachmentCleanupWorker(cleanupRepo, storage, () => currentTime);

    const bytes = pdfBytes("not-due-yet");
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/not-due-yet.pdf`;

    try
    {
        await unit.Run((repo) =>
            repo.CreateUploadReservation({
                id: reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "not-due-yet.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
                expiresAt: new Date(currentTime.getTime() - 60_000),
            }),
        );

        await worker.RunOnce({ now: currentTime });
        await storage.PutObject({ storageKey, contentType: "application/pdf", bytes });

        // Advance only 9 minutes (< 10-minute recheck interval): should not rearm yet.
        currentTime = new Date(currentTime.getTime() + 9 * 60_000);
        const earlyRun = await worker.RunOnce({ now: currentTime });
        expect(earlyRun.claimedJobs).toBe(0);
        expect(storage.Has(storageKey)).toBe(true);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.reservationId, reservationId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-17 when due tombstones exceed batch limit, later due records are eventually processed without starvation", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const cleanupRepo = new AttachmentCleanupRepository(db);
    let currentTime = new Date("2026-11-28T14:00:00.000Z");
    const worker = new AttachmentCleanupWorker(cleanupRepo, storage, () => currentTime);

    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const resIds = [randomUUID(), randomUUID(), randomUUID()];
    const keys = ids.map((id, i) => `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${id}/batch-${i}.pdf`);

    try
    {
        for (let i = 0; i < 3; i++)
        {
            const bytes = pdfBytes(`batch-${i}`);
            await storage.PutObject({ storageKey: keys[i]!, contentType: "application/pdf", bytes });
            await db.insert(attachmentUploadReservations).values({
                id: resIds[i]!,
                attachmentId: ids[i]!,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey: keys[i]!,
                fileName: `batch-${i}.pdf`,
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
                status: "ABANDONED",
                createdAt: new Date(currentTime.getTime() - (300 - i * 10) * 1000),
                updatedAt: new Date(currentTime.getTime() - (300 - i * 10) * 1000),
                expiresAt: new Date(currentTime.getTime() - (200 - i * 10) * 1000),
                abandonedAt: new Date(currentTime.getTime() - (200 - i * 10) * 1000),
            });
        }

        const firstBatch = await worker.RunOnce({ now: currentTime, reconcileLimit: 2, batchSize: 2 });
        expect(firstBatch.reconciledTombstones).toBe(2);
        expect(firstBatch.succeededJobs).toBe(2);

        // Next run at +1s: the first two now have nextAttemptAt = +10m, so the 3rd record is processed.
        currentTime = new Date(currentTime.getTime() + 1_000);
        const secondBatch = await worker.RunOnce({ now: currentTime, reconcileLimit: 2, batchSize: 2 });
        expect(secondBatch.reconciledTombstones).toBeGreaterThanOrEqual(1);
        expect(secondBatch.succeededJobs).toBeGreaterThanOrEqual(1);

        expect(storage.Has(keys[0]!)).toBe(false);
        expect(storage.Has(keys[1]!)).toBe(false);
        expect(storage.Has(keys[2]!)).toBe(false);
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(inArray(attachmentCleanupJobs.reservationId, resIds));
        await db.delete(attachmentUploadReservations).where(inArray(attachmentUploadReservations.id, resIds));
    }
});

test("ATT-REC-18 finalization or compensation on an already finalized reservation never enqueues cleanup of live object", async () =>
{
    const fx = await seedDraftFixture();
    const storage = new InMemoryPrivateObjectStorage();
    const unit = new AttachmentUnitOfWork(db);

    const bytes = pdfBytes("protect-finalized");
    const attachmentId = randomUUID();
    const reservationId = randomUUID();
    const storageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${attachmentId}/protect-finalized.pdf`;

    try
    {
        await unit.Run((repo) =>
            repo.CreateUploadReservation({
                id: reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "protect-finalized.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
                expiresAt: new Date(Date.now() + 300_000),
            }),
        );
        await storage.PutObject({ storageKey, contentType: "application/pdf", bytes });

        const firstFinalize = await unit.Run((repo) =>
            repo.FinalizeUpload({
                actor: fx.owner.actor,
                reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "protect-finalized.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
            }),
        );
        expect(firstFinalize.status).toBe("FINALIZED");

        // Duplicate FinalizeUpload and direct AbandonReservationAndEnqueueCleanup must not enqueue cleanup.
        const duplicateFinalize = await unit.Run((repo) =>
            repo.FinalizeUpload({
                actor: fx.owner.actor,
                reservationId,
                attachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey,
                fileName: "protect-finalized.pdf",
                mediaType: "application/pdf",
                sizeBytes: bytes.byteLength,
                sha256: sha256Hex(bytes),
            }),
        );
        expect(duplicateFinalize).toEqual({ status: "CONFLICT", errorCode: "REQUEST_STALE" });

        await unit.Run((repo) =>
            repo.AbandonReservationAndEnqueueCleanup({
                reservationId,
                attachmentId,
                storageKey,
                reason: "COMMIT_CONFLICT",
            }),
        );

        const cleanupJobs = await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.storageKey, storageKey));
        expect(cleanupJobs).toHaveLength(0);

        const liveAttachments = await observer.connection
            .select()
            .from(attachments)
            .where(eq(attachments.id, attachmentId));
        expect(liveAttachments).toHaveLength(1);
        expect(storage.Has(storageKey)).toBe(true);
    }
    finally
    {
        await db.delete(attachments).where(eq(attachments.id, attachmentId));
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.storageKey, storageKey));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, reservationId));
    }
});

test("ATT-REC-19 missing reservation or ABANDONED reservation with FAILED job never crashes FK or reopens terminal failure", async () =>
{
    const fx = await seedDraftFixture();
    const unit = new AttachmentUnitOfWork(db);

    const missingReservationId = randomUUID();
    const missingAttachmentId = randomUUID();
    const missingStorageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${missingAttachmentId}/missing.pdf`;

    const abandonedReservationId = randomUUID();
    const abandonedAttachmentId = randomUUID();
    const abandonedStorageKey = `requests/${fx.requestId}/revisions/${fx.workingRevisionId}/${abandonedAttachmentId}/failed.pdf`;
    const failedJobId = randomUUID();
    const now = new Date("2026-11-28T15:00:00.000Z");

    try
    {
        // Missing reservation must return REQUEST_STALE cleanly without FK violation.
        const missingResult = await unit.Run((repo) =>
            repo.FinalizeUpload({
                actor: fx.owner.actor,
                reservationId: missingReservationId,
                attachmentId: missingAttachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey: missingStorageKey,
                fileName: "missing.pdf",
                mediaType: "application/pdf",
                sizeBytes: 32,
                sha256: "a".repeat(64),
            }),
        );
        expect(missingResult).toEqual({ status: "CONFLICT", errorCode: "REQUEST_STALE" });

        // ABANDONED reservation with terminal FAILED job must not get duplicate PENDING job or reopen FAILED.
        await db.insert(attachmentUploadReservations).values({
            id: abandonedReservationId,
            attachmentId: abandonedAttachmentId,
            requestId: fx.requestId,
            revisionId: fx.workingRevisionId,
            uploadedBy: fx.owner.id,
            storageKey: abandonedStorageKey,
            fileName: "failed.pdf",
            mediaType: "application/pdf",
            sizeBytes: 32,
            sha256: "b".repeat(64),
            status: "ABANDONED",
            createdAt: now,
            updatedAt: now,
            expiresAt: now,
            abandonedAt: now,
        });
        await db.insert(attachmentCleanupJobs).values({
            id: failedJobId,
            reservationId: abandonedReservationId,
            attachmentId: abandonedAttachmentId,
            storageKey: abandonedStorageKey,
            reason: "STALE_RESERVATION",
            status: "FAILED",
            attemptCount: 10,
            maxAttempts: 10,
            nextAttemptAt: now,
            lastError: "STORAGE_UNAVAILABLE",
            createdAt: now,
            updatedAt: now,
        });

        const abandonedResult = await unit.Run((repo) =>
            repo.FinalizeUpload({
                actor: fx.owner.actor,
                reservationId: abandonedReservationId,
                attachmentId: abandonedAttachmentId,
                requestId: fx.requestId,
                revisionId: fx.workingRevisionId,
                uploadedBy: fx.owner.id,
                storageKey: abandonedStorageKey,
                fileName: "failed.pdf",
                mediaType: "application/pdf",
                sizeBytes: 32,
                sha256: "b".repeat(64),
            }),
        );
        expect(abandonedResult).toEqual({ status: "CONFLICT", errorCode: "REQUEST_STALE" });

        const jobs = await observer.connection
            .select()
            .from(attachmentCleanupJobs)
            .where(eq(attachmentCleanupJobs.reservationId, abandonedReservationId));
        expect(jobs).toHaveLength(1);
        expect(jobs[0]!.status).toBe("FAILED");
    }
    finally
    {
        await db.delete(attachmentCleanupJobs).where(eq(attachmentCleanupJobs.id, failedJobId));
        await db.delete(attachmentUploadReservations).where(eq(attachmentUploadReservations.id, abandonedReservationId));
    }
});
