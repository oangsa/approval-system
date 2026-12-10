import { AccountService } from "../../src/Applications/Accounts/AccountService";
import { AccountRepository } from "../../src/Infrastructures/Database/Repositories/AccountRepository";
import { LoginThrottle } from "../../src/Infrastructures/Security/LoginThrottle";
import { PasswordHasher } from "../../src/Infrastructures/Security/PasswordHasher";
import { RecoverySecrets } from "../../src/Infrastructures/Security/RecoverySecrets";
import { ConfigurationService } from "../../src/Applications/Policies/ConfigurationService";
import { ConfigurationRepository } from "../../src/Infrastructures/Database/Repositories/ConfigurationRepository";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDatabase } from "../helpers/testDatabase";
import { fixtureUsers } from "../helpers/identityFixtures";
import { IdentityRepository } from "../../src/Infrastructures/Database/Repositories/IdentityRepository";
import { RequestRepository } from "../../src/Infrastructures/Database/Repositories/RequestRepository";
import { DecisionRepository } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { seededTypeId, seededVersionId } from "../../src/Infrastructures/Database/seedRequests";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import { RequestTypeService } from "../../src/Applications/RequestTypes/RequestTypeService";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { RequestTypeRepository } from "../../src/Infrastructures/Database/Repositories/RequestTypeRepository";
import { approvalTaskSearchSchema, attachmentQuerySchema, bulkDecisionRequestSchema, commentQuerySchema, configurationSearchSchema, delegationSearchSchema, notificationSearchSchema } from "@workflow/contracts";
import { AssignmentService } from "../../src/Applications/Assignments/AssignmentService";
import { AttachmentService } from "../../src/Applications/Requests/AttachmentService";
import { CommentService } from "../../src/Applications/Requests/CommentService";
import { NotificationService } from "../../src/Applications/Notifications/NotificationService";
import { ReportingService } from "../../src/Applications/Reporting/ReportingService";
import { ApprovalTaskRepository } from "../../src/Infrastructures/Database/Repositories/ApprovalTaskRepository";
import { AssignmentRepository } from "../../src/Infrastructures/Database/Repositories/AssignmentRepository";
import { AttachmentRepository } from "../../src/Infrastructures/Database/Repositories/AttachmentRepository";
import { CommentRepository } from "../../src/Infrastructures/Database/Repositories/CommentRepository";
import { NotificationRepository } from "../../src/Infrastructures/Database/Repositories/NotificationRepository";
import { ReportingRepository } from "../../src/Infrastructures/Database/Repositories/ReportingRepository";
import { InMemoryPrivateObjectStorage } from "../../src/Infrastructures/Storage/InMemoryPrivateObjectStorage";
import { errorResponse } from "../../src/Presentations/errors";

const database = createTestDatabase();
afterAll(() => database.Close());

const restoredUpdateColumns = {
    assignment_events: [],
    assignment_idempotency_records: [],
    attachment_cleanup_jobs: ["attempt_count", "claim_token", "completed_at", "last_error", "lease_expires_at", "next_attempt_at", "status", "updated_at"],
    attachment_upload_reservations: ["abandoned_at", "finalized_at", "status", "updated_at"],
    attachments: [],
    bulk_decision_batches: ["results"],
    reviewer_delegations: ["revoked_at", "version"],
} as const;
type RestoredTable = keyof typeof restoredUpdateColumns;
const restoredTables = Object.keys(restoredUpdateColumns) as RestoredTable[];

test("scoped runtime grants support workflow and identity operations without schema ownership", async () =>
{
    await expect(database.connection.transaction(async (tx) =>
    {
        // Role and test records roll back together in guarded workflow_test only.
        await tx.execute(sql`CREATE ROLE approval_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`);
        const grants = readFileSync(new URL("../../../../deploy/runtime-grants.sql", import.meta.url), "utf8")
            .replace(/^BEGIN;|^COMMIT;/gm, "")
            .replace("GRANT CONNECT ON DATABASE postgres", "GRANT CONNECT ON DATABASE workflow_test");
        // This reviewed file contains only GRANT statements and line comments.
        for (const statement of grants.split(";").filter((value) => value.trim())) await tx.execute(sql.raw(statement));
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        const permissions = await tx.execute<{ schemaCreate: boolean; passwordUpdate: boolean; auditUpdate: boolean; assignmentKeyUpdate: boolean; routingUpdate: boolean; migrationAccess: boolean; emailUpdate: boolean; proofHashUpdate: boolean; proofConsume: boolean }>(sql`
            SELECT has_column_privilege(current_user, 'public.users', 'email', 'UPDATE') AS "emailUpdate",
                has_column_privilege(current_user, 'public.account_recovery_proofs', 'secret_hash', 'UPDATE') AS "proofHashUpdate",
                has_column_privilege(current_user, 'public.account_recovery_proofs', 'consumed_at', 'UPDATE') AS "proofConsume",
                has_schema_privilege(current_user, 'public', 'CREATE') AS "schemaCreate",
                has_column_privilege(current_user, 'public.users', 'password_hash', 'UPDATE') AS "passwordUpdate",
                has_table_privilege(current_user, 'public.audit_events', 'UPDATE') AS "auditUpdate",
                has_column_privilege(current_user, 'public.reviewer_assignment_rules', 'assignment_key', 'UPDATE') AS "assignmentKeyUpdate",
                has_column_privilege(current_user, 'public.reviewer_assignment_rules', 'reviewer_id', 'UPDATE') AS "routingUpdate",
                has_schema_privilege(current_user, 'drizzle', 'USAGE') AS "migrationAccess"
        `);
        expect(permissions[0]).toEqual({ schemaCreate: false, passwordUpdate: true, auditUpdate: false, assignmentKeyUpdate: false, routingUpdate: true, migrationAccess: false, emailUpdate: false, proofHashUpdate: false, proofConsume: true });
        const collaborationPermissions = await tx.execute<{
            commentInsert: boolean;
            commentUpdate: boolean;
            commentDelete: boolean;
            attachmentDelete: boolean;
            attachmentUpdate: boolean;
            reservationStatusUpdate: boolean;
            reservationKeyUpdate: boolean;
            reservationDelete: boolean;
            cleanupStatusUpdate: boolean;
            cleanupKeyUpdate: boolean;
            cleanupDelete: boolean;
            notificationSelect: boolean;
            notificationInsert: boolean;
            notificationReadAtUpdate: boolean;
            notificationTitleUpdate: boolean;
            notificationRecipientUpdate: boolean;
            notificationKeyUpdate: boolean;
            notificationDelete: boolean;
            scheduledJobSelect: boolean;
            scheduledJobInsert: boolean;
            scheduledJobUpdate: boolean;
            scheduledJobDelete: boolean;
            slotDueAtUpdate: boolean;
            outboxProcessedAtUpdate: boolean;
        }>(sql`
            SELECT has_table_privilege(current_user, 'public.request_comments', 'INSERT') AS "commentInsert",
                has_table_privilege(current_user, 'public.request_comments', 'UPDATE') AS "commentUpdate",
                has_table_privilege(current_user, 'public.request_comments', 'DELETE') AS "commentDelete",
                has_table_privilege(current_user, 'public.attachments', 'DELETE') AS "attachmentDelete",
                has_table_privilege(current_user, 'public.attachments', 'UPDATE') AS "attachmentUpdate",
                has_column_privilege(current_user, 'public.attachment_upload_reservations', 'status', 'UPDATE') AS "reservationStatusUpdate",
                has_column_privilege(current_user, 'public.attachment_upload_reservations', 'storage_key', 'UPDATE') AS "reservationKeyUpdate",
                has_table_privilege(current_user, 'public.attachment_upload_reservations', 'DELETE') AS "reservationDelete",
                has_column_privilege(current_user, 'public.attachment_cleanup_jobs', 'status', 'UPDATE') AS "cleanupStatusUpdate",
                has_column_privilege(current_user, 'public.attachment_cleanup_jobs', 'storage_key', 'UPDATE') AS "cleanupKeyUpdate",
                has_table_privilege(current_user, 'public.attachment_cleanup_jobs', 'DELETE') AS "cleanupDelete",
                has_table_privilege(current_user, 'public.notifications', 'SELECT') AS "notificationSelect",
                has_table_privilege(current_user, 'public.notifications', 'INSERT') AS "notificationInsert",
                has_column_privilege(current_user, 'public.notifications', 'read_at', 'UPDATE') AS "notificationReadAtUpdate",
                has_column_privilege(current_user, 'public.notifications', 'title', 'UPDATE') AS "notificationTitleUpdate",
                has_column_privilege(current_user, 'public.notifications', 'recipient_id', 'UPDATE') AS "notificationRecipientUpdate",
                has_column_privilege(current_user, 'public.notifications', 'logical_event_key', 'UPDATE') AS "notificationKeyUpdate",
                has_table_privilege(current_user, 'public.notifications', 'DELETE') AS "notificationDelete",
                has_table_privilege(current_user, 'public.scheduled_job_events', 'SELECT') AS "scheduledJobSelect",
                has_table_privilege(current_user, 'public.scheduled_job_events', 'INSERT') AS "scheduledJobInsert",
                has_table_privilege(current_user, 'public.scheduled_job_events', 'UPDATE') AS "scheduledJobUpdate",
                has_table_privilege(current_user, 'public.scheduled_job_events', 'DELETE') AS "scheduledJobDelete",
                has_column_privilege(current_user, 'public.approval_slots', 'due_at', 'UPDATE') AS "slotDueAtUpdate",
                has_column_privilege(current_user, 'public.outbox_events', 'processed_at', 'UPDATE') AS "outboxProcessedAtUpdate"
        `);
        expect(collaborationPermissions[0]).toEqual({
            commentInsert: true,
            commentUpdate: false,
            commentDelete: false,
            attachmentDelete: true,
            attachmentUpdate: false,
            reservationStatusUpdate: true,
            reservationKeyUpdate: false,
            reservationDelete: false,
            cleanupStatusUpdate: true,
            cleanupKeyUpdate: false,
            cleanupDelete: false,
            notificationSelect: true,
            notificationInsert: true,
            notificationReadAtUpdate: true,
            notificationTitleUpdate: false,
            notificationRecipientUpdate: false,
            notificationKeyUpdate: false,
            notificationDelete: false,
            scheduledJobSelect: true,
            scheduledJobInsert: true,
            scheduledJobUpdate: false,
            scheduledJobDelete: false,
            slotDueAtUpdate: true,
            outboxProcessedAtUpdate: true,
        });
        const identities = new IdentityRepository(tx);
        const actors = [];
        for (const fixture of [fixtureUsers[0]!, fixtureUsers[2]!, fixtureUsers[3]!, fixtureUsers[4]!, fixtureUsers[1]!])
        {
            const familyId = randomUUID();
            await identities.InsertFamily({ id: familyId, userId: fixture.id, authVersion: 0, createdAt: new Date(), expiresAt: new Date(Date.now() + 3600000), revokedAt: null });
            actors.push((await identities.ReadCurrentIdentity(fixture.id, familyId))!);
        }
        const requester = actors[0]!;
        const reviewer = actors[1]!;
        const alternate = actors[2]!;
        const adminActor = actors[3]!;
        const foreignRequester = actors[4]!;
        const requests = new RequestService({ Run: async (operation) => operation(new RequestRepository(tx)) });
        const draft = await requests.Mutate(requester, "create", null, { typeId: seededTypeId, formDefinitionVersionId: seededVersionId, title: "Runtime privilege fixture", justification: "Verify restricted database access", priority: "MEDIUM", fields: { category: "OPERATIONS" } }, randomUUID());
        const reporting = new ReportingService({ Run: (operation) => tx.transaction((nested) => operation(new ReportingRepository(nested))) });
        const searchTasks = (actorId: string) => tx.transaction((nested) =>
            new ApprovalTaskRepository(nested).Search(actorId, approvalTaskSearchSchema.parse({})));
        const searchDelegations = (actorId: string) => tx.transaction((nested) =>
            new AssignmentRepository(nested).Search(actorId, delegationSearchSchema.parse({})));
        const storage = new InMemoryPrivateObjectStorage();
        const files = new AttachmentService({ Run: (operation) => tx.transaction((nested) => operation(new AttachmentRepository(nested))) }, storage);
        const attachmentQuery = attachmentQuerySchema.parse({});
        const upload = {
            actor: requester, requestId: draft.id, fileName: "runtime.pdf", declaredMediaType: "application/pdf",
            bytes: new TextEncoder().encode("%PDF-1.7\n%runtime role test\n"),
        };
        const reviewerId = reviewer.account.id;
        expect(await reporting.Dashboard(reviewer)).toMatchObject({ roleContext: ["REVIEWER"] });
        expect(await files.ListAttachments(requester, draft.id, attachmentQuery)).toMatchObject({ items: [] });

        await tx.execute(sql`RESET ROLE`);
        for (const table of restoredTables)
        {
            await tx.execute(sql`REVOKE ALL PRIVILEGES ON public.${sql.identifier(table)} FROM approval_runtime`);
        }
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        const readFeaturePrivileges = () => tx.execute(sql`
            SELECT relation.relname AS "table",
                has_table_privilege(current_user, relation.oid, 'SELECT') AS "canSelect",
                has_table_privilege(current_user, relation.oid, 'INSERT') AS "canInsert",
                has_table_privilege(current_user, relation.oid, 'DELETE') AS "canDelete",
                has_table_privilege(current_user, relation.oid, 'UPDATE, TRUNCATE, REFERENCES, TRIGGER') AS "canWriteBeyondGrants",
                ARRAY(SELECT column_info.attname::text FROM pg_attribute AS column_info
                    WHERE column_info.attrelid = relation.oid AND column_info.attnum > 0 AND NOT column_info.attisdropped
                      AND has_column_privilege(current_user, relation.oid, column_info.attnum, 'UPDATE')
                    ORDER BY column_info.attname) AS "writableColumns"
            FROM pg_class AS relation
            WHERE relation.relnamespace = 'public'::regnamespace
              AND relation.relname IN (${sql.join(restoredTables.map((table) => sql`${table}`), sql`, `)})
        `);
        const expectedFeaturePrivileges = (restored: boolean) => restoredTables.map((table) => ({
            table, canSelect: restored, canInsert: restored,
            canDelete: restored && table === "attachments",
            canWriteBeyondGrants: false,
            writableColumns: restored ? restoredUpdateColumns[table] : [],
        }));
        const expectFeaturePrivileges = async (restored: boolean) =>
        {
            const privileges = await readFeaturePrivileges();
            expect(privileges).toHaveLength(restoredTables.length);
            expect(privileges).toEqual(expect.arrayContaining(expectedFeaturePrivileges(restored)));
        };
        await expectFeaturePrivileges(false);
        const delegationDenied = { cause: { code: "42501", message: "permission denied for table reviewer_delegations" } };
        const attachmentDenied = { cause: { code: "42501", message: "permission denied for table attachments" } };
        await expect(reporting.Dashboard(reviewer)).rejects.toMatchObject(delegationDenied);
        await expect(searchTasks(reviewerId)).rejects.toMatchObject(delegationDenied);
        await expect(searchDelegations(reviewerId)).rejects.toMatchObject(delegationDenied);
        await expect(files.ListAttachments(requester, draft.id, attachmentQuery)).rejects.toMatchObject(attachmentDenied);
        await expect(files.UploadAttachment(upload)).rejects.toMatchObject(attachmentDenied);
        expect(storage.Size()).toBe(0);

        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql`GRANT SELECT ON public.attachments TO approval_runtime`);
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        expect(await files.ListAttachments(requester, draft.id, attachmentQuery)).toMatchObject({ items: [] });
        await expect(files.UploadAttachment(upload)).rejects.toMatchObject({
            cause: { code: "42501", message: "permission denied for table attachment_upload_reservations" },
        });
        expect(storage.Size()).toBe(0);

        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql`REVOKE SELECT ON public.attachments FROM approval_runtime`);
        const featureGrants = readFileSync(new URL("../../src/Infrastructures/Database/migrations/0025_reviewer-attachment-runtime-grants.sql", import.meta.url), "utf8");
        await tx.execute(sql.raw(featureGrants));
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        await expectFeaturePrivileges(true);
        expect(await reporting.Dashboard(reviewer)).toMatchObject({ roleContext: ["REVIEWER"] });
        expect(await searchTasks(reviewerId)).toHaveProperty("items");
        expect(await searchDelegations(reviewerId)).toMatchObject({ items: [] });
        expect(await files.ListAttachments(requester, draft.id, attachmentQuery)).toMatchObject({ items: [] });
        const uploaded = await files.UploadAttachment(upload);
        expect(storage.Size()).toBe(1);
        expect((await files.ListAttachments(requester, draft.id, attachmentQuery)).items).toEqual([uploaded]);
        await files.DeleteWorkingAttachment({ actor: requester, requestId: draft.id, attachmentId: uploaded.id });
        expect(await files.ListAttachments(requester, draft.id, attachmentQuery)).toMatchObject({ items: [] });

        const comments = new CommentService({ Run: (operation) => tx.transaction((nested) => operation(new CommentRepository(nested))) });
        const commentQuery = commentQuerySchema.parse({});
        expect(await comments.ListComments(requester, draft.id, commentQuery)).toMatchObject({ items: [] });
        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql`REVOKE SELECT, INSERT ON public.request_comments FROM approval_runtime`);
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        const commentDenied = { cause: { code: "42501", message: "permission denied for table request_comments" } };
        await expect(comments.ListComments(requester, draft.id, commentQuery)).rejects.toMatchObject(commentDenied);
        await expect(comments.AddComment(requester, draft.id, "Runtime comment")).rejects.toMatchObject(commentDenied);

        await tx.execute(sql`RESET ROLE`);
        const commentGrants = readFileSync(new URL("../../src/Infrastructures/Database/migrations/0026_comment-runtime-grants.sql", import.meta.url), "utf8");
        await tx.execute(sql.raw(commentGrants));
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        expect(await comments.ListComments(requester, draft.id, commentQuery)).toMatchObject({ items: [] });
        const ownerComment = await comments.AddComment(requester, draft.id, "Runtime comment");
        const commentId = ownerComment.id;
        expect((await comments.ListComments(requester, draft.id, commentQuery)).items).toEqual([ownerComment]);
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.request_comments SET body = 'Edited' WHERE id = ${commentId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`DELETE FROM public.request_comments WHERE id = ${commentId}`))).rejects.toThrow();

        const workingRevisionId = draft.workingRevision!.id;
        const reservationId = randomUUID();
        const attachmentId = randomUUID();
        const storageKey = `requests/${draft.id}/revisions/${workingRevisionId}/${attachmentId}/test.pdf`;
        const sha256 = "a".repeat(64);
        await tx.execute(sql`
            INSERT INTO public.attachment_upload_reservations (
                id, attachment_id, request_id, revision_id, uploaded_by, storage_key, file_name, media_type, size_bytes, sha256, status, expires_at
            ) VALUES (
                ${reservationId}, ${attachmentId}, ${draft.id}, ${workingRevisionId}, ${requester.account.id}, ${storageKey}, 'test.pdf', 'application/pdf', 128, ${sha256}, 'UPLOADING', now() + interval '5 minutes'
            )
        `);
        await tx.execute(sql`UPDATE public.attachment_upload_reservations SET status = 'FINALIZED', updated_at = now(), finalized_at = now() WHERE id = ${reservationId}`);
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.attachment_upload_reservations SET storage_key = 'tampered' WHERE id = ${reservationId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`DELETE FROM public.attachment_upload_reservations WHERE id = ${reservationId}`))).rejects.toThrow();

        await tx.execute(sql`
            INSERT INTO public.attachments (
                id, request_id, revision_id, uploaded_by, file_name, media_type, size_bytes, storage_key, sha256
            ) VALUES (
                ${attachmentId}, ${draft.id}, ${workingRevisionId}, ${requester.account.id}, 'test.pdf', 'application/pdf', 128, ${storageKey}, ${sha256}
            )
        `);
        const attachmentRows = await tx.execute<{ id: string }>(sql`SELECT id FROM public.attachments WHERE id = ${attachmentId}`);
        expect(attachmentRows).toHaveLength(1);
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.attachments SET file_name = 'renamed.pdf' WHERE id = ${attachmentId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`ALTER TABLE public.attachments DISABLE TRIGGER immutable_attachment`))).rejects.toThrow();
        await tx.execute(sql`DELETE FROM public.attachments WHERE id = ${attachmentId}`);

        const cleanupJobId = randomUUID();
        await tx.execute(sql`
            INSERT INTO public.attachment_cleanup_jobs (
                id, reservation_id, attachment_id, storage_key, reason, status
            ) VALUES (
                ${cleanupJobId}, ${reservationId}, ${attachmentId}, ${storageKey}, 'WORKING_DELETED', 'PENDING'
            )
        `);
        await tx.execute(sql`UPDATE public.attachment_cleanup_jobs SET status = 'SUCCEEDED', attempt_count = 1, completed_at = now(), updated_at = now() WHERE id = ${cleanupJobId}`);
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.attachment_cleanup_jobs SET storage_key = 'tampered' WHERE id = ${cleanupJobId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`DELETE FROM public.attachment_cleanup_jobs WHERE id = ${cleanupJobId}`))).rejects.toThrow();
        const submitted = await requests.Mutate(requester, "submit", draft.id, { expectedVersion: 0 }, randomUUID());
        expect(submitted.status).toBe("PENDING");
        const updatedStages = await tx.execute<{ activatedAt: Date }>(sql`
            UPDATE public.approval_stages SET activated_at = activated_at
            WHERE cycle_id = ${submitted.currentCycleId} RETURNING activated_at AS "activatedAt"
        `);
        expect(updatedStages).toHaveLength(1);
        expect(updatedStages[0]!.activatedAt).not.toBeNull();
        const decisions = new DecisionService({ Run: (operation) => tx.transaction((nested) => operation(new DecisionRepository(nested))) });
        const assignments = new AssignmentService({ Run: (operation) => tx.transaction((nested) => operation(new AssignmentRepository(nested))) });
        const task = submitted.currentApprovers[0]!;
        const slotId = task.slotId;
        expect((await comments.ListComments(reviewer, draft.id, commentQuery)).items).toEqual([ownerComment]);
        const reviewerComment = await comments.AddComment(reviewer, draft.id, "Reviewer comment");
        expect(reviewerComment.author.id).toBe(reviewerId);
        for (const unrelated of [alternate, adminActor, foreignRequester])
        {
            await expect(comments.ListComments(unrelated, draft.id, commentQuery)).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(comments.AddComment(unrelated, draft.id, "Unauthorized comment")).rejects.toMatchObject({ code: "NOT_FOUND" });
        }
        const grant = {
            delegateUserId: alternate.account.id,
            startsAt: new Date(Date.now() - 60_000).toISOString(),
            endsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
            scope: { taskIds: [slotId] },
        };
        const grantKey = randomUUID();
        const delegation = await assignments.Create(reviewer, grant, grantKey);
        expect(await assignments.Create(reviewer, grant, grantKey)).toEqual(delegation);
        expect((await searchTasks(alternate.account.id)).items).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: slotId, canCurrentUserDecide: true }),
        ]));
        expect((await comments.ListComments(alternate, draft.id, commentQuery)).items).toEqual([ownerComment, reviewerComment]);
        const delegatedComment = await comments.AddComment(alternate, draft.id, "Delegated reviewer comment");
        expect(delegatedComment.author.id).toBe(alternate.account.id);
        const revoked = await assignments.Revoke(reviewer, delegation.id, delegation.version);
        expect(revoked).toMatchObject({ status: "REVOKED", version: delegation.version + 1 });
        expect((await searchTasks(alternate.account.id)).items.some((item) => item.id === slotId)).toBe(false);
        await expect(comments.ListComments(alternate, draft.id, commentQuery)).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(comments.AddComment(alternate, draft.id, "Revoked delegate comment")).rejects.toMatchObject({ code: "NOT_FOUND" });

        const reassign = { reviewerId: alternate.account.id, reason: "Runtime reassignment", expectedVersion: 0 };
        const reassignKey = randomUUID();
        const reassigned = await assignments.Reassign(adminActor, slotId, reassign, reassignKey);
        expect(reassigned).toMatchObject({ id: slotId, assignedReviewer: { id: alternate.account.id }, version: 1 });
        const batch = bulkDecisionRequestSchema.parse({ items: [{ taskId: slotId, decision: "APPROVE", expectedVersion: reassigned.version }] });
        const batchKey = randomUUID();
        const describeFailure: Parameters<DecisionService["Bulk"]>[3] = (error) =>
        {
            const { statusCode, code, message } = errorResponse(error, "UNKNOWN", "");
            return { statusCode, code, message };
        };
        const decided = await decisions.Bulk(alternate, batch, batchKey, describeFailure);
        expect(decided).toMatchObject({ succeeded: 1, failed: 0, results: [{ taskId: slotId, ok: true, result: { requestStatus: "APPROVED" } }] });
        await expect(comments.ListComments(alternate, draft.id, commentQuery)).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(comments.AddComment(alternate, draft.id, "Former reviewer comment")).rejects.toMatchObject({ code: "NOT_FOUND" });

        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql.raw(featureGrants));
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        await expectFeaturePrivileges(true);
        expect(await assignments.Reassign(adminActor, slotId, reassign, reassignKey)).toEqual(reassigned);
        expect(await decisions.Bulk(alternate, batch, batchKey, describeFailure)).toEqual(decided);
        expect((await searchDelegations(reviewerId)).items).toEqual([revoked]);
        expect(await tx.execute(sql`SELECT new_reviewer_id AS "reviewer" FROM public.assignment_events WHERE slot_id = ${slotId}`))
            .toEqual([{ reviewer: alternate.account.id }]);
        expect(await tx.execute(sql`SELECT actor_id AS "actor" FROM public.approval_decisions WHERE slot_id = ${slotId}`))
            .toEqual([{ actor: alternate.account.id }]);

        const notificationId = randomUUID();
        await tx.execute(sql`
            INSERT INTO public.notifications (
                id, recipient_id, logical_event_key, kind, title, message, request_id, task_id
            ) VALUES (
                ${notificationId}, ${requester.account.id}, ${`runtime-probe:${notificationId}`}, 'TASK_ASSIGNED', 'Runtime notification', 'Verify narrow notification privileges.', ${submitted.id}, ${slotId}
            )
        `);
        const inbox = new NotificationService({ Run: (operation) => tx.transaction((nested) => operation(new NotificationRepository(nested))) });
        const unread = notificationSearchSchema.parse({ search: [{ name: "readAt", condition: "ISNULL" }] });
        const dashboardBefore = await reporting.Dashboard(requester);
        expect((await inbox.Search(requester, unread)).items.map(({ id }) => id)).toContain(notificationId);
        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql`REVOKE SELECT, INSERT, UPDATE (read_at) ON public.notifications FROM approval_runtime`);
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        await expect(inbox.Search(requester, unread)).rejects.toMatchObject({ cause: { code: "42501", message: "permission denied for table notifications" } });
        await expect(reporting.Dashboard(requester)).rejects.toMatchObject({ cause: { code: "42501", message: "permission denied for table notifications" } });
        await tx.execute(sql`RESET ROLE`);
        const notificationGrants = readFileSync(new URL("../../src/Infrastructures/Database/migrations/0024_notification-runtime-grants.sql", import.meta.url), "utf8");
        await tx.execute(sql.raw(notificationGrants));
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        expect(await reporting.Dashboard(requester)).toMatchObject({ unreadNotifications: dashboardBefore.unreadNotifications });
        expect((await inbox.Search(requester, unread)).items.map(({ id }) => id)).toContain(notificationId);

        const readAtRows = await tx.execute<{ readAt: string }>(sql`
            UPDATE public.notifications SET read_at = COALESCE(read_at, now()) WHERE id = ${notificationId} RETURNING read_at AS "readAt"
        `);
        expect(Number.isFinite(new Date(readAtRows[0]!.readAt).getTime())).toBe(true);
        const repeatedReadRows = await tx.execute<{ readAt: string }>(sql`
            UPDATE public.notifications SET read_at = COALESCE(read_at, now() + interval '5 minutes') WHERE id = ${notificationId} RETURNING read_at AS "readAt"
        `);
        expect(new Date(repeatedReadRows[0]!.readAt).toISOString()).toBe(new Date(readAtRows[0]!.readAt).toISOString());
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.notifications SET read_at = now() + interval '10 minutes' WHERE id = ${notificationId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.notifications SET title = 'Tampered' WHERE id = ${notificationId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`DELETE FROM public.notifications WHERE id = ${notificationId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`ALTER TABLE public.notifications DISABLE TRIGGER immutable_notification`))).rejects.toThrow();

        const scheduledJobId = randomUUID();
        await tx.execute(sql`
            INSERT INTO public.scheduled_job_events (
                id, logical_event_key, event_type, task_id, recipient_id, due_at
            ) VALUES (
                ${scheduledJobId}, ${`runtime-sla:${scheduledJobId}`}, 'TASK_OVERDUE_REMINDER', ${slotId}, ${reviewer.account.id}, now()
            )
        `);
        await expect(tx.transaction(async (nested) => nested.execute(sql`UPDATE public.scheduled_job_events SET processed_at = now() WHERE id = ${scheduledJobId}`))).rejects.toThrow();
        await expect(tx.transaction(async (nested) => nested.execute(sql`DELETE FROM public.scheduled_job_events WHERE id = ${scheduledJobId}`))).rejects.toThrow();

        const outboxId = randomUUID();
        await tx.execute(sql`
            INSERT INTO public.outbox_events (id, event_key, event_type, payload)
            VALUES (${outboxId}, ${`runtime-outbox:${outboxId}`}, 'RUNTIME_PROBE', '{"ok":true}'::jsonb)
        `);
        const processedOutbox = await tx.execute<{ processedAt: string }>(sql`
            UPDATE public.outbox_events SET processed_at = now() WHERE id = ${outboxId} RETURNING processed_at AS "processedAt"
        `);
        expect(Number.isFinite(new Date(processedOutbox[0]!.processedAt).getTime())).toBe(true);

        const adminId = randomUUID();
        const requestTypes = new RequestTypeService({ Run: async (operation) => operation(new RequestTypeRepository(tx)) });
        const createdType = await requestTypes.Create(adminActor, { code: `RT_${adminId.slice(0, 8)}`, name: { en: "Runtime Type" }, monetary: false, supportsLineItems: false, fields: [] }, randomUUID());
        const publishedType = await requestTypes.Publish(adminActor, createdType.id, { expectedVersion: createdType.version }, randomUUID());
        expect(publishedType.versionNumber).toBe(1);
        await requestTypes.SetEnabled(adminActor, createdType.id, false, { expectedVersion: createdType.version + 1 }, randomUUID());
        const configuration = new ConfigurationService({ Run: async (operation) => operation(new ConfigurationRepository(tx)) });
        const mapping = await configuration.Assignment(adminActor, null, { key: `runtime-${randomUUID()}`, departmentId: null, reviewerUserIds: [reviewer.account.id], isActive: true });
        expect((await configuration.Assignment(adminActor, mapping.id, { expectedVersion: 0, isActive: false })).version).toBe(1);
        const draftPolicy = await configuration.CreatePolicy(adminActor, { code: `runtime-${randomUUID()}`, typeId: createdType.id, departmentId: null, priority: 10, minAmount: null, maxAmount: null, stages: [{ stageNumber: 1, reviewerAssignmentKeys: [mapping.key], slaBusinessMinutes: 480 }] });
        const publishedPolicy = await configuration.PolicyAction(adminActor, draftPolicy.id, "publish", { expectedVersion: 0 }, randomUUID());
        expect(publishedPolicy.versionNumber).toBe(1);
        const budget = await configuration.Budget(adminActor, null, { typeId: createdType.id, departmentId: null, maxAmount: "100.10", isActive: true });
        expect((await configuration.Budget(adminActor, budget.id, { expectedVersion: 0, maxAmount: "100.20" })).version).toBe(1);

        // Simulate an upgrade from older runtime grants with migrations 0024–0026 already repaired.
        const approveOrReject = [];
        for (const decision of ["APPROVE", "REJECT"] as const)
        {
            const pendingDraft = await requests.Mutate(requester, "create", null, {
                typeId: seededTypeId, formDefinitionVersionId: seededVersionId, title: `Runtime ${decision}`,
                justification: "Verify decision privileges", priority: "MEDIUM", fields: { category: "OPERATIONS" },
            }, randomUUID());
            const pending = await requests.Mutate(requester, "submit", pendingDraft.id, { expectedVersion: 0 }, randomUUID());
            const currentTask = pending.currentApprovers[0]!;
            const body = decision === "APPROVE"
                ? { decision, expectedVersion: 0 }
                : { decision, expectedVersion: 0, reason: "Synthetic rejection reason" };
            approveOrReject.push({ requestId: pending.id, slotId: currentTask.slotId, body, key: randomUUID() });
        }

        const clock = { Now: () => new Date() };
        const accounts = new AccountService({ Run: (operation) => tx.transaction((nested) => operation(new AccountRepository(nested))) },
            new PasswordHasher(), new RecoverySecrets(), new LoginThrottle(clock), clock);
        const policySearch = configurationSearchSchema("approval-policies").parse({
            search: [{ name: "code", condition: "EQUAL", value: draftPolicy.code }],
        });
        const searchPolicies = () => tx.transaction((nested) =>
            new ConfigurationService({ Run: (operation) => operation(new ConfigurationRepository(nested)) })
                .Search(adminActor, "approval-policies", policySearch));
        const departmentInput = { code: "RUNTIME_UAT", name: "Runtime test department" };
        const createUser = (departmentId: string) => accounts.CreateUser(adminActor, {
            email: `runtime-${adminId}@example.invalid`, displayName: "Runtime requester",
            initialPassword: "Synthetic-test-password-42!", departmentId, roles: ["REQUESTER"],
        });
        const createType = () => tx.transaction((nested) =>
            new RequestTypeService({ Run: (operation) => operation(new RequestTypeRepository(nested)) })
                .Create(adminActor, { code: "RUNTIME_UAT", name: { en: "Runtime test type" }, monetary: false, supportsLineItems: false, fields: [] }, randomUUID()));

        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql`REVOKE UPDATE (updated_at) ON public.approval_slots FROM approval_runtime`);
        await tx.execute(sql`REVOKE SELECT ON public.approval_policies, public.request_type_idempotency_records FROM approval_runtime`);
        await tx.execute(sql`REVOKE INSERT ON public.departments, public.users FROM approval_runtime`);
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        const denied = (table: string) => ({ cause: { code: "42501", message: `permission denied for table ${table}` } });
        for (const { requestId, slotId, body, key } of approveOrReject)
        {
            await expect(decisions.Decide(reviewer, slotId, body, key)).rejects.toMatchObject(denied("approval_slots"));
            expect(await tx.execute(sql`SELECT status FROM public.requests WHERE id = ${requestId}`)).toEqual([{ status: "PENDING" }]);
            expect(await tx.execute(sql`SELECT id FROM public.approval_decisions WHERE slot_id = ${slotId}`)).toEqual([]);
        }
        await expect(searchPolicies()).rejects.toMatchObject(denied("approval_policies"));
        await expect(accounts.CreateDepartment(adminActor, departmentInput)).rejects.toMatchObject(denied("departments"));
        await expect(createUser(requester.department!.id)).rejects.toMatchObject(denied("users"));
        await expect(createType()).rejects.toMatchObject(denied("request_type_idempotency_records"));

        await tx.execute(sql`RESET ROLE`);
        const workflowGrants = readFileSync(new URL("../../src/Infrastructures/Database/migrations/0027_workflow-admin-runtime-grants.sql", import.meta.url), "utf8");
        await tx.execute(sql.raw(workflowGrants));
        await tx.execute(sql.raw(workflowGrants));
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        for (const { requestId, slotId, body, key } of approveOrReject)
        {
            const status = body.decision === "APPROVE" ? "APPROVED" : "REJECTED";
            const result = await decisions.Decide(reviewer, slotId, body, key);
            expect(result.requestStatus).toBe(status);
            expect(await decisions.Decide(reviewer, slotId, body, key)).toEqual(result);
            expect(await tx.execute(sql`SELECT status FROM public.requests WHERE id = ${requestId}`)).toEqual([{ status }]);
            expect(await tx.execute(sql`SELECT event_type AS "eventType" FROM public.audit_events WHERE decision_id = ${result.decisionId}`))
                .toEqual([{ eventType: `DECISION_${body.decision}` }]);
        }
        expect((await searchPolicies()).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: draftPolicy.id })]));
        const department = await accounts.CreateDepartment(adminActor, departmentInput);
        expect(department).toMatchObject(departmentInput);
        expect((await createUser(department!.id)).summary).toMatchObject({ roles: ["REQUESTER"], department: { id: department!.id } });
        expect(await createType()).toMatchObject({ code: "RUNTIME_UAT" });

        await tx.execute(sql`RESET ROLE`);
        await tx.execute(sql`UPDATE public.user_roles SET role_code = 'REVIEWER' WHERE user_id = ${requester.account.id} AND role_code = 'REQUESTER'`);
        await tx.execute(sql`SET LOCAL ROLE approval_runtime`);
        expect((await comments.ListComments(requester, draft.id, commentQuery)).items).toEqual([ownerComment, reviewerComment, delegatedComment]);
        await expect(comments.AddComment(requester, draft.id, "Read-only owner comment")).rejects.toMatchObject({ code: "FORBIDDEN" });

        throw new Error("rollback-runtime-fixture");
    })).rejects.toThrow("rollback-runtime-fixture");
});
