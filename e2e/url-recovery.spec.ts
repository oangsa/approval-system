import { expect, test } from "@playwright/test";
import { expectNoPageOverflow, loginIssue17 } from "./helpers/issue17";

test("an unmatched path shows Invalid URL and Back restores the previous page", async ({ page }, testInfo) =>
{
    await page.goto("/auth/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    const response = await page.goto("/unavailable-demo-path");
    expect(response?.status()).toBe(404);
    await expect(page).toHaveURL(/\/invalid-url$/);
    await expect(page.getByRole("heading", { name: "Invalid URL" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("invalid-url-path.png"), animations: "disabled" });

    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/login$/);
});

test("Back on a directly opened Invalid URL page returns to the landing page", async ({ page }) =>
{
    await page.goto("/unavailable-demo-path");
    await expect(page).toHaveURL(/\/invalid-url$/);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "Keep every request moving." })).toBeVisible();
});

test("Back recovers safely when the browser has no Navigation API", async ({ page, context, baseURL }) =>
{
    await context.addInitScript(() => Object.defineProperty(window, "navigation", { configurable: true, value: undefined }));
    await page.goto("/unavailable-demo-path");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/");

    const newTab = await context.newPage();
    await newTab.goto("/unavailable-demo-path", { referer: new URL("/auth/login", baseURL).href });
    await newTab.getByRole("button", { name: "Back", exact: true }).click();
    await expect(newTab).toHaveURL(/\/auth\/login$/);
});

test("invalid Delegations parameters are corrected without blocking the results", async ({ page, context }, testInfo) =>
{
    await context.addCookies([{ name: "workflow_lang", value: "en", url: testInfo.project.use.baseURL! }]);
    await loginIssue17(page, "reviewer@example.test");
    await page.setViewportSize({ width: 960, height: 720 });
    const response = page.waitForResponse((item) => item.url().endsWith("/delegations/search"));
    await page.goto("/delegations?status=ACTIVE&pageSize=101&sort=endsAt+asc");

    const results = await response;
    expect(results.status()).toBe(200);
    expect(results.request().postDataJSON()).toEqual({
        pageNumber: 1, pageSize: 20, orderBy: "endsAt asc",
        search: [{ name: "status", condition: "EQUAL", value: "ACTIVE" }],
    });
    await expect(page).toHaveURL(/\/delegations\?status=ACTIVE&sort=endsAt\+asc$/);
    await expect(page.getByRole("status").filter({ hasText: "Invalid URL parameters" })).toHaveClass(/text-status-warning/);
    await expect(page.getByLabel("Rows per page")).toHaveValue("20");
    await expectNoPageOverflow(page);
    await page.screenshot({ path: testInfo.outputPath("invalid-url-parameters.png"), animations: "disabled" });

    await page.getByRole("button", { name: "Dismiss notice" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Invalid URL parameters" })).toHaveCount(0);
});

const searchRecoveryCases = [
    { path: "/requests", invalid: "pageSize=101", kept: "status=PENDING", endpoint: "/requests/search", email: "requester-a@example.test", expected: { pageSize: 20, search: [{ name: "status", condition: "EQUAL", value: "PENDING" }] } },
    { path: "/reviews", invalid: "sort=invalid", kept: "stage=2", endpoint: "/approval-tasks/search", email: "reviewer@example.test", expected: { orderBy: "dueAt asc", search: [{ name: "stageNumber", condition: "EQUAL", value: 2 }] } },
    { path: "/reports", invalid: "page=0", kept: "dimension=TYPE", endpoint: "/reports/requests/search", email: "requester-a@example.test", expected: { pageNumber: 1, dimension: "TYPE" } },
    { path: "/notifications", invalid: "page=2x", kept: "filter=unread", endpoint: "/notifications/search", email: "requester-a@example.test", expected: { pageNumber: 1, pageSize: 20, search: [{ name: "readAt", condition: "ISNULL" }] } },
    { path: "/admin/users", invalid: "active=maybe", kept: "role=REVIEWER", endpoint: "/users/search", email: "admin@example.test", expected: { search: [{ name: "role", condition: "EQUAL", value: "REVIEWER" }] } },
    { path: "/admin/escalations", invalid: "taskId=invalid", kept: "status=WAITING", endpoint: "/admin/approval-tasks/search", email: "admin@example.test", expected: { search: [{ name: "status", condition: "EQUAL", value: "WAITING" }] } },
];

for (const { path, invalid, kept, endpoint, email, expected } of searchRecoveryCases)
{
    test(`${path} restores invalid parameters and keeps valid settings`, async ({ page, context, baseURL }) =>
    {
        await context.addCookies([{ name: "workflow_lang", value: "en", url: baseURL! }]);
        await loginIssue17(page, email);
        const request = page.waitForRequest((item) => item.url().endsWith(endpoint) &&
            (path !== "/notifications" || item.postDataJSON().pageSize === 20));
        await page.goto(`${path}?${invalid}&${kept}#main-content`);
        await expect(page.getByRole("status").filter({ hasText: "Invalid URL parameters" })).toBeVisible();
        await expect(page).toHaveURL(`${path}?${kept}#main-content`);
        expect((await request).postDataJSON()).toMatchObject(expected);
    });
}

const rangeRecoveryCases = [
    { path: "/requests", from: "createdFrom", to: "createdTo", kept: "priority=HIGH", field: "createdAt", endpoint: "/requests/search", email: "requester-a@example.test" },
    { path: "/reviews", from: "dueFrom", to: "dueTo", kept: "stage=2", field: "dueAt", endpoint: "/approval-tasks/search", email: "reviewer@example.test" },
    { path: "/reports", from: "createdFrom", to: "createdTo", kept: "dimension=TYPE", field: "createdAt", endpoint: "/reports/requests/search", email: "requester-a@example.test" },
    { path: "/admin/escalations", from: "dueFrom", to: "dueTo", kept: "stage=2", field: "dueAt", endpoint: "/admin/approval-tasks/search", email: "admin@example.test" },
];

for (const { path, from, to, kept, field, endpoint, email } of rangeRecoveryCases)
{
    test(`${path} keeps a valid new date bound when the previous companion conflicts`, async ({ page, context, baseURL }) =>
    {
        const admin = path === "/admin/escalations";
        const suffix = admin ? "T09%3A00" : "";
        const independent = admin ? kept : `${kept}&unrelated=keep`;
        const previous = `${path}?${from}=2026-12-01${suffix}&${to}=2026-12-05${suffix}&${independent}`;
        const proposed = `${path}?${from}=2026-12-10${suffix}&${to}=bad&${independent}#main-content`;
        await context.addCookies([{ name: "workflow_lang", value: "en", url: baseURL! }]);
        await loginIssue17(page, email);
        await context.addCookies([{ name: "workflow_lang", value: "th", url: baseURL! }]);
        const initial = page.waitForResponse((response) => response.url().endsWith(endpoint));
        await page.goto(previous);
        expect((await initial).status()).toBe(200);
        const request = page.waitForRequest((item) => item.url().endsWith(endpoint));
        await page.evaluate((url) =>
        {
            const state = { ...window.history.state, idx: window.history.state.idx + 1, key: "range-recovery-test" };
            window.history.pushState(state, "", url);
            window.dispatchEvent(new PopStateEvent("popstate", { state }));
        }, proposed);
        await expect(page.getByRole("status").filter({ hasText: "ตัวเลือกใน URL ไม่ถูกต้อง ระบบกู้คืนการตั้งค่าแล้ว" })).toBeVisible();
        await expect(page).toHaveURL(`${path}?${from}=2026-12-10${suffix}&${independent}#main-content`);
        expect((await request).postDataJSON().search.filter((filter: { name: string }) => filter.name === field)).toEqual([
            { name: field, condition: "GREATEROREQUAL", value: admin ? "2026-12-10T02:00:00.000Z" : "2026-12-09T17:00:00.000Z" },
        ]);
        await page.goBack();
        await expect(page).toHaveURL(previous);
    });
}

test("sign in clears an invalid return destination", async ({ page }) =>
{
    await page.goto("/auth/login?from=%2F%5Coutside.example");
    await expect(page).toHaveURL("/auth/login");
    await expect(page.getByRole("status").filter({ hasText: "Invalid URL parameters" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});
