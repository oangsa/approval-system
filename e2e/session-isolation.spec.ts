import { expect, test } from "@playwright/test";
import { loginIssue17, logoutIssue17 } from "./helpers/issue17";

test("E2E-15/SEC-14: logout discards an outstanding PDF and preferences carry no private state", async ({ page, context }) =>
{
    await loginIssue17(page);
    await page.goto("/reports");
    const exportButton = page.getByRole("button", { name: "Download current page as PDF" });
    await expect(exportButton).toBeEnabled();
    const downloads: string[] = [];
    page.on("download", (download) => downloads.push(download.suggestedFilename()));
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) =>
{
 release = resolve;
});
    let requested: () => void = () => undefined;
    const started = new Promise<void>((resolve) =>
{
 requested = resolve;
});
    await page.route("**/api/v1/reports/requests/pdf", async (route) =>
    {
        requested();
        await held;
        try
        {
            await route.fulfill({ status: 200, contentType: "application/pdf", body: "%PDF-1.4 stale account report" });
        }
        catch
        {
            // Aborting the request when the session ends can close the intercepted route.
        }
    });
    try
    {
        await exportButton.click();
        await started;
        await logoutIssue17(page);
        release();
        await loginIssue17(page, "requester-b@example.test");
        await page.goto("/reports");
        await expect(page.getByRole("button", { name: "Download current page as PDF" })).toBeEnabled();
        expect(downloads).toEqual([]);
        await expect(page.getByRole("button", { name: "Requester A", exact: true })).toHaveCount(0);
        for (const path of ["/", "/auth/login", "/reports", "/settings"])
        {
            const html = await (await context.request.get(path)).text();
            expect(html).not.toContain("requester-a@example.test");
            expect(html).not.toContain("requester-b@example.test");
            expect(html).not.toMatch(/Bearer [A-Za-z0-9_-]+\./);
        }
        const readableCookies = await page.evaluate(() => document.cookie);
        expect(readableCookies).not.toMatch(/refresh|access_token|Bearer|example\.test/i);
    }
    finally
    {
        release();
    }
});
