import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createTestDatabase } from "../apps/api/tests/helpers/testDatabase";
import { managementFixture } from "../apps/api/tests/helpers/reviewerManagementFixture";
import { apiUrl } from "./helpers/environment";
import { approvalTaskSchema, bulkDecisionResultSchema, delegationSchema, loginResponseSchema } from "@workflow/contracts";

test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });
async function login(page: Page, email: string, password: string)
{
    await page.goto("/auth/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("link", { name: "My Reviews", exact: true }).or(page.getByRole("link", { name: "Escalations", exact: true }))).toBeVisible();
}
function bangkokInput(instant: number): string
{
    return new Date(instant + 7 * 3_600_000).toISOString().slice(0, 16);
}
async function createGrant(page: Page, delegateName: string)
{
    await page.getByRole("button", { name: "Create delegation", exact: true }).click();
    const form = page.getByRole("dialog", { name: "Create delegation" });
    await form.getByRole("button", { name: "Choose reviewer", exact: true }).click();
    const picker = page.getByRole("dialog", { name: "Choose reviewer" });
    await picker.getByLabel("Search reviewers").fill(delegateName);
    await picker.getByRole("button", { name: `Select ${delegateName}`, exact: true }).click();
    await form.getByLabel("Starts at (Bangkok)").fill(bangkokInput(Date.now() - 60_000));
    await form.getByLabel("Ends at (Bangkok)").fill(bangkokInput(Date.now() + 3_600_000));
    const response = page.waitForResponse((result) => result.url().endsWith("/api/v1/delegations") && result.request().method() === "POST");
    await form.getByRole("button", { name: "Create delegation", exact: true }).click();
    const accepted = await response;
    expect(accepted.status()).toBe(201);
    return delegationSchema.parse(await accepted.json());
}

test("E2E-07 persisted delegation/revoke, routing-only reassignment and stale original reviewer", async ({ browser, page }, testInfo) =>
{
    const db = createTestDatabase(), password = `Test-${randomUUID()}-aA1!`;
    const contexts = [];
    try
    {
        const item = await managementFixture(db.connection, { password });
        const request = await item.submit(), slotId = request.currentApprovers[0]!.slotId;
        await login(page, item.original.email, password);
        await page.goto("/delegations");
        const delegation = await createGrant(page, item.delegate.displayName);
        expect(delegation.scope.taskIds).toEqual([]);
        const delegateContext = await browser.newContext(); contexts.push(delegateContext);
        const delegate = await delegateContext.newPage();
        await login(delegate, item.delegate.email, password);
        await delegate.goto(`/reviews?search=${encodeURIComponent(request.requestNumber!)}`);
        await expect(delegate.getByRole("row").filter({ hasText: request.requestNumber! })).toBeVisible();
        await page.getByRole("button", { name: "Revoke delegation", exact: true }).click();
        await page.getByRole("button", { name: "Confirm revoke", exact: true }).click();
        await expect(page.getByRole("cell", { name: "Revoked", exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Filters" }).click();
        const filters = page.getByRole("dialog", { name: "Advanced filters" });
        await filters.getByLabel("Status").selectOption("REVOKED");
        const filtered = page.waitForResponse((result) => result.url().endsWith("/delegations/search") &&
            result.request().postDataJSON().search.some((filter: { value: string }) => filter.value === "REVOKED"));
        await filters.getByRole("button", { name: "Apply filters" }).click();
        expect((await filtered).status()).toBe(200);
        await expect(page.getByLabel("Rows per page")).toHaveValue("20");
        await page.getByRole("button", { name: "Remove Revoked" }).click();
        await expect(page).not.toHaveURL(/status=/);
        await delegate.reload();
        await expect(delegate.getByText("No reviews match your filters.")).toBeVisible();
        await createGrant(page, item.delegate.displayName);
        await page.goto(`/reviews/${slotId}`);
        await page.getByRole("button", { name: "Approve", exact: true }).click();
        const adminContext = await browser.newContext(); contexts.push(adminContext);
        const admin = await adminContext.newPage();
        await login(admin, item.admin.email, password);
        const confidentialReads: string[] = [];
        admin.on("request", (sent) =>
{
 if (sent.method() === "GET" && sent.url().includes(`/requests/${request.id}`)) confidentialReads.push(sent.url());
});
        await admin.goto(`/admin/escalations?status=ACTIONABLE&search=${encodeURIComponent(request.requestNumber!)}`);
        await admin.getByRole("button", { name: "Reassign reviewer", exact: true }).click();
        const dialog = admin.getByRole("dialog", { name: "Reassign reviewer" });
        const preserved = await dialog.getByText(/\(Bangkok\)|Not started/).first().textContent();
        await dialog.getByRole("button", { name: "Choose reviewer", exact: true }).click();
        const picker = admin.getByRole("dialog", { name: "Choose reviewer" });
        await picker.getByLabel("Search reviewers").fill(item.replacement.displayName);
        await picker.getByRole("button", { name: `Select ${item.replacement.displayName}`, exact: true }).click();
        await dialog.getByLabel("Reason (required)").fill("Reviewer absence; retain original deadline");
        const response = admin.waitForResponse((result) => result.url().endsWith(`/approval-tasks/${slotId}/reassign`));
        await dialog.getByRole("button", { name: "Confirm reassignment", exact: true }).click();
        const accepted = await response;
        expect(accepted.status()).toBe(200);
        const task = approvalTaskSchema.parse(await accepted.json());
        expect(task.id).toBe(slotId); expect(task.version).toBe(1);
        expect(preserved).toBeTruthy();
        await expect(admin.getByRole("row").filter({ hasText: request.requestNumber! })).toContainText(item.replacement.displayName);
        expect(confidentialReads).toEqual([]);
        const oldVote = page.waitForResponse((result) => result.url().endsWith(`/approval-tasks/${slotId}/decisions`));
        await page.getByRole("button", { name: "Confirm approval", exact: true }).click();
        expect((await oldVote).status()).toBe(409);
        await delegate.reload();
        await expect(delegate.getByText("No reviews match your filters.")).toBeVisible();
        await admin.setViewportSize({ width: 390, height: 844 });
        expect(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await admin.screenshot({ path: testInfo.outputPath("routing-mobile.png"), fullPage: true });
    }
    finally
    {
        for (const context of contexts) await context.close();
        await db.Close();
    }
});

test("E2E-09 actual mixed bulk outcome, stable batch replay and refreshed failure selection", async ({ page, request: http }, testInfo) =>
{
    const db = createTestDatabase(), password = `Test-${randomUUID()}-aA1!`;
    try
    {
        const item = await managementFixture(db.connection, { password }), first = await item.submit(), second = await item.submit();
        await login(page, item.original.email, password);
        await page.goto("/reviews");
        const firstRow = page.getByRole("row").filter({ hasText: first.requestNumber! }), secondRow = page.getByRole("row").filter({ hasText: second.requestNumber! });
        await firstRow.getByRole("checkbox").check(); await secondRow.getByRole("checkbox").check();
        await page.getByRole("button", { name: "Approve selected", exact: true }).click();
        await expect(page.getByText("Approve 2 selected tasks?")).toBeVisible();
        const loginResult = await http.post(`${apiUrl.origin}/api/v1/auth/login`, { headers: { origin: new URL(page.url()).origin }, data: { email: item.admin.email, password } });
        const admin = loginResponseSchema.parse(await loginResult.json());
        const reassign = await http.post(`${apiUrl.origin}/api/v1/approval-tasks/${second.currentApprovers[0]!.slotId}/reassign`, { headers: { authorization: `Bearer ${admin.accessToken}`, "Idempotency-Key": randomUUID() }, data: { reviewerId: item.replacement.id, reason: "Changed after selection", expectedVersion: 0 } });
        expect(reassign.status()).toBe(200);
        const response = page.waitForResponse((result) => result.url().endsWith("/approval-tasks/bulk-decisions"));
        await page.getByRole("button", { name: "Confirm bulk approval", exact: true }).click();
        const accepted = await response;
        expect(accepted.status()).toBe(200);
        const result = bulkDecisionResultSchema.parse(await accepted.json());
        expect(result).toMatchObject({ succeeded: 1, failed: 1 });
        await expect(page.getByRole("region", { name: "Bulk approval results" })).toContainText("1 approved; 1 failed");
        await expect(page.getByRole("region", { name: "Bulk approval results" })).toContainText("APPROVAL_TASK_STALE");
        const sent = accepted.request();
        const replay = await http.post(sent.url(), { headers: { authorization: sent.headers().authorization!, "Idempotency-Key": sent.headers()["idempotency-key"]! }, data: sent.postDataJSON() });
        expect(await replay.json()).toEqual(result);
        await page.getByRole("button", { name: "Refresh failed tasks for retry", exact: true }).click();
        await expect(page.getByText("0 selected · maximum 25")).toBeVisible();
        await expect(page.getByRole("button", { name: "Approve selected", exact: true })).toBeDisabled();
        await page.screenshot({ path: testInfo.outputPath("bulk-partial-results.png"), fullPage: true });
    }
    finally
    {
        await db.Close();
    }
});

test("Issue14 authenticated surfaces expose no business payload in public SSR", async ({ request }) =>
{
    for (const path of ["/delegations", "/admin/escalations", "/reviews"])
    {
        const response = await request.get(path);
        expect(response.status()).toBe(200);
        const html = await response.text();
        expect(html).not.toContain("Confidential routing test");
        expect(html).not.toContain("originalReviewerId");
        expect(html).not.toContain("delegateUserId");
    }
});
