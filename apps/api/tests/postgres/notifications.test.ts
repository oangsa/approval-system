import { randomUUID } from "node:crypto";
import { afterAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { adminApprovalTaskSearchSchema, notificationSearchSchema, type CreateRequest, type PublishedRequestType, type UserRole } from "@workflow/contracts";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { AssignmentService } from "../../src/Applications/Assignments/AssignmentService";
import { NotificationService } from "../../src/Applications/Notifications/NotificationService";
import { ReportingService } from "../../src/Applications/Reporting/ReportingService";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import { AssignmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AssignmentRepository";
import { DecisionUnitOfWork } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { IdentityRepository } from "../../src/Infrastructures/Database/Repositories/IdentityRepository";
import { NotificationUnitOfWork } from "../../src/Infrastructures/Database/Repositories/NotificationRepository";
import { ReportingUnitOfWork } from "../../src/Infrastructures/Database/Repositories/ReportingRepository";
import { RequestRepository, RequestUnitOfWork } from "../../src/Infrastructures/Database/Repositories/RequestRepository";
import {
    approvalPolicyVersions,
    approvalSlots,
    departmentMemberships,
    departments,
    notifications,
    requestTypes,
    requestTypeVersions,
    reviewerAssignmentRules,
    sessionFamilies,
    userRoles,
    users,
} from "../../src/Infrastructures/Database/schema";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
import { createTestDatabase } from "../helpers/testDatabase";

const database = createTestDatabase();
const db = database.connection;

afterAll(() => database.Close());

async function createWorkflowFixture()
{
    const ownerId = randomUUID();
    const stage1ReviewerId = randomUUID();
    const stage2ReviewerId = randomUUID();
    const replacementReviewerId = randomUUID();
    const adminId = randomUUID();
    const departmentId = randomUUID();
    const typeId = randomUUID();
    const versionId = randomUUID();
    const policyId = randomUUID();
    const stage1AssignmentId = randomUUID();
    const stage2AssignmentId = randomUUID();

    const definition: PublishedRequestType = {
        ...seededDefinition,
        id: typeId,
        versionId,
        code: `NT_${typeId.slice(0, 8)}`,
        monetary: false,
        supportsLineItems: false,
    };

    await db.transaction(async (tx) =>
    {
        await tx.insert(users).values([
            { id: ownerId, email: `${ownerId}@example.test`, displayName: "Requester", passwordHash: "not-for-login" },
            { id: stage1ReviewerId, email: `${stage1ReviewerId}@example.test`, displayName: "Stage1 Reviewer", passwordHash: "not-for-login" },
            { id: stage2ReviewerId, email: `${stage2ReviewerId}@example.test`, displayName: "Stage2 Reviewer", passwordHash: "not-for-login" },
            { id: replacementReviewerId, email: `${replacementReviewerId}@example.test`, displayName: "Replacement Reviewer", passwordHash: "not-for-login" },
            { id: adminId, email: `${adminId}@example.test`, displayName: "Admin", passwordHash: "not-for-login" },
        ]);
        await tx.insert(userRoles).values([
            { userId: ownerId, roleCode: "REQUESTER" },
            { userId: stage1ReviewerId, roleCode: "REVIEWER" },
            { userId: stage2ReviewerId, roleCode: "REVIEWER" },
            { userId: replacementReviewerId, roleCode: "REVIEWER" },
            { userId: adminId, roleCode: "ADMINISTRATOR" },
        ]);
        await tx.insert(departments).values({ id: departmentId, code: departmentId, name: `Operations ${departmentId.slice(0, 8)}` });
        await tx.insert(departmentMemberships).values({ userId: ownerId, departmentId, isPrimary: true });
        await tx.insert(requestTypes).values({ id: typeId, code: definition.code });
        await tx.insert(requestTypeVersions).values({ id: versionId, typeId, versionNumber: 1, definition });
        await tx.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, typeId));
        await tx.insert(approvalPolicyVersions).values({
            id: policyId,
            typeId,
            code: policyId,
            versionNumber: 1,
            priority: 1,
            stages: [
                { stageNumber: 1, reviewerAssignmentKeys: ["stage1"], slaBusinessMinutes: 480 },
                { stageNumber: 2, reviewerAssignmentKeys: ["stage2"], slaBusinessMinutes: 480 },
            ],
        });
        await tx.insert(reviewerAssignmentRules).values([
            { id: stage1AssignmentId, assignmentKey: "stage1", departmentId, reviewerId: stage1ReviewerId },
            { id: stage2AssignmentId, assignmentKey: "stage2", departmentId, reviewerId: stage2ReviewerId },
        ]);
    });

    async function actorFor(userId: string)
    {
        const familyId = randomUUID();
        await db.insert(sessionFamilies).values({
            id: familyId,
            userId,
            authVersion: 0,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 3_600_000),
        });
        return (await new IdentityRepository(db).ReadCurrentIdentity(userId, familyId))!;
    }

    const owner = await actorFor(ownerId);
    const stage1Reviewer = await actorFor(stage1ReviewerId);
    const stage2Reviewer = await actorFor(stage2ReviewerId);
    const replacementReviewer = await actorFor(replacementReviewerId);
    const admin = await actorFor(adminId);

    const content: CreateRequest = {
        typeId,
        formDefinitionVersionId: versionId,
        title: "Sensitive request title",
        justification: "Sensitive justification text",
        priority: "MEDIUM",
        fields: { category: "OPERATIONS" },
    };

    const _unusedRole: UserRole = "REQUESTER";
    void _unusedRole;

    return { owner, stage1Reviewer, stage2Reviewer, replacementReviewer, admin, content };
}

test("FT-043 / DB-11 / DB-14 emits transactional workflow notifications, preserves dueAt on reassign, tracks readAt and dashboard unreadNotifications", async () =>
{
    const fixture = await createWorkflowFixture();
    let now = new Date("2026-11-02T09:00:00.000+07:00");
    const clock = () => new Date(now);

    const requestService = new RequestService(new RequestUnitOfWork(db, clock));
    const decisionService = new DecisionService(new DecisionUnitOfWork(db, clock));
    const assignmentService = new AssignmentService(new AssignmentUnitOfWork(db, clock));
    const notificationService = new NotificationService(new NotificationUnitOfWork(db), clock);
    const reportingService = new ReportingService(new ReportingUnitOfWork(db), clock);

    // 1. Submit -> Stage-1 TASK_ASSIGNED only (Stage-2 WAITING reviewer receives nothing yet)
    const draft = await requestService.Mutate(fixture.owner, "create", null, fixture.content, randomUUID());
    const submitted = await requestService.Mutate(fixture.owner, "submit", draft.id, { expectedVersion: 0 }, randomUUID());
    const stage1Slot = submitted.currentApprovers.find((slot) => slot.stageNumber === 1)!;
    const stage2Slot = submitted.currentApprovers.find((slot) => slot.stageNumber === 2)!;

    const stage1Inbox = await notificationService.Search(fixture.stage1Reviewer, notificationSearchSchema.parse({}));
    expect(stage1Inbox.items).toHaveLength(1);
    expect(stage1Inbox.items[0]).toMatchObject({
        kind: "TASK_ASSIGNED",
        requestId: submitted.id,
        taskId: stage1Slot.slotId,
        readAt: null,
    });
    expect(stage1Inbox.items[0]!.message).toContain(submitted.requestNumber!);
    expect(stage1Inbox.items[0]!.message).not.toContain("Sensitive request title");

    expect((await notificationService.Search(fixture.stage2Reviewer, notificationSearchSchema.parse({}))).items).toHaveLength(0);
    expect((await reportingService.Dashboard(fixture.stage1Reviewer)).unreadNotifications).toBe(1);
    expect((await reportingService.Dashboard(fixture.stage2Reviewer)).unreadNotifications).toBe(0);

    // 2. Stage-1 APPROVE -> Stage-2 TASK_ASSIGNED
    now = new Date("2026-11-02T10:00:00.000+07:00");
    await decisionService.Decide(fixture.stage1Reviewer, stage1Slot.slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID());

    const stage2Inbox = await notificationService.Search(fixture.stage2Reviewer, notificationSearchSchema.parse({}));
    expect(stage2Inbox.items).toHaveLength(1);
    expect(stage2Inbox.items[0]).toMatchObject({
        kind: "TASK_ASSIGNED",
        requestId: submitted.id,
        taskId: stage2Slot.slotId,
        readAt: null,
    });

    // 3. Reassign Stage-2 actionable slot -> TASK_REASSIGNED + dueAt preserved (BR-063)
    const slotBeforeReassign = (await db.select().from(approvalSlots).where(eq(approvalSlots.id, stage2Slot.slotId)))[0]!;
    now = new Date("2026-11-02T11:00:00.000+07:00");
    const reassigned = await assignmentService.Reassign(
        fixture.admin,
        stage2Slot.slotId,
        { reviewerId: fixture.replacementReviewer.account.id, reason: "Out of office", expectedVersion: slotBeforeReassign.version },
        randomUUID(),
    );
    const slotAfterReassign = (await db.select().from(approvalSlots).where(eq(approvalSlots.id, stage2Slot.slotId)))[0]!;
    expect(slotAfterReassign.dueAt?.toISOString()).toBe(slotBeforeReassign.dueAt?.toISOString());
    expect(reassigned.dueAt).toBe(slotBeforeReassign.dueAt?.toISOString() ?? null);

    const replacementInbox = await notificationService.Search(fixture.replacementReviewer, notificationSearchSchema.parse({}));
    expect(replacementInbox.items).toHaveLength(1);
    expect(replacementInbox.items[0]).toMatchObject({
        kind: "TASK_REASSIGNED",
        requestId: submitted.id,
        taskId: stage2Slot.slotId,
        readAt: null,
    });

    // AdminSearch uses injected clock and projects overdue cleanly.
    const notYetOverdue = await assignmentService.AdminSearch(
        fixture.admin,
        adminApprovalTaskSearchSchema.parse({ search: [{ name: "requestNumber", condition: "EQUAL", value: submitted.requestNumber! }] }),
    );
    expect(notYetOverdue.items).toHaveLength(1);
    expect(notYetOverdue.items[0]!.overdue).toBe(false);

    now = new Date(slotAfterReassign.dueAt!.getTime() + 1000);
    const nowOverdue = await assignmentService.AdminSearch(
        fixture.admin,
        adminApprovalTaskSearchSchema.parse({ search: [{ name: "requestNumber", condition: "EQUAL", value: submitted.requestNumber! }] }),
    );
    expect(nowOverdue.items).toHaveLength(1);
    expect(nowOverdue.items[0]!.overdue).toBe(true);

    // 4. Terminal APPROVE -> REQUEST_APPROVED for requester
    await decisionService.Decide(
        fixture.replacementReviewer,
        stage2Slot.slotId,
        { decision: "APPROVE", expectedVersion: reassigned.version },
        randomUUID(),
    );
    const ownerInboxAfterApprove = await notificationService.Search(fixture.owner, notificationSearchSchema.parse({}));
    expect(ownerInboxAfterApprove.items).toHaveLength(1);
    expect(ownerInboxAfterApprove.items[0]).toMatchObject({
        kind: "REQUEST_APPROVED",
        requestId: submitted.id,
        readAt: null,
    });
    expect(ownerInboxAfterApprove.items[0]!.taskId).toBeUndefined();

    // 5. Persistent MarkRead idempotency + MarkAllRead + Dashboard unreadNotifications sync
    now = new Date("2026-11-03T09:00:00.000+07:00");
    const firstRead = await notificationService.MarkRead(fixture.owner, ownerInboxAfterApprove.items[0]!.id);
    expect(firstRead.readAt).toBe(now.toISOString());
    now = new Date("2026-11-03T10:00:00.000+07:00");
    const secondRead = await notificationService.MarkRead(fixture.owner, ownerInboxAfterApprove.items[0]!.id);
    expect(secondRead.readAt).toBe(firstRead.readAt);
    expect((await reportingService.Dashboard(fixture.owner)).unreadNotifications).toBe(0);

    expect(await notificationService.MarkAllRead(fixture.stage2Reviewer)).toEqual({ updatedCount: 1 });
    expect(await notificationService.MarkAllRead(fixture.stage2Reviewer)).toEqual({ updatedCount: 0 });
    expect((await reportingService.Dashboard(fixture.stage2Reviewer)).unreadNotifications).toBe(0);
});

test("FT-043 emits REQUEST_REJECTED, REQUEST_RETURNED, and REQUEST_WITHDRAWN to intended recipients, and AdminSearch keeps WAITING overdue=false", async () =>
{
    const fixture = await createWorkflowFixture();
    const requestService = new RequestService(new RequestUnitOfWork(db));
    const decisionService = new DecisionService(new DecisionUnitOfWork(db));
    const assignmentService = new AssignmentService(new AssignmentUnitOfWork(db));
    const notificationService = new NotificationService(new NotificationUnitOfWork(db));

    // Reject path
    const rejectDraft = await requestService.Mutate(fixture.owner, "create", null, fixture.content, randomUUID());
    const rejectSubmitted = await requestService.Mutate(fixture.owner, "submit", rejectDraft.id, { expectedVersion: 0 }, randomUUID());
    await decisionService.Decide(
        fixture.stage1Reviewer,
        rejectSubmitted.currentApprovers.find((slot) => slot.stageNumber === 1)!.slotId,
        { decision: "REJECT", reason: "Missing budget", expectedVersion: 0 },
        randomUUID(),
    );

    // Return path
    const returnDraft = await requestService.Mutate(fixture.owner, "create", null, fixture.content, randomUUID());
    const returnSubmitted = await requestService.Mutate(fixture.owner, "submit", returnDraft.id, { expectedVersion: 0 }, randomUUID());
    await decisionService.Decide(
        fixture.stage1Reviewer,
        returnSubmitted.currentApprovers.find((slot) => slot.stageNumber === 1)!.slotId,
        { decision: "RETURN", reason: "Fix details", expectedVersion: 0 },
        randomUUID(),
    );

    const ownerInbox = await notificationService.Search(fixture.owner, notificationSearchSchema.parse({ orderBy: "createdAt asc" }));
    expect(ownerInbox.items.map((item) => item.kind)).toEqual(["REQUEST_REJECTED", "REQUEST_RETURNED"]);

    // Withdraw path + WAITING legacy dueAt guard (S-06, EC-04)
    const withdrawDraft = await requestService.Mutate(fixture.owner, "create", null, fixture.content, randomUUID());
    const withdrawSubmitted = await requestService.Mutate(fixture.owner, "submit", withdrawDraft.id, { expectedVersion: 0 }, randomUUID());
    const waitingStage2Slot = withdrawSubmitted.currentApprovers.find((slot) => slot.stageNumber === 2)!;

    // Simulate malformed legacy non-null past due_at on WAITING slot; AdminSearch must still project overdue: false.
    await db.update(approvalSlots).set({ dueAt: new Date("2020-01-01T00:00:00.000Z") }).where(eq(approvalSlots.id, waitingStage2Slot.slotId));
    const waitingAdminResult = await assignmentService.AdminSearch(
        fixture.admin,
        adminApprovalTaskSearchSchema.parse({
            search: [
                { name: "requestNumber", condition: "EQUAL", value: withdrawSubmitted.requestNumber! },
                { name: "status", condition: "EQUAL", value: "WAITING" },
            ],
        }),
    );
    expect(waitingAdminResult.items).toHaveLength(1);
    expect(waitingAdminResult.items[0]!.overdue).toBe(false);

    const waitingSlot = (await db.select().from(approvalSlots).where(eq(approvalSlots.id, waitingStage2Slot.slotId)))[0]!;
    await db.insert(approvalSlots).values([
        { id: randomUUID(), stageId: waitingSlot.stageId, reviewerId: fixture.owner.account.id, assignmentKey: "owner", status: "WAITING" },
        { id: randomUUID(), stageId: waitingSlot.stageId, reviewerId: fixture.stage1Reviewer.account.id, assignmentKey: "duplicate", status: "WAITING" },
        { id: randomUUID(), stageId: waitingSlot.stageId, reviewerId: fixture.replacementReviewer.account.id, assignmentKey: "decided", status: "APPROVED" },
    ]);
    const withdrawalKey = randomUUID();
    const withdrawalBody = { expectedVersion: withdrawSubmitted.version, reason: "No longer needed" };
    const withdrawn = await requestService.Mutate(fixture.owner, "withdraw", withdrawSubmitted.id, withdrawalBody, withdrawalKey);
    expect(await requestService.Mutate(fixture.owner, "withdraw", withdrawSubmitted.id, withdrawalBody, withdrawalKey)).toEqual(withdrawn);

    const stage1Withdrawn = await notificationService.Search(
        fixture.stage1Reviewer,
        notificationSearchSchema.parse({ search: [{ name: "kind", condition: "EQUAL", value: "REQUEST_WITHDRAWN" }] }),
    );
    expect(stage1Withdrawn.items).toHaveLength(1);
    expect(stage1Withdrawn.items[0]!.requestId).toBe(withdrawSubmitted.id);

    const stage2Withdrawn = await notificationService.Search(
        fixture.stage2Reviewer,
        notificationSearchSchema.parse({ search: [{ name: "kind", condition: "EQUAL", value: "REQUEST_WITHDRAWN" }] }),
    );
    expect(stage2Withdrawn.items).toHaveLength(1);
    expect(stage2Withdrawn.items[0]!.requestId).toBe(withdrawSubmitted.id);

    const withdrawalNotifications = (await db.select().from(notifications).where(eq(notifications.requestId, withdrawSubmitted.id)))
        .filter((notification) => notification.kind === "REQUEST_WITHDRAWN");
    expect(withdrawalNotifications).toHaveLength(2);
    expect(withdrawalNotifications.map((notification) => notification.recipientId).sort()).toEqual([
        fixture.stage1Reviewer.account.id, fixture.stage2Reviewer.account.id,
    ].sort());
    expect(withdrawalNotifications.map((notification) => notification.logicalEventKey)).toEqual([
        `request-withdrawn:${withdrawSubmitted.currentCycleId}`, `request-withdrawn:${withdrawSubmitted.currentCycleId}`,
    ]);
});

test("DB-11 transaction rollback leaves zero orphan notifications when enclosing mutation fails", async () =>
{
    const fixture = await createWorkflowFixture();
    const requestService = new RequestService(new RequestUnitOfWork(db));
    const draft = await requestService.Mutate(fixture.owner, "create", null, fixture.content, randomUUID());

    const spy = vi.spyOn(RequestRepository.prototype, "Complete").mockRejectedValueOnce(new Error("simulated-tx-rollback"));
    try
    {
        await expect(requestService.Mutate(fixture.owner, "submit", draft.id, { expectedVersion: 0 }, randomUUID())).rejects.toThrow("simulated-tx-rollback");
    }
    finally
    {
        spy.mockRestore();
    }

    const orphanNotifications = await db.select().from(notifications).where(eq(notifications.requestId, draft.id));
    expect(orphanNotifications).toHaveLength(0);
});


test("reassigning a waiting task defers notification until activation", async () =>
{
    const fixture = await createWorkflowFixture();
    const requests = new RequestService(new RequestUnitOfWork(db));
    const assignments = new AssignmentService(new AssignmentUnitOfWork(db));
    const decisions = new DecisionService(new DecisionUnitOfWork(db));
    const inbox = new NotificationService(new NotificationUnitOfWork(db));
    const draft = await requests.Mutate(fixture.owner, "create", null, fixture.content, randomUUID());
    const submitted = await requests.Mutate(fixture.owner, "submit", draft.id, { expectedVersion: 0 }, randomUUID());
    const stage1 = submitted.currentApprovers.find((slot) => slot.stageNumber === 1)!;
    const stage2 = submitted.currentApprovers.find((slot) => slot.stageNumber === 2)!;
    await assignments.Reassign(fixture.admin, stage2.slotId, { reviewerId: fixture.replacementReviewer.account.id, reason: "Cover", expectedVersion: 0 }, randomUUID());
    expect((await inbox.Search(fixture.replacementReviewer, notificationSearchSchema.parse({}))).items).toHaveLength(0);
    await decisions.Decide(fixture.stage1Reviewer, stage1.slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID());
    expect((await inbox.Search(fixture.replacementReviewer, notificationSearchSchema.parse({}))).items).toMatchObject([{ kind: "TASK_ASSIGNED", taskId: stage2.slotId }]);
});


test("search preserves filtered totals and deterministic order for empty and out-of-range pages", async () =>
{
    const fixture = await createWorkflowFixture();
    const service = new NotificationService(new NotificationUnitOfWork(db));
    const query = (pageNumber: number) => notificationSearchSchema.parse({ pageNumber, pageSize: 2, search: [{ name: "kind", condition: "EQUAL", value: "TASK_ASSIGNED" }] });
    const empty = await service.Search(fixture.stage1Reviewer, query(1));
    expect(empty.items).toEqual([]);
    expect(empty.pagination.totalCount).toBe(0);
    const timestamp = new Date("2026-11-01T00:00:00.000Z");
    const ids = Array.from({ length: 3 }, () => randomUUID()).sort();
    await db.insert(notifications).values(ids.map((id) => ({ id, recipientId: fixture.stage1Reviewer.account.id, logicalEventKey: `search:${id}`, kind: "TASK_ASSIGNED", title: "Test", message: "Test", createdAt: timestamp })));
    const first = await service.Search(fixture.stage1Reviewer, query(1));
    const second = await service.Search(fixture.stage1Reviewer, query(2));
    const beyond = await service.Search(fixture.stage1Reviewer, query(3));
    expect(first.items.map((row) => row.id)).toEqual(ids.slice(0, 2));
    expect(second.items.map((row) => row.id)).toEqual(ids.slice(2));
    expect(beyond.items).toEqual([]);
    for (const result of [first, second, beyond]) expect(result.pagination.totalCount).toBe(3);
});
