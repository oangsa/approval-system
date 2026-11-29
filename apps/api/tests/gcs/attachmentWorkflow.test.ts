import { createHash, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
    attachmentSchema,
    type CreateRequest,
    type PublishedRequestType,
    type UserRole,
} from "@workflow/contracts";
import { createTestDatabase } from "../helpers/testDatabase";
import { loadTestEnvironment } from "../helpers/testEnvironment";
import { AttachmentCleanupWorker } from "../../src/Applications/Requests/AttachmentCleanupWorker";
import { AttachmentService } from "../../src/Applications/Requests/AttachmentService";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import type { IActor } from "../../src/Domains/Identity/Identity";
import {
    PrivateObjectStorageError,
    type IAttachmentUnitOfWork,
    type IPrivateObjectStorage,
    type IPutObjectInput,
} from "../../src/Domains/Requests/AttachmentPorts";
import { readEnvironment } from "../../src/Infrastructures/Configuration/environment";
import { AttachmentCleanupRepository } from "../../src/Infrastructures/Database/Repositories/AttachmentCleanupRepository";
import { AttachmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AttachmentRepository";
import { IdentityRepository } from "../../src/Infrastructures/Database/Repositories/IdentityRepository";
import { RequestUnitOfWork } from "../../src/Infrastructures/Database/Repositories/RequestRepository";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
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
import { CreatePrivateObjectStorage, type GcsPrivateObjectStorage } from "../../src/Infrastructures/Storage";
import { createIdentityComposition } from "../../src/Presentations/composition";
import { createApplication } from "../../src/Presentations/createApplication";

const PRODUCTION_BUCKET = "approval-system-attachments";

function normalizeBucketName(rawBucket: string | undefined): string
{
    return (rawBucket ?? "").trim().replace(/^gs:\/\//, "").replace(/\/+$/, "");
}

function assertSafeGcsTestBucket(rawBucket: string | undefined): string
{
    const normalized = normalizeBucketName(rawBucket);
    if (normalized === PRODUCTION_BUCKET)
    {
        throw new Error(
            `Refusing to run live GCS workflow tests against production bucket "${PRODUCTION_BUCKET}". Set GCS_TEST_BUCKET to an isolated test bucket.`,
        );
    }
    return normalized;
}

const testBucket = assertSafeGcsTestBucket(process.env.GCS_TEST_BUCKET);
const hasTestBucket = testBucket.length > 0;
const testProjectId = process.env.GCS_PROJECT_ID?.trim() || undefined;

if (!hasTestBucket)
{
    console.info("[test:storage] Skipping live GCS workflow tests (GCS-IT-07, GCS-IT-09..13): GCS_TEST_BUCKET is not configured.");
}

async function readAllBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array>
{
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true)
    {
        const { value, done } = await reader.read();
        if (done)
        {
            break;
        }
        chunks.push(value);
        total += value.byteLength;
    }

    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks)
    {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return combined;
}

function sha256Hex(bytes: Uint8Array): string
{
    return createHash("sha256").update(bytes).digest("hex");
}

function pdfBytes(label: string): Uint8Array
{
    return new TextEncoder().encode(`%PDF-1.7\n%gcs-workflow-${label}\n`);
}

function deferred<T = void>()
{
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) =>
    {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

describe.runIf(hasTestBucket)("Live GCS Attachment Workflows and Recovery (GCS-IT-07, GCS-IT-09..13)", () =>
{
    let database!: ReturnType<typeof createTestDatabase>;
    let observer!: ReturnType<typeof createTestDatabase>;
    let db!: ReturnType<typeof createTestDatabase>["connection"];
    let requestService!: RequestService;
    const createdStorageKeys = new Set<string>();
    let liveStorage: GcsPrivateObjectStorage;

    function trackStorage(inner: IPrivateObjectStorage): IPrivateObjectStorage
    {
        return {
            PutObject(input: IPutObjectInput)
            {
                createdStorageKeys.add(input.storageKey);
                return inner.PutObject(input);
            },
            ReadObjectStream: (key) => inner.ReadObjectStream(key),
            DeleteObject: (key) => inner.DeleteObject(key),
            HeadObject: (key) => inner.HeadObject(key),
        };
    }

    async function seedActor(displayName: string, roles: readonly UserRole[]): Promise<{ id: string; familyId: string; actor: IActor }>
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
        return { id, familyId, actor };
    }

    async function seedDraftFixture()
    {
        const owner = await seedActor("GCS Workflow Owner", ["REQUESTER"]);
        const reviewer = await seedActor("GCS Workflow Reviewer", ["REVIEWER"]);
        const departmentId = randomUUID();
        const typeId = randomUUID();
        const versionId = randomUUID();
        const policyId = randomUUID();

        const definition: PublishedRequestType = {
            ...seededDefinition,
            id: typeId,
            versionId,
            code: `GCS_${typeId.slice(0, 8)}`,
            monetary: false,
            supportsLineItems: false,
        };

        await db.transaction(async (tx) =>
        {
            await tx.insert(departments).values({
                id: departmentId,
                code: `DEPT_${departmentId.slice(0, 8)}`,
                name: "Operations",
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
            title: "GCS workflow verification request",
            justification: "Verify live GCS attachment lifecycle and recovery",
            priority: "MEDIUM",
            fields: { category: "OPERATIONS" },
        };

        const draft = await requestService.Mutate(owner.actor, "create", null, content, randomUUID());
        return {
            owner,
            reviewer,
            draft,
            requestId: draft.id,
            workingRevisionId: draft.workingRevision!.id,
        };
    }

    beforeAll(async () =>
    {
        loadTestEnvironment();
        database = createTestDatabase();
        observer = createTestDatabase();
        db = database.connection;
        requestService = new RequestService(new RequestUnitOfWork(db));

        liveStorage = CreatePrivateObjectStorage({
            ATTACHMENT_STORAGE_DRIVER: "gcs",
            GCS_PROJECT_ID: testProjectId,
            GCS_BUCKET_NAME: testBucket,
        }) as GcsPrivateObjectStorage;

        try
        {
            await liveStorage.HeadObject(`gcs-workflow-probe/${randomUUID()}`);
        }
        catch (error)
        {
            throw new Error(
                "GCP Application Default Credentials (ADC) or GCS test bucket access is not configured. Run `gcloud auth application-default login` or verify GCS_TEST_BUCKET permissions.",
                { cause: error },
            );
        }
    });

    afterAll(async () =>
    {
        if (liveStorage)
        {
            for (const key of createdStorageKeys)
            {
                await liveStorage.DeleteObject(key).catch(() => undefined);
            }
        }
        await database?.Close();
        await observer?.Close();
    });

    it("GCS-IT-07 exercises HTTP API upload, download, delete, and cleanup worker against live GCS", async () =>
    {
        const fx = await seedDraftFixture();
        const env = readEnvironment({
            ...process.env,
            NODE_ENV: "test",
            DATABASE_URL: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL,
            AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET ?? "test-secret-key-at-least-32-characters-long",
            AUTH_COOKIE_SECURE: "false",
            ATTACHMENT_STORAGE_DRIVER: "gcs",
            GCS_PROJECT_ID: testProjectId,
            GCS_BUCKET_NAME: testBucket,
        });
        const trackedStorage = trackStorage(liveStorage);
        const attachmentService = new AttachmentService(new AttachmentUnitOfWork(db), trackedStorage);
        const identity = await createIdentityComposition(env, database);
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
            { attachments: attachmentService, attachmentStorage: trackedStorage },
        );
        const token = await new TokenProvider(
            env.AUTH_JWT_SECRET,
            { Now: () => new Date() },
            env.AUTH_JWT_ISSUER,
            env.AUTH_JWT_AUDIENCE,
        ).Sign(fx.owner.id, fx.owner.familyId, fx.owner.actor.account.authVersion);

        const payload = pdfBytes("it-07-http");
        const form = new FormData();
        form.set("file", new File([Buffer.from(payload)], "live-api-evidence.pdf", { type: "application/pdf" }));
        form.set("workingRevisionId", fx.workingRevisionId);

        const uploadResponse = await app.handle(new Request(`http://localhost/api/v1/requests/${fx.requestId}/attachments`, {
            method: "POST",
            headers: { authorization: `Bearer ${token}` },
            body: form,
        }));
        expect(uploadResponse.status).toBe(201);
        const uploaded = attachmentSchema.parse(await uploadResponse.json());

        const [storedRow] = await db
            .select({ storageKey: attachments.storageKey })
            .from(attachments)
            .where(eq(attachments.id, uploaded.id));
        expect(storedRow).toBeDefined();
        const storageKey = storedRow!.storageKey;
        createdStorageKeys.add(storageKey);

        try
        {
            expect(await liveStorage.HeadObject(storageKey)).toEqual({
                exists: true,
                sizeBytes: payload.byteLength,
                contentType: "application/pdf",
            });

            const downloadResponse = await app.handle(new Request(`http://localhost/api/v1/attachments/${uploaded.id}/download`, {
                method: "GET",
                headers: { authorization: `Bearer ${token}` },
            }));
            expect(downloadResponse.status).toBe(200);
            const downloaded = new Uint8Array(await downloadResponse.arrayBuffer());
            expect(sha256Hex(downloaded)).toBe(sha256Hex(payload));

            const deleteResponse = await app.handle(new Request(`http://localhost/api/v1/requests/${fx.requestId}/attachments/${uploaded.id}`, {
                method: "DELETE",
                headers: { authorization: `Bearer ${token}` },
            }));
            expect(deleteResponse.status).toBe(204);

            const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
            const summary = await worker.RunOnce({ now: new Date(Date.now() + 1_000) });
            expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
            expect(await liveStorage.HeadObject(storageKey)).toEqual({ exists: false });
        }
        finally
        {
            await liveStorage.DeleteObject(storageKey).catch(() => undefined);
        }
    });

    it("GCS-IT-09 removes orphan GCS object via cleanup worker when DB finalization fails after PutObject", async () =>
    {
        const fx = await seedDraftFixture();
        const baseNow = new Date();
        const baseUnit = new AttachmentUnitOfWork(db);
        const failingUnit: IAttachmentUnitOfWork = {
            Run(work)
            {
                return baseUnit.Run(async (repository) =>
                {
                    const wrappedRepo = new Proxy(repository, {
                        get(target, prop, receiver)
                        {
                            if (prop === "FinalizeUpload")
                            {
                                return async () =>
                                {
                                    throw new Error("Simulated DB finalization failure");
                                };
                            }
                            return Reflect.get(target, prop, receiver);
                        },
                    });
                    return work(wrappedRepo);
                });
            },
        };

        const service = new AttachmentService(failingUnit, trackStorage(liveStorage), () => baseNow);
        const payload = pdfBytes("it-09-finalize-fail");

        await expect(
            service.UploadAttachment({
                actor: fx.owner.actor,
                requestId: fx.requestId,
                fileName: "orphan-after-finalize-error.pdf",
                declaredMediaType: "application/pdf",
                bytes: payload,
                workingRevisionId: fx.workingRevisionId,
            }),
        ).rejects.toThrow(/Simulated DB finalization failure/);

        const dbAttachments = await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId));
        expect(dbAttachments).toHaveLength(0);

        const [reservation] = await db
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.requestId, fx.requestId));
        expect(reservation).toBeDefined();
        expect(reservation!.status).toBe("UPLOADING");
        createdStorageKeys.add(reservation!.storageKey);

        try
        {
            expect((await liveStorage.HeadObject(reservation!.storageKey)).exists).toBe(true);

            const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
            const afterExpiry = new Date(reservation!.expiresAt.getTime() + 1_000);
            const summary = await worker.RunOnce({ now: afterExpiry });
            expect(summary.reconciledUploading).toBeGreaterThanOrEqual(1);
            expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
            expect(await liveStorage.HeadObject(reservation!.storageKey)).toEqual({ exists: false });
        }
        finally
        {
            await liveStorage.DeleteObject(reservation!.storageKey).catch(() => undefined);
        }
    });

    it("GCS-IT-10 removes orphan GCS object and transitions interrupted post-write upload reservation to ABANDONED", async () =>
    {
        const fx = await seedDraftFixture();
        const baseNow = new Date();
        let capturedKey = "";
        const interruptedAfterWriteStorage: IPrivateObjectStorage = {
            async PutObject(input)
            {
                capturedKey = input.storageKey;
                createdStorageKeys.add(input.storageKey);
                await liveStorage.PutObject(input);
                throw new PrivateObjectStorageError("STORAGE_UNAVAILABLE", "Simulated connection drop after GCS write");
            },
            ReadObjectStream: (key) => liveStorage.ReadObjectStream(key),
            DeleteObject: (key) => liveStorage.DeleteObject(key),
            HeadObject: (key) => liveStorage.HeadObject(key),
        };

        const service = new AttachmentService(new AttachmentUnitOfWork(db), interruptedAfterWriteStorage, () => baseNow);
        await expect(
            service.UploadAttachment({
                actor: fx.owner.actor,
                requestId: fx.requestId,
                fileName: "interrupted-after-write.pdf",
                declaredMediaType: "application/pdf",
                bytes: pdfBytes("it-10-interrupted-after-write"),
                workingRevisionId: fx.workingRevisionId,
            }),
        ).rejects.toThrowError(expect.objectContaining<Partial<PrivateObjectStorageError>>({ code: "STORAGE_UNAVAILABLE" }));

        try
        {
            const [reservation] = await db
                .select()
                .from(attachmentUploadReservations)
                .where(eq(attachmentUploadReservations.requestId, fx.requestId));
            expect(reservation).toBeDefined();
            expect(reservation!.status).toBe("ABANDONED");
            expect(await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId))).toHaveLength(0);
            expect((await liveStorage.HeadObject(reservation!.storageKey)).exists).toBe(true);

            const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
            const summary = await worker.RunOnce({ now: new Date(baseNow.getTime() + 10_000) });
            expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
            expect(await liveStorage.HeadObject(reservation!.storageKey)).toEqual({ exists: false });
            expect(await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId))).toHaveLength(0);
        }
        finally
        {
            if (capturedKey)
            {
                await liveStorage.DeleteObject(capturedKey).catch(() => undefined);
            }
        }
    });

    it("GCS-IT-10b transitions immediate pre-write PutObject failure reservation to ABANDONED with zero orphans", async () =>
    {
        const fx = await seedDraftFixture();
        const baseNow = new Date();
        const failingStorage: IPrivateObjectStorage = {
            async PutObject()
            {
                throw new PrivateObjectStorageError("STORAGE_UNAVAILABLE", "Simulated immediate storage failure");
            },
            ReadObjectStream: (key) => liveStorage.ReadObjectStream(key),
            DeleteObject: (key) => liveStorage.DeleteObject(key),
            HeadObject: (key) => liveStorage.HeadObject(key),
        };

        const service = new AttachmentService(new AttachmentUnitOfWork(db), failingStorage, () => baseNow);
        await expect(
            service.UploadAttachment({
                actor: fx.owner.actor,
                requestId: fx.requestId,
                fileName: "interrupted-immediate.pdf",
                declaredMediaType: "application/pdf",
                bytes: pdfBytes("it-10b-immediate"),
                workingRevisionId: fx.workingRevisionId,
            }),
        ).rejects.toThrowError(expect.objectContaining<Partial<PrivateObjectStorageError>>({ code: "STORAGE_UNAVAILABLE" }));

        const [reservation] = await db
            .select()
            .from(attachmentUploadReservations)
            .where(eq(attachmentUploadReservations.requestId, fx.requestId));
        expect(reservation).toBeDefined();
        expect(reservation!.status).toBe("ABANDONED");
        createdStorageKeys.add(reservation!.storageKey);

        const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
        await worker.RunOnce({ now: new Date(baseNow.getTime() + 10_000) });
        expect(await liveStorage.HeadObject(reservation!.storageKey)).toEqual({ exists: false });
        expect(await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId))).toHaveLength(0);
    });

    it("GCS-IT-11 automatically reconciles tombstone and deletes late GCS object after scheduled recheck without manual job updates", async () =>
    {
        const fx = await seedDraftFixture();
        const baseNow = new Date();
        const putStarted = deferred<void>();
        const allowPutFinish = deferred<void>();
        let capturedKey = "";

        const pausedStorage: IPrivateObjectStorage = {
            async PutObject(input)
            {
                capturedKey = input.storageKey;
                createdStorageKeys.add(input.storageKey);
                putStarted.resolve();
                await allowPutFinish.promise;
                await liveStorage.PutObject(input);
            },
            ReadObjectStream: (key) => liveStorage.ReadObjectStream(key),
            DeleteObject: (key) => liveStorage.DeleteObject(key),
            HeadObject: (key) => liveStorage.HeadObject(key),
        };

        const service = new AttachmentService(new AttachmentUnitOfWork(db), pausedStorage, () => baseNow);
        const uploadPromise = service.UploadAttachment({
            actor: fx.owner.actor,
            requestId: fx.requestId,
            fileName: "late-completion.pdf",
            declaredMediaType: "application/pdf",
            bytes: pdfBytes("it-11-late"),
            workingRevisionId: fx.workingRevisionId,
        });

        await putStarted.promise;

        try
        {
            const [reservation] = await db
                .select()
                .from(attachmentUploadReservations)
                .where(eq(attachmentUploadReservations.requestId, fx.requestId));
            expect(reservation).toBeDefined();

            const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
            const afterExpiry = new Date(reservation!.expiresAt.getTime() + 1_000);
            const firstCleanup = await worker.RunOnce({ now: afterExpiry });
            expect(firstCleanup.reconciledUploading).toBeGreaterThanOrEqual(1);
            expect(firstCleanup.succeededJobs).toBeGreaterThanOrEqual(1);

            const [initialJob] = await db
                .select()
                .from(attachmentCleanupJobs)
                .where(eq(attachmentCleanupJobs.storageKey, capturedKey));
            expect(initialJob).toBeDefined();
            expect(initialJob!.status).toBe("SUCCEEDED");
            expect(await liveStorage.HeadObject(capturedKey)).toEqual({ exists: false });

            // Late object write completes to GCS after earlier cleanup succeeded.
            allowPutFinish.resolve();
            await expect(uploadPromise).rejects.toBeDefined();
            expect(await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId))).toHaveLength(0);
            expect((await liveStorage.HeadObject(capturedKey)).exists).toBe(true);

            // Before nextAttemptAt, scheduled tombstone recheck must not run prematurely for this job.
            const beforeScheduledRecheck = new Date(initialJob!.nextAttemptAt.getTime() - 1_000);
            await worker.RunOnce({ now: beforeScheduledRecheck });
            const [prematureJob] = await db
                .select()
                .from(attachmentCleanupJobs)
                .where(eq(attachmentCleanupJobs.id, initialJob!.id));
            expect(prematureJob).toBeDefined();
            expect(prematureJob!.status).toBe("SUCCEEDED");
            expect(prematureJob!.nextAttemptAt.getTime()).toBe(initialJob!.nextAttemptAt.getTime());
            expect(prematureJob!.completedAt!.getTime()).toBe(initialJob!.completedAt!.getTime());
            expect((await liveStorage.HeadObject(capturedKey)).exists).toBe(true);

            // After nextAttemptAt, worker automatically reconciles the tombstone and deletes the late orphan.
            const afterScheduledRecheck = new Date(initialJob!.nextAttemptAt.getTime() + 1_000);
            const secondCleanup = await worker.RunOnce({ now: afterScheduledRecheck });
            expect(secondCleanup.reconciledTombstones).toBeGreaterThanOrEqual(1);
            expect(secondCleanup.succeededJobs).toBeGreaterThanOrEqual(1);
            expect(await liveStorage.HeadObject(capturedKey)).toEqual({ exists: false });
            expect(await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId))).toHaveLength(0);

            const [reconciledJob] = await db
                .select()
                .from(attachmentCleanupJobs)
                .where(eq(attachmentCleanupJobs.id, initialJob!.id));
            expect(reconciledJob).toBeDefined();
            expect(reconciledJob!.status).toBe("SUCCEEDED");
            expect(reconciledJob!.completedAt!.getTime()).toBeGreaterThan(initialJob!.completedAt!.getTime());

            // Running worker again is safe and idempotent for this job.
            const thirdCleanup = await worker.RunOnce({ now: new Date(afterScheduledRecheck.getTime() + 5_000) });
            expect(thirdCleanup.failedJobs).toBe(0);
            expect(await liveStorage.HeadObject(capturedKey)).toEqual({ exists: false });
            const [steadyJob] = await db
                .select()
                .from(attachmentCleanupJobs)
                .where(eq(attachmentCleanupJobs.id, initialJob!.id));
            expect(steadyJob!.status).toBe("SUCCEEDED");
            expect(steadyJob!.completedAt!.getTime()).toBe(reconciledJob!.completedAt!.getTime());
            expect(steadyJob!.nextAttemptAt.getTime()).toBe(reconciledJob!.nextAttemptAt.getTime());
        }
        finally
        {
            allowPutFinish.resolve();
            if (capturedKey)
            {
                await liveStorage.DeleteObject(capturedKey).catch(() => undefined);
            }
        }
    });

    it("GCS-IT-12 preserves finalized submitted evidence and its live GCS object when cleanup worker runs", async () =>
    {
        const fx = await seedDraftFixture();
        const service = new AttachmentService(new AttachmentUnitOfWork(db), trackStorage(liveStorage));
        const payload = pdfBytes("it-12-submitted");

        const uploaded = await service.UploadAttachment({
            actor: fx.owner.actor,
            requestId: fx.requestId,
            fileName: "submitted-evidence.pdf",
            declaredMediaType: "application/pdf",
            bytes: payload,
            workingRevisionId: fx.workingRevisionId,
        });

        await requestService.Mutate(
            fx.owner.actor,
            "submit",
            fx.requestId,
            { expectedVersion: fx.draft.version },
            randomUUID(),
        );

        const [row] = await db.select().from(attachments).where(eq(attachments.id, uploaded.id));
        expect(row).toBeDefined();

        try
        {
            const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
            const summary = await worker.RunOnce({ now: new Date(Date.now() + 60 * 60 * 1000) });
            expect(summary.failedJobs).toBe(0);

            expect(await liveStorage.HeadObject(row!.storageKey)).toEqual({
                exists: true,
                sizeBytes: payload.byteLength,
                contentType: "application/pdf",
            });
            const [preservedRow] = await db.select().from(attachments).where(eq(attachments.id, uploaded.id));
            expect(preservedRow).toBeDefined();

            const streamResult = await liveStorage.ReadObjectStream(row!.storageKey);
            expect(sha256Hex(await readAllBytes(streamResult.stream))).toBe(sha256Hex(payload));
        }
        finally
        {
            await liveStorage.DeleteObject(row!.storageKey).catch(() => undefined);
        }
    });

    it("GCS-IT-13 compensates losing upload to live GCS when concurrent submission wins the race", async () =>
    {
        const fx = await seedDraftFixture();
        const putCompleted = deferred<void>();
        const allowFinalize = deferred<void>();
        let capturedKey = "";

        const racingStorage: IPrivateObjectStorage = {
            async PutObject(input)
            {
                capturedKey = input.storageKey;
                createdStorageKeys.add(input.storageKey);
                await liveStorage.PutObject(input);
                putCompleted.resolve();
                await allowFinalize.promise;
            },
            ReadObjectStream: (key) => liveStorage.ReadObjectStream(key),
            DeleteObject: (key) => liveStorage.DeleteObject(key),
            HeadObject: (key) => liveStorage.HeadObject(key),
        };

        const service = new AttachmentService(new AttachmentUnitOfWork(db), racingStorage);
        const uploadPromise = service.UploadAttachment({
            actor: fx.owner.actor,
            requestId: fx.requestId,
            fileName: "race-loser.pdf",
            declaredMediaType: "application/pdf",
            bytes: pdfBytes("it-13-race"),
            workingRevisionId: fx.workingRevisionId,
        });

        await putCompleted.promise;

        try
        {
            const submitted = await requestService.Mutate(
                fx.owner.actor,
                "submit",
                fx.requestId,
                { expectedVersion: fx.draft.version },
                randomUUID(),
            );
            expect(submitted.status).toBe("PENDING");

            allowFinalize.resolve();
            await expect(uploadPromise).rejects.toBeDefined();

            const committedAttachments = await db.select().from(attachments).where(eq(attachments.requestId, fx.requestId));
            expect(committedAttachments).toHaveLength(0);

            const worker = new AttachmentCleanupWorker(new AttachmentCleanupRepository(db), liveStorage);
            const summary = await worker.RunOnce({ now: new Date(Date.now() + 10_000) });
            expect(summary.succeededJobs).toBeGreaterThanOrEqual(1);
            expect(await liveStorage.HeadObject(capturedKey)).toEqual({ exists: false });

            const [reservation] = await db
                .select()
                .from(attachmentUploadReservations)
                .where(inArray(attachmentUploadReservations.storageKey, [capturedKey]));
            expect(reservation?.status).toBe("ABANDONED");
        }
        finally
        {
            allowFinalize.resolve();
            if (capturedKey)
            {
                await liveStorage.DeleteObject(capturedKey).catch(() => undefined);
            }
        }
    });
});
