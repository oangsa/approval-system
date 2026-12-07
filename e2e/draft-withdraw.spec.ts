import { expect, test, type Locator, type Page } from "@playwright/test";
import { requestDetailSchema } from "@workflow/contracts";
import { apiUrl } from "./helpers/environment";

async function respondToConfirmation(page: Page, trigger: Locator, action: "accept" | "dismiss")
{
    // A click can finish before a React effect opens the confirmation.
    await Promise.all([
        page.waitForEvent("dialog").then(async (dialog) =>
        {
            expect(dialog.type()).toBe("confirm");
            await dialog[action]();
        }),
        trigger.click(),
    ]);
}

async function login(page: Page, email = "requester-a@example.test")
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill("Test-password-42!");
    const response = page.waitForResponse((value) => value.url().endsWith("/auth/login") && value.request().method() === "POST");
    await page.getByRole("button", { name: "Sign in" }).click();
    const body = await (await response).json() as { accessToken: string };
    await expect(page).toHaveURL(/\/dashboard$/);
    return body.accessToken;
}

async function createPending(page: Page, token: string, title: string)
{
    const headers = { authorization: `Bearer ${token}`, "Idempotency-Key": crypto.randomUUID() };
    const typeResponse = await page.request.post(`${apiUrl.origin}/api/v1/request-types/search`, { headers, data: {} });
    const types = await typeResponse.json() as { id: string; versionId: string; code: string }[];
    const type = types.find((item) => item.code === "GENERAL") ?? types[0]!;
    const create = await page.request.post(`${apiUrl.origin}/api/v1/requests`, { headers, data: { typeId: type.id, formDefinitionVersionId: type.versionId, title, justification: "Synthetic withdrawal browser check", fields: { category: "OPERATIONS" } } });
    expect(create.status()).toBe(201);
    const draft = requestDetailSchema.parse(await create.json());
    const submittedResponse = await page.request.post(`${apiUrl.origin}/api/v1/requests/${draft.id}/submit`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { expectedVersion: 0 } });
    expect(submittedResponse.status()).toBe(200);
    const submitted = requestDetailSchema.parse(await submittedResponse.json());
    return submitted;
}

test("DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry", async ({ page, request }, testInfo) =>
{
    await login(page);
    await page.goto("/requests/new");
    await expect(page.getByRole("button", { name: "Save Draft" })).toBeDisabled();
    await expect(page.getByText("Select a request type to enable Save Draft.")).toBeVisible();
    await page.getByLabel("Request type (required)").selectOption({ label: "General request" });
    const created = page.waitForResponse((response) => /\/api\/v1\/requests$/.test(response.url()) && response.request().method() === "POST");
    await page.getByRole("button", { name: "Save Draft" }).click();
    const draft = requestDetailSchema.parse(await (await created).json());
    expect(draft).toMatchObject({ status: "DRAFT", requestNumber: null, submittedRevision: null, currentCycleId: null, currentApprovers: [] });
    await page.getByRole("link", { name: "Resume saved draft" }).click();
    await expect(page).toHaveURL(new RegExp(`/requests/${draft.id}/edit$`));
    await page.reload();
    await expect(page.getByRole("heading", { name: "Edit draft" })).toBeVisible();
    const title = `Draft browser ${Date.now()}`;
    await page.getByLabel("Title (required)", { exact: true }).fill(title);
    const keys: string[] = [];
    await page.route("**/requests/*/draft", async (route) =>
    {
        keys.push(route.request().headers()["idempotency-key"]!);
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        if (keys.length === 1) await route.abort("failed");
        else await route.fulfill({ response });
    });
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("alert")).toContainText("The request could not be completed. Your inputs are preserved.");
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(title);
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    await page.reload();
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(title);
    await expect(page.getByLabel("Justification (required)")).toHaveValue("");
    await page.getByLabel("Justification (required)").fill("Complete basic information for navigation");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.unroute("**/requests/*/draft");
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
    await page.getByLabel("Category", { exact: false }).selectOption("OPERATIONS");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
    await page.getByRole("button", { name: /Basic Information/ }).click();
    await page.getByLabel("Title (required)", { exact: true }).fill(`${title} unsaved`);
    await respondToConfirmation(page, page.getByRole("link", { name: "My Requests", exact: true }), "dismiss");
    await expect(page).toHaveURL(new RegExp(`/requests/${draft.id}/edit$`));
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(`${title} unsaved`);
    await respondToConfirmation(page, page.getByRole("link", { name: "My Requests", exact: true }), "accept");
    await page.getByRole("textbox", { name: "Search", exact: true }).fill(title);
    const row = page.getByRole("row").filter({ hasText: title });
    await row.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(title);
    const ssr = await request.get(`/requests/${draft.id}/edit`);
    expect(await ssr.text()).not.toContain(title);
    await page.screenshot({ path: testInfo.outputPath("resumed-draft.png"), fullPage: true });
});

test("E2E-06 optional withdrawal confirmation, lost-response replay, stale reviewer and refreshed queue", async ({ page, browser }, testInfo) =>
{
    const token = await login(page);
    const title = `Withdrawal browser ${Date.now()}`;
    const submitted = await createPending(page, token, title);
    const draft = submitted;
    const reviewerContext = await browser.newContext();
    try
    {
        const reviewer = await reviewerContext.newPage();
        await login(reviewer, "reviewer@example.test");
        await reviewer.goto(`/reviews/${submitted.currentApprovers[0]!.slotId}`);
        await reviewer.getByRole("button", { name: "Approve", exact: true }).click();
        await page.goto(`/requests/${draft.id}`);
        await page.getByRole("button", { name: "Withdraw", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Withdraw request?" });
        await expect(dialog.getByLabel("Reason (optional)")).toBeFocused();
        await expect(dialog.getByRole("button", { name: "Confirm withdrawal" })).toBeEnabled();
        await page.keyboard.press("Escape");
        await expect(dialog).not.toBeVisible();
        await expect(page.getByRole("button", { name: "Withdraw", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
        const keys: string[] = [];
        await page.route("**/requests/*/withdraw", async (route) =>
        {
            keys.push(route.request().headers()["idempotency-key"]!);
            const response = await route.fetch();
            expect(response.status()).toBe(200);
            if (keys.length === 1) await route.abort("failed");
            else await route.fulfill({ response });
        });
        await dialog.getByRole("button", { name: "Confirm withdrawal" }).click();
        await expect(dialog.getByRole("alert")).toContainText("Withdrawal failed. Retry the unchanged action safely; your reason is preserved.");
        await dialog.getByRole("button", { name: "Confirm withdrawal" }).click();
        await expect(page.getByText("Withdrawn", { exact: true })).toBeVisible();
        expect(keys).toHaveLength(2);
        expect(keys[0]).toBe(keys[1]);
        await expect(page.getByRole("button", { name: "Withdraw", exact: true })).not.toBeVisible();
        await expect(page.getByText("Withdrawn", { exact: true })).toBeFocused();
        await reviewer.getByRole("button", { name: "Confirm approval" }).click();
        await expect(reviewer.getByRole("dialog")).not.toBeVisible();
        await expect(reviewer.getByRole("button", { name: "Reload task" })).toBeVisible();
        await reviewer.getByRole("button", { name: "Reload task" }).click();
        await expect(reviewer.getByRole("alert")).toContainText("unavailable");
        await reviewer.goto("/reviews");
        await reviewer.getByLabel("Search requests", { exact: true }).fill(title);
        await reviewer.getByRole("button", { name: "Search", exact: true }).click();
        await expect(reviewer.getByRole("row").filter({ hasText: title })).toHaveCount(0);
        await page.reload();
        await expect(page.getByText("Withdrawn", { exact: true })).toBeVisible();
        await page.getByRole("tab", { name: "History", exact: true }).click();
        await expect(page.getByRole("tabpanel", { name: "History" })).toContainText("Request withdrawn");
        await page.screenshot({ path: testInfo.outputPath("withdrawn-history.png"), fullPage: true });
    }
    finally
    {
        await reviewerContext.close();
    }
});

test("mobile list withdrawal retains optional reason in history and refreshes applied pending filter", async ({ page }, testInfo) =>
{
    const token = await login(page);
    const title = `List withdrawal ${Date.now()}`;
    const submitted = await createPending(page, token, title);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/requests?status=PENDING&search=${encodeURIComponent(title)}`);
    await page.getByRole("button", { name: "Withdraw", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Withdraw request?" });
    await dialog.getByLabel("Reason (optional)").fill("No longer needed by the team");
    await dialog.getByRole("button", { name: "Confirm withdrawal" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText("No requests match your filters.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Search", exact: true })).toBeFocused();
    await page.goto(`/requests/${submitted.id}?tab=history`);
    await expect(page.getByRole("tabpanel", { name: "History" })).toContainText("No longer needed by the team");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("mobile-withdrawal-history.png"), fullPage: true });
});

test("review: concurrent draft edit recovers through confirmed reload and saves current version", async ({ page }) =>
{
    const token = await login(page);
    await page.goto("/requests/new");
    await page.getByLabel("Request type (required)").selectOption({ label: "General request" });
    const created = page.waitForResponse((response) => /\/api\/v1\/requests$/.test(response.url()) && response.request().method() === "POST");
    await page.getByRole("button", { name: "Save Draft" }).click();
    const draft = requestDetailSchema.parse(await (await created).json());
    await page.getByRole("link", { name: "Resume saved draft" }).click();
    await page.getByLabel("Title (required)", { exact: true }).fill("Unsaved local edit");
    const peer = await page.request.patch(`${apiUrl.origin}/api/v1/requests/${draft.id}/draft`, { headers: { authorization: `Bearer ${token}` }, data: { expectedVersion: draft.version, title: "Concurrent saved edit" } });
    expect(peer.status()).toBe(200);
    await page.getByRole("button", { name: "Save Draft" }).click();
    const reload = page.getByRole("button", { name: "Reload saved draft" });
    await expect(reload).toBeVisible();
    await respondToConfirmation(page, reload, "dismiss");
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue("Unsaved local edit");
    await respondToConfirmation(page, reload, "accept");
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue("Concurrent saved edit");
    await page.getByLabel("Title (required)", { exact: true }).fill("Saved after conflict review");
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
    await page.reload();
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue("Saved after conflict review");
});

test("review: Escape after withdrawal conflict reload refreshes terminal owner detail", async ({ page }) =>
{
    const token = await login(page);
    const submitted = await createPending(page, token, `Conflict withdrawal ${Date.now()}`);
    await page.goto(`/requests/${submitted.id}`);
    await page.getByRole("button", { name: "Withdraw", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Withdraw request?" });
    await dialog.getByLabel("Reason (optional)").fill("Retained during reload");
    const peer = await page.request.post(`${apiUrl.origin}/api/v1/requests/${submitted.id}/withdraw`, { headers: { authorization: `Bearer ${token}`, "Idempotency-Key": crypto.randomUUID() }, data: { expectedVersion: submitted.version } });
    expect(peer.status()).toBe(200);
    await dialog.getByRole("button", { name: "Confirm withdrawal" }).click();
    await dialog.getByRole("button", { name: "Reload request" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Current server status: Withdrawn");
    await expect(dialog.getByLabel("Reason (optional)")).toHaveValue("Retained during reload");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText("Withdrawn", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Withdraw", exact: true })).not.toBeVisible();
    await expect(page.getByText("Withdrawn", { exact: true })).toBeFocused();
});

test("B02 type change creates a new edit resource, preserves original, and resumes new draft after reload", async ({ page }) =>
{
    const { createTestDatabase } = await import("../apps/api/tests/helpers/testDatabase");
    const { requestTypes, requestTypeVersions } = await import("../apps/api/src/Infrastructures/Database/schema");
    const { seededDefinition } = await import("../apps/api/src/Infrastructures/Database/seedRequests");
    const { eq } = await import("drizzle-orm");
    const database = createTestDatabase();
    const otherTypeId = crypto.randomUUID(), otherVersionId = crypto.randomUUID();
    try
    {
        await database.connection.transaction(async (tx) =>
        {
            const definition = { ...seededDefinition, id: otherTypeId, versionId: otherVersionId, code: `B02-${otherTypeId}`, name: { en: "B02 alternate type" } };
            await tx.insert(requestTypes).values({ id: otherTypeId, code: definition.code });
            await tx.insert(requestTypeVersions).values({ id: otherVersionId, typeId: otherTypeId, versionNumber: 1, definition });
            await tx.update(requestTypes).set({ publishedVersionId: otherVersionId }).where(eq(requestTypes.id, otherTypeId));
        });
    }
    finally
    {
        await database.Close();
    }
    const token = await login(page);
    const headers = { authorization: `Bearer ${token}` };
    const typeResponse = await page.request.post(`${apiUrl.origin}/api/v1/request-types/search`, { headers, data: {} });
    const types = await typeResponse.json() as { id: string; versionId: string; code: string }[];
    const original = types.find((item) => item.code === "GENERAL")!;
    const other = types.find((item) => item.id === otherTypeId)!;
    expect(other).toBeDefined();
    const response = await page.request.post(`${apiUrl.origin}/api/v1/requests`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { typeId: original.id, formDefinitionVersionId: original.versionId, title: "Original draft retained" } });
    const draftA = requestDetailSchema.parse(await response.json());
    await page.goto(`/requests/${draftA.id}/edit`);
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draftA.title);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    const selection = page.getByLabel("Request type (required)");
    await Promise.all([page.waitForEvent("dialog").then((dialog) => dialog.dismiss()), selection.selectOption(other.id)]);
    await expect(selection).toHaveValue(original.id);
    await expect(page).toHaveURL(new RegExp(`/requests/${draftA.id}/edit$`));
    await Promise.all([page.waitForEvent("dialog").then((dialog) => dialog.accept()), selection.selectOption(other.id)]);
    let creations = 0;
    page.on("request", (request) =>
    {
        if (/\/api\/v1\/requests$/.test(request.url()) && request.method() === "POST") creations++;
    });
    const created = page.waitForResponse((value) => /\/api\/v1\/requests$/.test(value.url()) && value.request().method() === "POST");
    await page.getByRole("button", { name: "Save Draft" }).click();
    const draftB = requestDetailSchema.parse(await (await created).json());
    expect(draftB.id).not.toBe(draftA.id);
    expect(draftB.typeId).toBe(other.id);
    await expect(page).toHaveURL(new RegExp(`/requests/${draftB.id}/edit$`));
    await expect(page.getByRole("heading", { name: "Request Type", exact: true })).toBeVisible();
    await expect(selection).toHaveValue(other.id);
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
    expect(creations).toBe(1);
    await page.reload();
    await expect(selection).toHaveValue(other.id);
    await expect(page).toHaveURL(new RegExp(`/requests/${draftB.id}/edit$`));
    const retained = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draftA.id}`, { headers });
    expect(requestDetailSchema.parse(await retained.json())).toEqual(draftA);
    const resumed = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draftB.id}`, { headers });
    expect(requestDetailSchema.parse(await resumed.json())).toEqual(draftB);
});

test("B03 unchanged save reads server state, rejects peer edits and submission without false success", async ({ page }) =>
{
    const token = await login(page);
    const headers = { authorization: `Bearer ${token}` };
    const types = await (await page.request.post(`${apiUrl.origin}/api/v1/request-types/search`, { headers, data: {} })).json() as { id: string; versionId: string; code: string }[];
    const type = types.find((item) => item.code === "GENERAL")!;
    const created = await page.request.post(`${apiUrl.origin}/api/v1/requests`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { typeId: type.id, formDefinitionVersionId: type.versionId, title: "Unchanged save", justification: "Concurrent browser check", fields: { category: "OPERATIONS" } } });
    const draft = requestDetailSchema.parse(await created.json());
    await page.goto(`/requests/${draft.id}/edit`);
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
    const unchanged = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers });
    expect(requestDetailSchema.parse(await unchanged.json())).toEqual(draft);
    const changed = await page.request.patch(`${apiUrl.origin}/api/v1/requests/${draft.id}/draft`, { headers, data: { expectedVersion: draft.version, title: "Peer edit" } });
    const peer = requestDetailSchema.parse(await changed.json());
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("alert")).toContainText("has changed");
    await expect(page.getByText(/Draft saved/)).not.toBeVisible();
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
    await respondToConfirmation(page, page.getByRole("button", { name: "Reload saved draft" }), "accept");
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(peer.title);
    const submitted = await page.request.post(`${apiUrl.origin}/api/v1/requests/${draft.id}/submit`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { expectedVersion: peer.version } });
    expect(submitted.status()).toBe(200);
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByRole("alert")).toContainText("This action is not allowed for the current request status.");
    await expect(page.getByText(/Draft saved/)).not.toBeVisible();
    await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(peer.title);
    await expect(page.getByRole("button", { name: "Save Draft" })).toBeDisabled();
});

test("B03 unchanged save rechecks revoked editing permission without a success message or mutation", async ({ page }) =>
{
    const { createTestDatabase } = await import("../apps/api/tests/helpers/testDatabase");
    const { users, userRoles, requestAuditEvents } = await import("../apps/api/src/Infrastructures/Database/schema");
    const { and, eq } = await import("drizzle-orm");
    const database = createTestDatabase();
    try
    {
        const accountId = crypto.randomUUID();
        const email = `${accountId}@example.test`;
        const template = (await database.connection.select().from(users).where(eq(users.email, "requester-a@example.test")))[0]!;
        await database.connection.insert(users).values({ id: accountId, email, displayName: "Permission regression", passwordHash: template.passwordHash });
        await database.connection.insert(userRoles).values([{ userId: accountId, roleCode: "REQUESTER" }, { userId: accountId, roleCode: "REVIEWER" }]);
        const token = await login(page, email);
        const headers = { authorization: `Bearer ${token}` };
        const types = await (await page.request.post(`${apiUrl.origin}/api/v1/request-types/search`, { headers, data: {} })).json() as { id: string; versionId: string; code: string }[];
        const type = types.find((item) => item.code === "GENERAL")!;
        const created = await page.request.post(`${apiUrl.origin}/api/v1/requests`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { typeId: type.id, formDefinitionVersionId: type.versionId, title: "Permission revoked" } });
        const draft = requestDetailSchema.parse(await created.json());
        await page.goto(`/requests/${draft.id}/edit`);
        await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
        await page.getByRole("button", { name: "Save Draft" }).click();
        await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
        const audit = await database.connection.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, draft.id));
        await database.connection.delete(userRoles).where(and(eq(userRoles.userId, accountId), eq(userRoles.roleCode, "REQUESTER")));
        await page.getByRole("button", { name: "Save Draft" }).click();
        await expect(page.getByRole("alert")).toContainText("You do not have access");
        await expect(page.getByText(/Draft saved/)).not.toBeVisible();
        await expect(page.getByLabel("Title (required)", { exact: true })).not.toBeVisible();
        const current = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers });
        expect(requestDetailSchema.parse(await current.json())).toEqual({ ...draft, requester: { ...draft.requester, roles: ["REVIEWER"] }, availableActions: [] });
        expect(await database.connection.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, draft.id))).toEqual(audit);
    }
    finally
    {
        await database.Close();
    }
});

test("B04 confirmed form migration clears obsolete review items and persists through browser reload", async ({ page }) =>
{
    const { createTestDatabase } = await import("../apps/api/tests/helpers/testDatabase");
    const { requestTypes, requestTypeVersions } = await import("../apps/api/src/Infrastructures/Database/schema");
    const { seededDefinition } = await import("../apps/api/src/Infrastructures/Database/seedRequests");
    const { eq } = await import("drizzle-orm");
    const database = createTestDatabase();
    try
    {
        const token = await login(page);
        const headers = { authorization: `Bearer ${token}` };
        const typeId = crypto.randomUUID(), versionId = crypto.randomUUID(), nextId = crypto.randomUUID();
        const original = { ...seededDefinition, id: typeId, versionId, code: `B04-${typeId}`, name: { en: "B04 version migration" }, monetary: true, supportsLineItems: true };
        await database.connection.insert(requestTypes).values({ id: typeId, code: original.code });
        await database.connection.insert(requestTypeVersions).values({ id: versionId, typeId, versionNumber: 1, definition: original });
        await database.connection.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, typeId));
        const created = await page.request.post(`${apiUrl.origin}/api/v1/requests`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { typeId, formDefinitionVersionId: versionId, title: "B04 retained title", justification: "Retain compatible content", priority: "HIGH", fields: { category: "OPERATIONS" }, lineItems: [{ description: "B04 obsolete part", quantity: "2", unitAmount: "5.00" }] } });
        expect(created.status()).toBe(201);
        const draft = requestDetailSchema.parse(await created.json());
        await database.connection.insert(requestTypeVersions).values({ id: nextId, typeId, versionNumber: 2, definition: { ...original, versionId: nextId, versionNumber: 2, monetary: false, supportsLineItems: false } });
        await database.connection.update(requestTypes).set({ publishedVersionId: nextId }).where(eq(requestTypes.id, typeId));
        await page.goto(`/requests/${draft.id}/edit`);
        await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
        for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect(page.getByText("B04 obsolete part", { exact: true })).toBeVisible();
        await expect(page.getByText("Total: THB 10.00")).toBeVisible();
        await page.getByRole("button", { name: "Submit request", exact: true }).click();
        await page.getByRole("button", { name: "Confirm submission", exact: true }).click();
        const review = page.getByRole("button", { name: "Review updated form" });
        await expect(review).toBeVisible();
        await respondToConfirmation(page, review, "dismiss");
        await expect(page.getByText("B04 obsolete part", { exact: true })).toBeVisible();
        await expect(page.getByText("Total: THB 10.00")).toBeVisible();
        const untouched = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers });
        expect(requestDetailSchema.parse(await untouched.json())).toEqual(draft);
        await respondToConfirmation(page, review, "accept");
        await expect(page.getByLabel("Category", { exact: false })).toHaveValue("OPERATIONS");
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Review & Submit", exact: true })).toBeVisible();
        await expect(page.getByText("B04 obsolete part", { exact: true })).not.toBeVisible();
        await expect(page.getByText(/Total:/)).not.toBeVisible();
        await expect(page.getByText(draft.title, { exact: true })).toBeVisible();
        await expect(page.getByText(draft.justification, { exact: true })).toBeVisible();
        const patch = page.waitForResponse((response) => response.url().endsWith(`/requests/${draft.id}/draft`) && response.request().method() === "PATCH");
        await page.getByRole("button", { name: "Save Draft" }).click();
        const savedResponse = await patch;
        expect(savedResponse.request().postDataJSON()).toMatchObject({ expectedVersion: 0, formDefinitionVersionId: nextId, lineItems: [] });
        expect(savedResponse.status()).toBe(200);
        const saved = requestDetailSchema.parse(await savedResponse.json());
        expect(saved).toMatchObject({ title: draft.title, justification: draft.justification, priority: "HIGH", status: "DRAFT", requestNumber: null, workingRevision: { formDefinitionVersionId: nextId, amount: null, currency: null, fields: draft.workingRevision!.fields, lineItems: [] } });
        await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
        await page.reload();
        await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect(page.getByLabel("Category", { exact: false })).toHaveValue("OPERATIONS");
        await page.getByRole("button", { name: "Next", exact: true }).click();
        let release!: () => void;
        let captured!: (status: number) => void;
        const held = new Promise<void>((resolve) =>
        {
            release = resolve;
        });
        const received = new Promise<number>((resolve) =>
        {
            captured = resolve;
        });
        const attachmentUrl = `${apiUrl.origin}/api/v1/requests/${draft.id}/attachments?pageNumber=1&pageSize=100&revisionId=${saved.workingRevision!.id}`;
        await page.route(attachmentUrl, async (route) =>
        {
            if (route.request().method() !== "GET" || new URL(route.request().url()).pathname !== `/api/v1/requests/${draft.id}/attachments`)
            {
                await route.continue();
                return;
            }
            const response = await route.fetch();
            captured(response.status());
            await held;
            await route.fulfill({ response });
        }, { times: 1 });
        try
        {
            await page.getByRole("button", { name: "Next", exact: true }).click();
            expect(await received).toBe(200);
            await expect(page.getByRole("status").filter({ hasText: "Refreshing working attachments" })).toBeVisible();
            await expect(page.locator("#review-attachments-hint")).toBeVisible();
            await expect(page.getByText("B04 obsolete part", { exact: true })).not.toBeVisible();
            await expect(page.getByText(/Total:/)).not.toBeVisible();
            await page.getByRole("button", { name: "Save Draft" }).click();
            await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
            await expect(page.getByRole("status").filter({ hasText: "Refreshing working attachments" })).toBeVisible();
        }
        finally
        {
            release();
        }
        await expect(page.getByRole("status").filter({ hasText: "Refreshing working attachments" })).not.toBeVisible();
        const persisted = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers });
        expect(requestDetailSchema.parse(await persisted.json())).toEqual(saved);
    }
    finally
    {
        await database.Close();
    }
});

test("B05 unchanged save with reordered jsonb keys triggers GET without PATCH or new audit entry", async ({ page }) =>
{
    const { createTestDatabase } = await import("../apps/api/tests/helpers/testDatabase");
    const { requestAuditEvents } = await import("../apps/api/src/Infrastructures/Database/schema");
    const { eq } = await import("drizzle-orm");
    const database = createTestDatabase();
    try
    {
        const token = await login(page);
        const headers = { authorization: `Bearer ${token}` };
        const types = await (await page.request.post(`${apiUrl.origin}/api/v1/request-types/search`, { headers, data: {} })).json() as { id: string; versionId: string; code: string }[];
        const type = types.find((item) => item.code === "GENERAL")!;
        const created = await page.request.post(`${apiUrl.origin}/api/v1/requests`, {
            headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
            data: { typeId: type.id, formDefinitionVersionId: type.versionId, title: `B05 key order ${Date.now()}`, fields: { category: "OTHER", reason: "Key order check" } },
        });
        expect(created.status()).toBe(201);
        const draft = requestDetailSchema.parse(await created.json());
        expect(Object.keys(draft.workingRevision!.fields)).toEqual(["reason", "category"]);
        const initialAudit = await database.connection.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, draft.id));
        await page.goto(`/requests/${draft.id}/edit`);
        await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
        let getCount = 0;
        let patchCount = 0;
        page.on("request", (request) =>
        {
            const pathname = new URL(request.url()).pathname;
            if (request.method() === "GET" && pathname === `/api/v1/requests/${draft.id}`) getCount++;
            if (request.method() === "PATCH" && pathname === `/api/v1/requests/${draft.id}/draft`) patchCount++;
        });
        await page.getByRole("button", { name: "Save Draft" }).click();
        await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toContainText("Draft saved");
        expect(getCount).toBe(1);
        expect(patchCount).toBe(0);
        const current = await page.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers });
        expect(requestDetailSchema.parse(await current.json())).toEqual(draft);
        expect(await database.connection.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, draft.id))).toEqual(initialAudit);
    }
    finally
    {
        await database.Close();
    }
});

test("B06 canonical bracket-form lineItems[0].quantity path focuses the affected wizard input", async ({ page }) =>
{
    const { createTestDatabase } = await import("../apps/api/tests/helpers/testDatabase");
    const { requestTypes, requestTypeVersions } = await import("../apps/api/src/Infrastructures/Database/schema");
    const { seededDefinition } = await import("../apps/api/src/Infrastructures/Database/seedRequests");
    const { eq } = await import("drizzle-orm");
    const database = createTestDatabase();
    try
    {
        const token = await login(page);
        const headers = { authorization: `Bearer ${token}` };
        const typeId = crypto.randomUUID(), versionId = crypto.randomUUID();
        const itemType = { ...seededDefinition, id: typeId, versionId, code: `B06-${typeId}`, name: { en: "B06 item type" }, monetary: true, supportsLineItems: true };
        await database.connection.insert(requestTypes).values({ id: typeId, code: itemType.code });
        await database.connection.insert(requestTypeVersions).values({ id: versionId, typeId, versionNumber: 1, definition: itemType });
        await database.connection.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, typeId));

        const invalidCreate = await page.request.post(`${apiUrl.origin}/api/v1/requests`, {
            headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
            data: { typeId, formDefinitionVersionId: versionId, lineItems: [{ description: "Part", quantity: "invalid", unitAmount: "1.00" }] },
        });
        expect(invalidCreate.status()).toBe(422);
        expect(await invalidCreate.json()).toMatchObject({
            code: "VALIDATION_ERROR",
            details: expect.arrayContaining([expect.objectContaining({ field: "lineItems[0].quantity" })]),
        });

        const created = await page.request.post(`${apiUrl.origin}/api/v1/requests`, {
            headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
            data: { typeId, formDefinitionVersionId: versionId, title: "B06 line item", justification: "Focus check", fields: { category: "OPERATIONS" }, lineItems: [{ description: "Part", quantity: "1", unitAmount: "10.00" }] },
        });
        expect(created.status()).toBe(201);
        const draft = requestDetailSchema.parse(await created.json());

        await page.goto(`/requests/${draft.id}/edit`);
        await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(draft.title);
        for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.getByLabel("Quantity (item 1)").fill("9999999999999999");
        await page.getByLabel("Unit amount (item 1)").fill("100.00");
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Basic Information", exact: true })).toBeVisible();

        const patchResponse = page.waitForResponse((response) => response.url().endsWith(`/requests/${draft.id}/draft`) && response.request().method() === "PATCH");
        await page.getByRole("button", { name: "Save Draft" }).click();
        const failed = await patchResponse;
        expect(failed.status()).toBe(422);
        expect(await failed.json()).toMatchObject({
            code: "VALIDATION_ERROR",
            details: expect.arrayContaining([expect.objectContaining({ field: "lineItems[0].quantity" })]),
        });
        await expect(page.getByRole("heading", { name: "Items & Attachments", exact: true })).toBeVisible();
        const quantity = page.getByLabel("Quantity (item 1)");
        await expect(quantity).toBeFocused();
        await expect(quantity).toHaveAttribute("aria-invalid", "true");
    }
    finally
    {
        await database.Close();
    }
});

test("B07 desktop list withdrawal restores trigger on Escape and focuses search input when Withdraw disappears", async ({ page }) =>
{
    const token = await login(page);
    const title = `Desktop list focus ${Date.now()}`;
    await createPending(page, token, title);
    await page.goto(`/requests?search=${encodeURIComponent(title)}`);
    const withdraw = page.getByRole("button", { name: "Withdraw", exact: true });
    await expect(withdraw).toBeVisible();
    await withdraw.click();
    const dialog = page.getByRole("dialog", { name: "Withdraw request?" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(withdraw).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm withdrawal" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole("table").getByText("Withdrawn", { exact: true })).toBeVisible();
    await expect(withdraw).not.toBeVisible();
    await expect(page.getByRole("textbox", { name: "Search", exact: true })).toBeFocused();
});
