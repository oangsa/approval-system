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
    await expect(page.getByRole("status").filter({ hasText: "Invalid URL parameters" })).toBeVisible();
    await expect(page.getByLabel("Rows per page")).toHaveValue("20");
    await expectNoPageOverflow(page);
    await page.screenshot({ path: testInfo.outputPath("invalid-url-parameters.png"), animations: "disabled" });

    await page.getByRole("button", { name: "Dismiss notice" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Invalid URL parameters" })).toHaveCount(0);
});
