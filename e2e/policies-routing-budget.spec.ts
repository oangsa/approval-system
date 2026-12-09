import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { en } from "../apps/web/app/lib/i18n/en";
import { th } from "../apps/web/app/lib/i18n/th";
import { apiUrl } from "./helpers/environment";
import { expectNoPageOverflow } from "./helpers/issue17";
async function signIn(page: Page, email: string)
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill("Test-password-42!");
    const response = page.waitForResponse((item) => item.url().endsWith("/auth/login") && item.request().method() === "POST");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const result = await (await response).json() as { accessToken: string };
    await expect(page).toHaveURL(/\/dashboard$/);
    return result.accessToken;
}
async function choose(page: Page, label: string, term: string, name: string, multiple = false)
{
    await page.getByRole("button", { name: `Choose ${label.toLowerCase()}`, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: `Choose ${label.toLowerCase()}`, exact: true });
    await dialog.getByLabel(`Search ${label.toLowerCase()}`, { exact: true }).fill(term);
    await dialog.getByRole("button", { name: `Select ${name}`, exact: true }).click();
    if (multiple) await dialog.getByRole("button", { name: "Apply selection", exact: true }).click();
    await expect(dialog).not.toBeVisible();
}

test("UI-24: long English and Thai applied request-type chips wrap and announce their values", async ({ page, request }) =>
{
    const token = await signIn(page, "admin@example.test");
    const code = `E2E_CHIP_${randomUUID().slice(0, 8).toUpperCase()}`;
    const name = { en: "Procurement".repeat(14), th: "จัดซื้ออุปกรณ์".repeat(11) };
    const response = await request.post(`${apiUrl.origin}/api/v1/admin/request-types`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { code, name, monetary: false, supportsLineItems: false, fields: [] },
    });
    expect(response.status()).toBe(201);

    await page.goto("/admin/budget-policies");
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await choose(page, "Request type filter", code, `${code} — ${name.en}`);
    await page.getByRole("dialog", { name: "Advanced filters", exact: true }).getByRole("button", { name: "Apply filters", exact: true }).click();
    await page.evaluate(async () =>
    {
        await document.fonts.ready;
    });

    for (const [locale, messages] of [["en", en], ["th", th]] as const)
    {
        const value = `${code} — ${name[locale]}`;
        const group = page.getByRole("group", { name: messages["reports.AppliedFilters"] });
        const chip = group.getByRole("button").filter({ hasText: value });
        const accessibleName = messages["requests.remove"].replace("{label}", `${messages["admin.requestType"]}: ${value}`);
        for (const width of [390, 820, 1440])
        {
            await page.setViewportSize({ width, height: 900 });
            const label = chip.getByText(value, { exact: true });
            await expect(label).toBeVisible();
            await expect.soft(chip, `${locale} at ${width}px`).toHaveAccessibleName(accessibleName, { timeout: 1000 });
            const bounds = await label.evaluate((element) =>
            {
                const button = element.closest("button")!;
                const chipRect = button.getBoundingClientRect();
                const iconRect = button.querySelector("svg")!.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(element);
                const lines = [...range.getClientRects()];
                return {
                    wraps: lines.length > 1,
                    textFits: lines.every((line) => line.left >= chipRect.left && line.right <= iconRect.left && line.top >= chipRect.top && line.bottom <= chipRect.bottom),
                    iconFits: iconRect.width > 0 && iconRect.width === iconRect.height && iconRect.right <= chipRect.right,
                };
            });
            expect.soft(bounds.textFits, `${locale} text at ${width}px`).toBe(true);
            expect.soft(bounds.iconFits, `${locale} icon at ${width}px`).toBe(true);
            if (width === 390) expect.soft(bounds.wraps, `${locale} wraps on mobile`).toBe(true);
            await expectNoPageOverflow(page);
        }
        if (locale === "en") await page.locator("header").getByRole("button", { name: "ไทย", exact: true }).click();
    }
});

test("E2E-08 admin configures mappings, immutable policy versions and ceiling; requester submits at ceiling", async ({ page, browser, request }) =>
{
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const code = `E2E_PRB_${suffix}`;
    const assignmentKey = `E2E_REVIEW_${suffix}`;
    const adminToken = await signIn(page, "admin@example.test");
    const headers = { Authorization: `Bearer ${adminToken}` };
    // Request type setup belongs to Issue #8; this browser flow owns routing configuration.
    const createdType = await request.post(`${apiUrl.origin}/api/v1/admin/request-types`, { headers, data: { code, name: { en: `Routing ${suffix}` }, monetary: true, supportsLineItems: false, fields: [] } });
    expect(createdType.status()).toBe(201);
    const type = await createdType.json() as { id: string; version: number };
    const publishedType = await request.post(`${apiUrl.origin}/api/v1/admin/request-types/${type.id}/publish`, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { expectedVersion: type.version } });
    expect(publishedType.status()).toBe(201);
    const { createTestDatabase } = await import("../apps/api/tests/helpers/testDatabase");
    const { users, userRoles, departmentMemberships } = await import("../apps/api/src/Infrastructures/Database/schema");
    const database = createTestDatabase();
    const reviewerName = `Routing reviewer ${suffix}`;
    try
    {
        await database.connection.transaction(async (transaction) =>
        {
            const reviewerId = randomUUID();
            await transaction.insert(users).values({ id: reviewerId, email: `${reviewerId}@example.test`, displayName: reviewerName, passwordHash: "not-for-login" });
            await transaction.insert(userRoles).values({ userId: reviewerId, roleCode: "REVIEWER" });
            await transaction.insert(departmentMemberships).values({ userId: reviewerId, departmentId: "20000000-0000-4000-8000-000000000001", isPrimary: true });
        });
    }
    finally
    {
        await database.Close();
    }
    await page.goto("/admin/reviewer-assignments");
    await page.getByRole("button", { name: "New assignment", exact: true }).click();
    await page.getByLabel("Assignment key", { exact: true }).fill(assignmentKey);
    await choose(page, "Eligible reviewers", reviewerName, reviewerName, true);
    await page.getByRole("button", { name: "Save configuration", exact: true }).click();
    await expect(page.getByText("Configuration saved.", { exact: true })).toBeVisible();
    await page.getByLabel("Search key", { exact: true }).fill(assignmentKey);
    await expect(page.getByRole("cell", { name: assignmentKey, exact: false }).first()).toBeVisible();
    await page.getByRole("button", { name: `Edit ${assignmentKey}`, exact: true }).first().click();
    const keyInput = page.getByLabel("Assignment key", { exact: true });
    await expect(keyInput).toHaveValue(assignmentKey);
    await expect(keyInput).toHaveAttribute("readonly", "");
    await expect(keyInput).not.toBeEditable();
    await page.getByRole("button", { name: "Save configuration", exact: true }).click();
    await expect(page.getByText("Configuration saved.", { exact: true })).toBeVisible();
    await expect(page.getByText("Active · version 1", { exact: false }).first()).toBeVisible();
    const assignmentSearch = await request.post(`${apiUrl.origin}/api/v1/admin/reviewer-assignments/search`, { headers, data: { search: [{ name: "key", condition: "EQUAL", value: assignmentKey }], pageSize: 1 } });
    expect(assignmentSearch.status()).toBe(200);
    const assignmentRecord = (await assignmentSearch.json() as Array<{ id: string; version: number }>)[0]!;
    const rejectedRename = await request.patch(`${apiUrl.origin}/api/v1/admin/reviewer-assignments/${assignmentRecord.id}`, { headers, data: { expectedVersion: assignmentRecord.version, key: `${assignmentKey}_RENAMED` } });
    expect(rejectedRename.status()).toBe(422);

    await page.goto("/admin/approval-policies/new");
    await page.getByLabel("Policy code", { exact: true }).fill(code);
    await choose(page, "Request type", code, `${code} — Routing ${suffix}`);
    await choose(page, "Stage 1 assignment keys", assignmentKey, assignmentKey, true);
    await page.getByLabel("Numeric priority", { exact: true }).fill("90");
    await page.getByLabel("Sample amount", { exact: true }).fill("20.20");
    await expect(page.getByRole("complementary", { name: "Local routing explanation" })).toContainText("ALL slots required");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/approval-policies\/[0-9a-f-]+$/);
    const policyId = page.url().split("/").pop()!;
    await page.getByRole("button", { name: "Publish version", exact: true }).click();
    await page.getByRole("button", { name: "Confirm publish", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Published immutable version 1");
    await expect(page.getByRole("heading", { name: "Stage 1 — ALL must approve", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Branch new draft", exact: true }).click();
    await page.getByRole("button", { name: "Add stage 2", exact: true }).click();
    await choose(page, "Stage 2 assignment keys", assignmentKey, assignmentKey, true);
    await expect(page.getByRole("button", { name: "Add stage 3", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Draft saved.");
    await page.getByRole("button", { name: "Publish version", exact: true }).click();
    await page.getByRole("button", { name: "Confirm publish", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Published immutable version 2");
    await expect(page.getByText(/Equal highest priorities cause 409 AMBIGUOUS_APPROVAL_POLICY/)).toBeVisible();

    await page.goto("/admin/budget-policies");
    await page.getByRole("button", { name: "New ceiling", exact: true }).click();
    await choose(page, "Request type", code, `${code} — Routing ${suffix}`);
    await page.getByLabel("Maximum amount", { exact: true }).fill("20.20");
    await expect(page.getByText(/No balance ledger\./)).toBeVisible();
    await page.getByRole("button", { name: "Save configuration", exact: true }).click();
    await expect(page.getByText("Configuration saved.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await choose(page, "Request type filter", code, `${code} — Routing ${suffix}`);
    await page.getByRole("dialog", { name: "Advanced filters", exact: true }).getByRole("button", { name: "Apply filters", exact: true }).click();
    await page.getByRole("button", { name: "New ceiling", exact: true }).click();
    await choose(page, "Request type", code, `${code} — Routing ${suffix}`);
    await page.getByLabel("Maximum amount", { exact: true }).fill("30.00");
    await page.getByRole("button", { name: "Save configuration", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("The operation conflicts with the current state. Reload and try again.");
    await page.getByRole("dialog", { name: "Budget ceiling", exact: true }).getByRole("button", { name: "Close filters", exact: true }).click();
    const ssr = await request.get(`/admin/approval-policies/${policyId}`);
    expect(await ssr.text()).not.toContain(assignmentKey);
    await page.screenshot({ path: "artifacts/policies-routing-budget/admin-budget-desktop.png", fullPage: true });

    const requesterContext = await browser.newContext();
    const requesterPage = await requesterContext.newPage();
    try
    {
        const requesterToken = await signIn(requesterPage, "requester-a@example.test");
        await requesterPage.goto("/admin/approval-policies");
        await expect(requesterPage.getByRole("alert")).toContainText("Administrator access required");
        // Direct type selection remains server-paged; use API-created draft to pin this type for the wizard.
        const draftResponse = await requesterPage.request.post(`${apiUrl.origin}/api/v1/requests`, { headers: { Authorization: `Bearer ${requesterToken}`, "Idempotency-Key": randomUUID() }, data: { typeId: type.id, formDefinitionVersionId: (await publishedType.json() as { versionId: string }).versionId, title: `Routing ${suffix}`, justification: "Verify configured routing", monetaryAmount: "20.21", fields: {} } });
        expect(draftResponse.status()).toBe(201);
        const draft = await draftResponse.json() as { id: string };
        await requesterPage.goto(`/requests/${draft.id}/edit`);
        // Existing edit UI submits a saved draft, making above-ceiling 422 visible.
        for (let step = 0; step < 3; step++) await requesterPage.getByRole("button", { name: "Next", exact: true }).click();
        await requesterPage.getByRole("button", { name: "Submit request", exact: true }).click();
        await requesterPage.getByRole("button", { name: "Confirm submission", exact: true }).click();
        await expect(requesterPage.locator('div[role="alert"]')).toContainText("The requested amount exceeds the configured budget ceiling.");
        await expect(requesterPage.locator('ul[role="alert"]')).toContainText("The requested amount exceeds the configured budget ceiling.");
        // Correct amount via existing edit API, then submit through browser UI.
        const current = await requesterPage.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers: { Authorization: `Bearer ${requesterToken}` } });
        const state = await current.json() as { version: number };
        const patched = await requesterPage.request.patch(`${apiUrl.origin}/api/v1/requests/${draft.id}/draft`, { headers: { Authorization: `Bearer ${requesterToken}` }, data: { expectedVersion: state.version, monetaryAmount: "20.20" } });
        expect(patched.status()).toBe(200);
        await requesterPage.goto(`/requests/${draft.id}/edit`);
        for (let step = 0; step < 3; step++) await requesterPage.getByRole("button", { name: "Next", exact: true }).click();
        await requesterPage.getByRole("button", { name: "Submit request", exact: true }).click();
        await requesterPage.getByRole("button", { name: "Confirm submission", exact: true }).click();
        await expect(requesterPage.getByRole("heading", { name: "Request submitted" })).toBeVisible();
        const accepted = await requesterPage.request.get(`${apiUrl.origin}/api/v1/requests/${draft.id}`, { headers: { Authorization: `Bearer ${requesterToken}` } });
        expect(await accepted.json()).toMatchObject({ status: "PENDING", currentApprovers: [{ stageNumber: 1 }, { stageNumber: 2 }] });
        await requesterPage.screenshot({ path: "artifacts/policies-routing-budget/request-submitted.png", fullPage: true });
    }
    finally
    {
        await requesterContext.close();
    }
    await page.goto(`/admin/approval-policies/${policyId}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await expect(page.getByRole("heading", { name: `Policy ${code}`, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: "artifacts/policies-routing-budget/policy-mobile.png", fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--background").trim())).toMatch(/^oklch\((?:0\.145|14\.5%) 0 0\)$/);
    await expect(page.getByRole("button", { name: "Branch new draft", exact: true })).toHaveCSS("transition-property", "none");
    await page.screenshot({ path: "artifacts/policies-routing-budget/policy-mobile-dark.png", fullPage: true });
});
