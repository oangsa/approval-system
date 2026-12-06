import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { and, eq, inArray } from "drizzle-orm";
import {
    approvalTaskSchema,
    type CreateRequest,
    type PublishedRequestType,
} from "@workflow/contracts";
import { RequestService } from "../apps/api/src/Applications/Requests/RequestService";
import { SlaService } from "../apps/api/src/Applications/Sla/SlaService";
import { RequestUnitOfWork } from "../apps/api/src/Infrastructures/Database/Repositories/RequestRepository";
import { SlaUnitOfWork } from "../apps/api/src/Infrastructures/Database/Repositories/SlaRepository";
import {
    approvalPolicyVersions,
    approvalSlots,
    departmentMemberships,
    departments,
    notifications,
    requestTypes,
    requestTypeVersions,
    reviewerAssignmentRules,
    scheduledJobEvents,
} from "../apps/api/src/Infrastructures/Database/schema";
import { seededDefinition } from "../apps/api/src/Infrastructures/Database/seedRequests";
import { managementActor } from "../apps/api/tests/helpers/reviewerManagementFixture";
import { createTestDatabase } from "../apps/api/tests/helpers/testDatabase";

test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

const CONFIDENTIAL_TITLE = "Confidential SLA routing payload";
const CONFIDENTIAL_JUSTIFICATION = "Private executive justification";

async function login(page: Page, email: string, password: string): Promise<string>
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const responsePromise = page.waitForResponse(
        (response) => response.url().endsWith("/api/v1/auth/login") && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { accessToken: string };
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    return body.accessToken;
}

async function signOut(page: Page, displayName: string): Promise<void>
{
    await page.getByRole("button", { name: displayName, exact: true }).click();
    await page.getByRole("region", { name: "Account details" }).getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
}

async function createSlaFixture(
    db: ReturnType<typeof createTestDatabase>["connection"],
    password: string,
    submittedAt: Date,
    slaBusinessMinutes = 120,
)
{
    const owner = await managementActor(db, "SLA Owner", ["REQUESTER"], password);
    const original = await managementActor(db, "SLA Original", ["REVIEWER"], password);
    const replacement = await managementActor(db, "SLA Replacement", ["REVIEWER"], password);
    const admin = await managementActor(db, "SLA Admin", ["ADMINISTRATOR"], password);
    const departmentId = randomUUID();
    const typeId = randomUUID();
    const versionId = randomUUID();
    const definition: PublishedRequestType = {
        ...seededDefinition,
        id: typeId,
        versionId,
        code: `SLA_${typeId.slice(0, 8)}`,
    };

    await db.insert(departments).values({ id: departmentId, code: departmentId, name: `Operations ${departmentId.slice(0, 8)}` });
    await db.insert(departmentMemberships).values({ userId: owner.id, departmentId, isPrimary: true });
    await db.insert(requestTypes).values({ id: typeId, code: definition.code });
    await db.insert(requestTypeVersions).values({ id: versionId, typeId, versionNumber: 1, definition });
    await db.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, typeId));
    await db.insert(approvalPolicyVersions).values({
        id: randomUUID(),
        typeId,
        code: randomUUID(),
        versionNumber: 1,
        priority: 1,
        stages: [{ stageNumber: 1, reviewerAssignmentKeys: ["sla-stage-1"], slaBusinessMinutes }],
    });
    await db.insert(reviewerAssignmentRules).values({
        id: randomUUID(),
        assignmentKey: "sla-stage-1",
        departmentId,
        reviewerId: original.id,
        reviewerUserIds: null,
    });

    const service = new RequestService(new RequestUnitOfWork(db, () => submittedAt));
    const content: CreateRequest = {
        typeId,
        formDefinitionVersionId: versionId,
        title: CONFIDENTIAL_TITLE,
        justification: CONFIDENTIAL_JUSTIFICATION,
        priority: "HIGH",
        fields: { category: "OPERATIONS" },
    };
    const draft = await service.Mutate(owner.actor, "create", null, content, randomUUID());
    const submitted = await service.Mutate(owner.actor, "submit", draft.id, { expectedVersion: 0 }, randomUUID());
    return { owner, original, replacement, admin, service, submitted, content };
}

test("E2E-11 complete SLA, reminder, admin escalation, safe routing handoff, and terminal completion", async ({
    browser,
    page,
}, testInfo) =>
{
    const db = createTestDatabase();
    const password = randomUUID();
    const friday1600Bangkok = new Date("2026-11-06T09:00:00.000Z");
    const monday0959Bangkok = new Date("2026-11-09T02:59:00.000Z");
    const monday1000Bangkok = new Date("2026-11-09T03:00:00.000Z");
    const monday1100Bangkok = new Date("2026-11-09T04:00:00.000Z");
    const contexts: Array<Awaited<ReturnType<typeof browser.newContext>>> = [];

    try
    {
        const fixture = await createSlaFixture(db.connection, password, friday1600Bangkok, 120);
        const slot = fixture.submitted.currentApprovers[0]!;
        const slotId = slot.slotId;
        const requestNumber = fixture.submitted.requestNumber!;
        const [slotRow] = await db.connection
            .select({ dueAt: approvalSlots.dueAt, version: approvalSlots.version })
            .from(approvalSlots)
            .where(eq(approvalSlots.id, slotId));
        expect(slotRow?.dueAt?.toISOString()).toBe(monday1000Bangkok.toISOString());

        // 1. Original reviewer sees assignment notification in bell & /notifications and Bangkok deadline on task page.
        await login(page, fixture.original.email, password);
        const reviewerBell = page.getByRole("button", { name: /^Notifications, \d+ unread$/ });
        await expect(reviewerBell).toBeVisible();
        await reviewerBell.click();
        await expect(page.getByRole("region", { name: "Notifications" })).toContainText(
            `Approval task assigned (${requestNumber})`,
        );

        // The authenticated browser has cookies, but the document response must remain a public shell.
        const documentResponse = await page.request.get("/notifications");
        expect(documentResponse.status()).toBe(200);
        expect(documentResponse.headers()["content-type"]).toContain("text/html");
        const documentHtml = await documentResponse.text();
        const ownNotifications = await db.connection.select().from(notifications)
            .where(eq(notifications.recipientId, fixture.original.id));
        expect(ownNotifications.length).toBeGreaterThan(0);
        for (const notification of ownNotifications)
        {
            expect(documentHtml).not.toContain(notification.id);
            expect(documentHtml).not.toContain(notification.title);
            expect(documentHtml).not.toContain(notification.message);
        }
        for (const privateValue of [fixture.original.id, fixture.original.email, slotId, requestNumber, CONFIDENTIAL_TITLE, CONFIDENTIAL_JUSTIFICATION])
        {
            expect(documentHtml).not.toContain(privateValue);
        }

        await page.goto("/notifications");
        await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
        await expect(page.getByText(`Approval task assigned (${requestNumber})`)).toBeVisible();

        await page.goto(`/reviews/${slotId}`);
        const deadlineTime = page.locator(`time[datetime="${monday1000Bangkok.toISOString()}"]`);
        await expect(deadlineTime).toBeVisible();
        await expect(deadlineTime).toContainText(/9 Nov 2026.*10:00.*\(Bangkok\)/);

        // 2. Controlled SLA run at Monday 09:59 Bangkok is NOT overdue.
        await new SlaService(new SlaUnitOfWork(db.connection), () => monday0959Bangkok).ProcessDue(500);
        const beforeDueEvents = await db.connection
            .select()
            .from(scheduledJobEvents)
            .where(eq(scheduledJobEvents.taskId, slotId));
        expect(beforeDueEvents).toHaveLength(0);

        // 3. Controlled SLA runs at Monday 10:00 Bangkok (invoked twice for retry safety).
        const slaAtDue = new SlaService(new SlaUnitOfWork(db.connection), () => monday1000Bangkok);
        await slaAtDue.ProcessDue(500);
        const secondRun = await slaAtDue.ProcessDue(500);
        expect(secondRun).toEqual({ processedCount: 0, reminderCount: 0, escalationCount: 0 });

        const afterDueEvents = await db.connection
            .select()
            .from(scheduledJobEvents)
            .where(eq(scheduledJobEvents.taskId, slotId));
        expect(
            afterDueEvents.filter(
                (event) => event.eventType === "TASK_OVERDUE_REMINDER" && event.recipientId === fixture.original.id,
            ),
        ).toHaveLength(1);
        expect(
            afterDueEvents.filter(
                (event) => event.eventType === "TASK_ESCALATED" && event.recipientId === fixture.admin.id,
            ),
        ).toHaveLength(1);

        // Populate earlier deadlines so the real authorized search places this task beyond page one.
        const paginationSlotIds: string[] = [];
        for (let index = 0; index < 20; index++)
        {
            const draft = await fixture.service.Mutate(fixture.owner.actor, "create", null, fixture.content, randomUUID());
            const submitted = await fixture.service.Mutate(fixture.owner.actor, "submit", draft.id, { expectedVersion: 0 }, randomUUID());
            const paginationSlotId = submitted.currentApprovers[0]!.slotId;
            paginationSlotIds.push(paginationSlotId);
            await db.connection.update(approvalSlots).set({ dueAt: new Date("2026-11-08T03:00:00.000Z") })
                .where(eq(approvalSlots.id, paginationSlotId));
        }

        // 4. Administrator sees exactly 1 TASK_ESCALATED notice and navigates safely to /admin/escalations?taskId=...
        const adminContext = await browser.newContext();
        contexts.push(adminContext);
        const adminPage = await adminContext.newPage();
        const confidentialReads: string[] = [];
        adminPage.on("request", (sent) =>
        {
            if (sent.method() === "GET" && sent.url().includes(`/requests/${fixture.submitted.id}`))
            {
                confidentialReads.push(sent.url());
            }
        });

        await login(adminPage, fixture.admin.email, password);
        await adminPage.goto("/notifications");
        await expect(adminPage.getByText(`SLA escalation: ${requestNumber}`)).toHaveCount(1);
        await expect(adminPage.locator("main")).not.toContainText(CONFIDENTIAL_TITLE);
        await expect(adminPage.locator("main")).not.toContainText(CONFIDENTIAL_JUSTIFICATION);

        const escalationArticle = adminPage.locator("article").filter({ hasText: `SLA escalation: ${requestNumber}` });
        const openEscalations = escalationArticle.getByRole("link", { name: "Open escalations" });
        await openEscalations.click();
        await expect(adminPage).toHaveURL(new RegExp(`/admin/escalations\\?taskId=${slotId}&page=(?:[2-9]|[1-9][0-9]+)$`));

        const escalatedRow = adminPage.getByRole("row").filter({ hasText: requestNumber });
        await expect(escalatedRow).toBeVisible();
        await expect(escalatedRow).toContainText("Escalated task");
        await expect(escalatedRow).toContainText("Overdue");

        const focusedUrl = new URL(adminPage.url());
        const focusedPage = Number(focusedUrl.searchParams.get("page"));
        await adminPage.reload();
        await expect(adminPage).toHaveURL(focusedUrl.href);
        await expect(escalatedRow).toContainText("Escalated task");

        const pagination = adminPage.getByRole("navigation", { name: "Results pagination" });
        await pagination.getByRole("button", { name: "Previous", exact: true }).click();
        await expect(adminPage).toHaveURL(`/admin/escalations?page=${focusedPage - 1}`);
        await expect(pagination).toContainText(`Page ${focusedPage - 1} of`);
        await expect(escalatedRow).toHaveCount(0);

        await adminPage.goBack();
        await expect(adminPage).toHaveURL(focusedUrl.href);
        await expect(escalatedRow).toContainText("Escalated task");
        await adminPage.goBack();
        await expect(adminPage).toHaveURL("/notifications");
        await openEscalations.click();
        await expect(adminPage).toHaveURL(focusedUrl.href);
        await expect(escalatedRow).toContainText("Escalated task");

        // Move exactly one page of fixture tasks after the target while leaving its deadline untouched.
        await db.connection.update(approvalSlots)
            .set({ dueAt: new Date("2026-11-10T03:00:00.000Z") })
            .where(inArray(approvalSlots.id, paginationSlotIds));
        await adminPage.reload();
        const relocatedUrl = new URL(focusedUrl);
        relocatedUrl.searchParams.set("page", String(focusedPage - 1));
        await expect(adminPage).toHaveURL(relocatedUrl.href);
        await expect(escalatedRow).toContainText("Escalated task");
        await expect(escalatedRow).toContainText("Overdue");
        await expect(adminPage.locator("main")).not.toContainText(CONFIDENTIAL_TITLE);
        await expect(adminPage.locator("main")).not.toContainText(CONFIDENTIAL_JUSTIFICATION);
        expect(confidentialReads).toEqual([]);

        // 5. Administrator reassigns via ReassignDialog while dueAt stays unchanged.
        await escalatedRow.getByRole("button", { name: "Reassign reviewer", exact: true }).click();
        const dialog = adminPage.getByRole("dialog", { name: "Reassign reviewer" });
        await expect(dialog).toContainText(/9 Nov 2026.*10:00.*\(Bangkok\)/);
        await dialog.getByRole("button", { name: "Choose reviewer", exact: true }).click();
        const picker = adminPage.getByRole("dialog", { name: "Choose reviewer" });
        await picker.getByLabel("Search reviewers").fill(fixture.replacement.displayName);
        await picker.getByRole("button", { name: `Select ${fixture.replacement.displayName}`, exact: true }).click();
        await dialog.getByLabel("Reason (required)").fill("Escalated overdue SLA handoff");

        const reassignResponsePromise = adminPage.waitForResponse(
            (response) => response.url().endsWith(`/approval-tasks/${slotId}/reassign`) && response.request().method() === "POST",
        );
        await dialog.getByRole("button", { name: "Confirm reassignment", exact: true }).click();
        const reassignResponse = await reassignResponsePromise;
        expect(reassignResponse.status()).toBe(200);
        const reassignedTask = approvalTaskSchema.parse(await reassignResponse.json());
        expect(reassignedTask.slotId).toBe(slotId);
        expect(reassignedTask.dueAt).toBe(monday1000Bangkok.toISOString());
        expect(reassignedTask.assignedReviewer.id).toBe(fixture.replacement.id);
        expect(reassignedTask.version).toBe(slotRow!.version + 1);

        await expect(escalatedRow).toContainText(fixture.replacement.displayName);
        await expect(escalatedRow).toContainText(`Task version ${reassignedTask.version}`);
        await expect(escalatedRow).toContainText("Escalated task");
        await adminPage.screenshot({ path: testInfo.outputPath("e2e-11-admin-escalation-reassigned.png"), fullPage: true });

        // 6. Replacement reviewer completes the task; subsequent SLA run produces zero new pending reminders.
        const replacementContext = await browser.newContext();
        contexts.push(replacementContext);
        const replacementPage = await replacementContext.newPage();
        await login(replacementPage, fixture.replacement.email, password);
        await replacementPage.goto("/notifications");
        await expect(replacementPage.getByText(`Approval task reassigned (${requestNumber})`)).toBeVisible();
        await replacementPage.getByRole("link", { name: "Open review task" }).first().click();
        await expect(replacementPage).toHaveURL(new RegExp(`/reviews/${slotId}$`));
        await replacementPage.getByRole("button", { name: "Approve", exact: true }).click();
        await replacementPage.getByRole("dialog").getByRole("button", { name: "Confirm approval", exact: true }).click();
        await expect(replacementPage.getByRole("status").filter({ hasText: "Decision recorded" })).toContainText("Request status: Approved.");

        await adminPage.goto(focusedUrl.href);
        await expect(adminPage.getByRole("alert")).toContainText("This escalated task is unavailable or has been resolved.");
        await expect(escalatedRow).toHaveCount(0);
        expect(confidentialReads).toEqual([]);

        const postCompletionRun = await new SlaService(
            new SlaUnitOfWork(db.connection),
            () => monday1100Bangkok,
        ).ProcessDue(500);
        expect(postCompletionRun.reminderCount).toBe(0);

        const replacementReminderEvents = await db.connection
            .select()
            .from(scheduledJobEvents)
            .where(
                and(
                    eq(scheduledJobEvents.taskId, slotId),
                    eq(scheduledJobEvents.eventType, "TASK_OVERDUE_REMINDER"),
                    eq(scheduledJobEvents.recipientId, fixture.replacement.id),
                ),
            );
        expect(replacementReminderEvents).toHaveLength(0);

        const replacementOverdueNotifications = await db.connection
            .select()
            .from(notifications)
            .where(
                and(
                    eq(notifications.taskId, slotId),
                    eq(notifications.kind, "TASK_OVERDUE_REMINDER"),
                    eq(notifications.recipientId, fixture.replacement.id),
                ),
            );
        expect(replacementOverdueNotifications).toHaveLength(0);
    }
    finally
    {
        for (const context of contexts)
        {
            await context.close();
        }
        await db.Close();
    }
});

test("E2E-15 logout and account-switch isolate in-flight notification polling", async ({ page }) =>
{
    const db = createTestDatabase();
    const password = randomUUID();
    const now = new Date("2026-11-06T09:00:00.000Z");

    try
    {
        const fixture = await createSlaFixture(db.connection, password, now, 120);
        const userA = fixture.original;
        const userB = fixture.replacement;
        const requestNumber = fixture.submitted.requestNumber!;
        const userANotificationTitle = `Approval task assigned (${requestNumber})`;

        await login(page, userA.email, password);
        await expect(page.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();

        await page.goto("/notifications");
        await expect(page.getByText(userANotificationTitle)).toBeVisible();

        let releaseUserAResponse!: () => void;
        let markUserARequestCaptured!: () => void;
        const heldResponse = new Promise<void>((resolve) =>
        {
            releaseUserAResponse = resolve;
        });
        const capturedRequest = new Promise<void>((resolve) =>
        {
            markUserARequestCaptured = resolve;
        });
        let armIntercept = false;
        let interceptedCount = 0;
        let fetchedCount = 0;

        await page.route("**/api/v1/notifications/search", async (route) =>
        {
            const authHeader = route.request().headers()["authorization"];
            if (armIntercept && Boolean(authHeader) && interceptedCount < 2)
            {
                interceptedCount += 1;
                if (interceptedCount === 2)
                {
                    armIntercept = false;
                }
                const response = await route.fetch();
                expect(response.status()).toBe(200);
                fetchedCount += 1;
                if (fetchedCount === 2)
                {
                    markUserARequestCaptured();
                }
                await heldResponse;
                await route.fulfill({ response }).catch(() => undefined);
                return;
            }
            await route.continue();
        });

        armIntercept = true;
        await page.getByRole("button", { name: "Refresh", exact: true }).click();
        await capturedRequest;

        // Logout User A and sign in as User B while User A's response is still in flight.
        await signOut(page, userA.displayName);
        await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveCount(0);

        await login(page, userB.email, password);
        await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: /unread/ })).toHaveCount(0);

        // Release User A's delayed HTTP response during User B's active session.
        releaseUserAResponse();

        await page.goto("/notifications");
        await expect(page.getByText("You have no notifications yet.")).toBeVisible();
        await expect(page.getByText("0 results")).toBeVisible();
        await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
        await expect(page.locator("body")).not.toContainText(userANotificationTitle);
        await expect(page.locator("body")).not.toContainText(requestNumber);
    }
    finally
    {
        await db.Close();
    }
});
