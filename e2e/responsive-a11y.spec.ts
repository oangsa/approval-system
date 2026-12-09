import { expect, test } from "@playwright/test";
import { expectNoPageOverflow, loginIssue17 } from "./helpers/issue17";

for (const width of [390, 820, 1440])
{
    test(`E2E-13/OPS-06: critical flows at ${width}px with keyboard and reduced motion`, async ({ page }, testInfo) =>
    {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await loginIssue17(page, "multi@example.test");
        if (width < 768)
        {
            const trigger = page.getByRole("button", { name: "Open navigation menu" });
            await trigger.focus();
            await page.keyboard.press("Enter");
            const drawer = page.getByRole("dialog", { name: "Navigation menu" });
            await expect(drawer).toBeVisible();
            await expect.poll(() => drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
            const last = drawer.getByRole("link", { name: "Settings" });
            await last.focus();
            await page.keyboard.press("Tab");
            await expect(drawer.getByRole("button", { name: "Close navigation menu" })).toBeFocused();
            await page.keyboard.press("Escape");
            await expect(drawer).toHaveCount(0);
            await expect(trigger).toBeFocused();
        }
        for (const [path, heading] of [
            ["/requests", "My Requests"],
            ["/reviews", "My Reviews"],
            ["/requests/new", "New request"],
            ["/reports", "Reports"],
        ] as const)
        {
            await page.goto(path);
            // The loading main can render before session refresh has completed.
            await expect(page.getByRole("main").getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
            await expectNoPageOverflow(page);
            await page.screenshot({ path: testInfo.outputPath(`${path.replaceAll("/", "-")}-${width}.png`), fullPage: true });
        }
        const filters = page.getByRole("button", { name: "Filters", exact: true });
        await filters.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(filters).toBeFocused();
        await expectNoPageOverflow(page);
        if (width === 390)
        {
            await page.goto(`/reports?search=${"A".repeat(200)}`);
            await expect(page.getByLabel(/Applied filters|ตัวกรองที่ใช้/)).toBeVisible();
            await expectNoPageOverflow(page);
            await page.context().addCookies([{ name: "workflow_lang", value: "th", url: new URL(page.url()).origin }]);
            await page.goto(`/reports?search=${encodeURIComponent("ก".repeat(200))}`);
            await expect(page.getByLabel(/Applied filters|ตัวกรองที่ใช้/)).toBeVisible();
            await expectNoPageOverflow(page);
            await page.context().addCookies([{ name: "workflow_lang", value: "en", url: new URL(page.url()).origin }]);
            await page.goto("/reports");
        }
    });
}
