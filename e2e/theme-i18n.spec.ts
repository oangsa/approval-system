import { en, type TranslationKey } from "../apps/web/app/lib/i18n/en";
import { th } from "../apps/web/app/lib/i18n/th";
import { expect, test } from "@playwright/test";
import { expectNoPageOverflow, loginIssue17 } from "./helpers/issue17";

test.use({ locale: "th-TH", colorScheme: "dark" });

test("E2E-14: first-paint preferences, manual overrides and live system theme survive reload", async ({ page, context }, testInfo) =>
{
    const hydrationErrors: string[] = [];
    page.on("pageerror", (error) => hydrationErrors.push(error.message));
    page.on("console", (message) =>
    {
        if (/hydration|did not match|server rendered/i.test(message.text())) hydrationErrors.push(message.text());
    });
    const response = await page.goto("/");
    const html = await response!.text();
    expect(html).toContain('lang="th"');
    expect(html).toContain('data-theme="system"');
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(page.getByRole("button", { name: "เปลี่ยนเป็นธีมมืด", exact: true })).toBeVisible();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/);
    const background = await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
    const switchToLight = page.getByRole("button", { name: "เปลี่ยนเป็นธีมสว่าง", exact: true });
    await switchToLight.press("Enter");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    const english = page.getByRole("button", { name: "English", exact: true });
    await expect(english).toHaveText("ไทย / EN");
    await english.click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor)).not.toBe(background);
    const cookies = await context.cookies();
    expect(cookies.find((cookie) => cookie.name === "workflow_theme")?.value).toBe("light");
    expect(cookies.find((cookie) => cookie.name === "workflow_lang")?.value).toBe("en");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: "ไทย", exact: true }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expectNoPageOverflow(page);
    await page.screenshot({ path: testInfo.outputPath("public-th-dark.png"), fullPage: true });
    expect(hydrationErrors).toEqual([]);
});

test("OPS-05: delivered authenticated screens use persisted locale/theme without losing wizard values", async ({ page, context }, testInfo) =>
{
    await context.addCookies([{ name: "workflow_lang", value: "en", url: testInfo.project.use.baseURL! }]);
    await loginIssue17(page);
    await page.goto("/requests/new");
    await page.getByLabel("Request type (required)").selectOption({ label: "General request" });
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const title = page.getByLabel("Title", { exact: false });
    await title.fill("Preference continuity evidence");
    await page.locator("header").getByRole("button", { name: "ไทย", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await expect(page.locator('input[id="title"]')).toHaveValue("Preference continuity evidence");
    await page.locator("header").getByRole("button", { name: "เปลี่ยนเป็นธีมสว่าง", exact: true }).click();
    await expect(page.locator('input[id="title"]')).toHaveValue("Preference continuity evidence");
    for (const path of ["/dashboard", "/requests", "/reports", "/settings"])
    {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("lang", "th");
        await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
        await expect(page.getByRole("main")).toBeVisible();
        await expectNoPageOverflow(page);
        await page.screenshot({ path: testInfo.outputPath(`${path.slice(1)}-th-light.png`), fullPage: true });
    }
});

const localizedScreens: ReadonlyArray<{ email: string; screens: ReadonlyArray<readonly [string, TranslationKey]> }> = [
    { email: "multi@example.test", screens: [["/dashboard", "dashboard.Dashboard"], ["/requests", "requests.myRequests"], ["/reviews", "reviews.MyReviews"], ["/delegations", "incoming.delegations"], ["/notifications", "notification.Notifications"], ["/reports", "reports.Reports"], ["/settings", "settings.accountHeading"]] },
    { email: "admin@example.test", screens: [["/admin/request-types", "admin.requestTypes"], ["/admin/approval-policies", "admin.approvalPolicies"], ["/admin/reviewer-assignments", "admin.reviewerAssignments"], ["/admin/budget-policies", "admin.budgetPolicies"], ["/admin/escalations", "incoming.escalationsAndReviewerRouting"], ["/admin/users", "account.users.title"], ["/admin/departments", "account.departments.title"], ["/settings", "settings.accountHeading"]] },
];

for (const locale of ["en", "th"] as const)
{
    for (const theme of ["light", "dark"] as const)
    {
        for (const account of localizedScreens)
        {
            test(`OPS-05 matrix: ${account.email} ${locale}/${theme} across delivered screens`, async ({ page, context }, testInfo) =>
            {
                const origin = testInfo.project.use.baseURL!;
                await context.addCookies([{ name: "workflow_lang", value: "en", url: origin }]);
                await loginIssue17(page, account.email);
                await context.addCookies([{ name: "workflow_lang", value: locale, url: origin }, { name: "workflow_theme", value: theme, url: origin }]);
                await page.setViewportSize({ width: locale === "th" ? theme === "dark" ? 390 : 820 : 1440, height: 900 });
                const messages = locale === "th" ? th : en;
                for (const [path, heading] of account.screens)
                {
                    await page.goto(path);
                    await expect(page.locator("html")).toHaveAttribute("lang", locale);
                    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
                    await expect(page.getByRole("heading", { name: messages[heading], exact: true })).toBeVisible();
                    await expectNoPageOverflow(page);
                    await page.screenshot({ path: testInfo.outputPath(`${path.replaceAll("/", "-")}-${locale}-${theme}.png`), fullPage: true });
                }
            });
        }
    }
}

test("OPS-05: public account forms preserve drafts across locale changes and share persisted preferences", async ({ page, context }, testInfo) =>
{
    const origin = testInfo.project.use.baseURL!;
    await context.addCookies([
        { name: "workflow_lang", value: "en", url: origin },
        { name: "workflow_theme", value: "light", url: origin },
    ]);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/auth/register");
    await expect(page.getByRole("heading", { name: "Create account", exact: true })).toBeVisible();
    const name = page.locator('input[autocomplete="name"]');
    const email = page.locator('input[autocomplete="username"]');
    await name.fill("Account integration draft");
    await email.fill("draft@example.test");
    await page.getByRole("button", { name: "ไทย", exact: true }).click();
    await expect(page.getByRole("heading", { name: "สร้างบัญชี", exact: true })).toBeVisible();
    await expect(name).toHaveValue("Account integration draft");
    await expect(email).toHaveValue("draft@example.test");
    await page.getByRole("button", { name: "เปลี่ยนเป็นธีมมืด", exact: true }).click();
    await expectNoPageOverflow(page);
    await page.screenshot({ path: testInfo.outputPath("register-th-dark-mobile.png"), fullPage: true });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveClass(/dark/);
    for (const [path, heading] of [["/auth/recover", th["account.recover.title"]], ["/auth/assisted-reset", th["account.assisted.title"]]] as const)
    {
        await page.goto(path);
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "English", exact: true })).toHaveText("ไทย / EN");
        await expect(page.getByRole("button", { name: "เปลี่ยนเป็นธีมสว่าง", exact: true })).toBeVisible();
        await expectNoPageOverflow(page);
    }
});


test("OPS-05: report values, filter names and PDF errors change language", async ({ page, context }, testInfo) =>
{
    await context.addCookies([{ name: "workflow_lang", value: "en", url: testInfo.project.use.baseURL! }]);
    await loginIssue17(page);
    await page.route("**/api/v1/reports/requests/search", (route) => route.fulfill({
        json: [{ dimension: "OUTCOME", key: "APPROVED", label: "APPROVED", count: 3 }],
        headers: {
            "Access-Control-Expose-Headers": "X-Pagination",
            "X-Pagination": JSON.stringify({ currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false }),
        },
    }));
    await page.route("**/api/v1/reports/requests/pdf", (route) => route.fulfill({
        status: 500,
        json: {
            statusCode: 500,
            code: "INTERNAL_ERROR",
            message: "Internal server error",
            error: "Internal Server Error",
            requestId: "00000000-0000-4000-8000-000000000001",
        },
    }));
    await page.goto("/reports?dimension=OUTCOME&status=APPROVED");
    await expect(page.getByRole("cell", { name: "Approved" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove Status filter" })).toBeVisible();
    await page.getByRole("button", { name: "ไทย", exact: true }).click();
    await expect(page.getByRole("cell", { name: "อนุมัติแล้ว" })).toBeVisible();
    await expect(page.getByRole("button", { name: "นำตัวกรอง สถานะ ออก" })).toBeVisible();
    await page.getByRole("button", { name: "ดาวน์โหลดหน้านี้เป็น PDF" }).click();
    await expect(page.getByRole("alert")).toContainText("เกิดข้อผิดพลาดในระบบ โปรดลองอีกครั้ง");
    await expect(page.getByRole("button", { name: "ลองดาวน์โหลด PDF อีกครั้ง" })).toBeVisible();
    await expect(page).toHaveURL(/status=APPROVED/);
});

test("UI-21-RPT: report date errors retain filters and follow the active language", async ({ page, context }, testInfo) =>
{
    await context.addCookies([{ name: "workflow_lang", value: "en", url: testInfo.project.use.baseURL! }]);
    await loginIssue17(page);
    let searches = 0;
    await page.route("**/api/v1/reports/requests/search", (route) =>
    {
        searches += 1;
        return route.fulfill({ json: [], headers: { "Access-Control-Expose-Headers": "X-Pagination", "X-Pagination": JSON.stringify({ currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 0, hasPrevious: false, hasNext: false }) } });
    });
    await page.goto("/reports?status=APPROVED&statusCondition=NOTEQUAL");
    await expect(page.getByLabel("Applied filters")).toContainText("Status: Is not Approved");
    await expect.poll(() => searches).toBe(1);
    await page.getByRole("button", { name: "Filters" }).click();
    const from = page.getByLabel("Created from (Bangkok)");
    const to = page.getByLabel("Created through (Bangkok)");
    await from.fill("2026-11-10");
    await to.fill("2026-11-01");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(from).toBeFocused();
    await expect(from).toHaveAttribute("aria-invalid", "true");
    await expect(to).toHaveAttribute("aria-invalid", "true");
    const errorId = await from.getAttribute("aria-describedby");
    expect(errorId).toBeTruthy();
    await expect(to).toHaveAttribute("aria-describedby", errorId!);
    await expect(page.locator(`[id="${errorId}"]`)).toHaveText(en["reports.DateRange"]);
    await page.locator("header").getByRole("button", { name: "ไทย", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.locator(`[id="${errorId}"]`)).toHaveText(th["reports.DateRange"]);
    const thaiFrom = page.getByLabel(th["reports.CreatedFromBangkok"]);
    const thaiTo = page.getByLabel(th["reports.CreatedThroughBangkok"]);
    await expect(thaiFrom).toHaveValue("2026-11-10");
    await expect(thaiTo).toHaveValue("2026-11-01");
    await expect(thaiFrom).toHaveAttribute("aria-describedby", errorId!);
    await expect(thaiTo).toHaveAttribute("aria-describedby", errorId!);
    expect(searches).toBe(1);
    await thaiTo.fill("2026-11-11");
    await page.getByRole("button", { name: th["reports.ApplyFilters"] }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect.poll(() => searches).toBe(2);
    await expect(page).toHaveURL(/statusCondition=NOTEQUAL/);
});


test("UI-21-RPT: incomplete native date does not apply a broader report", async ({ page, context }, testInfo) =>
{
    await context.addCookies([{ name: "workflow_lang", value: "en", url: testInfo.project.use.baseURL! }]);
    await loginIssue17(page);
    let searches = 0;
    await page.route("**/api/v1/reports/requests/search", (route) =>
    {
        searches += 1;
        return route.fulfill({ json: [], headers: { "Access-Control-Expose-Headers": "X-Pagination", "X-Pagination": JSON.stringify({ currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 0, hasPrevious: false, hasNext: false }) } });
    });
    await page.goto("/reports?status=APPROVED");
    await expect.poll(() => searches).toBe(1);
    await page.getByRole("button", { name: "Filters" }).click();
    const from = page.getByLabel("Created from (Bangkok)");
    await from.focus();
    await page.keyboard.press("1");
    await expect.poll(() => from.evaluate((input: HTMLInputElement) => input.validity.badInput)).toBe(true);
    await expect(from).toHaveValue("");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(searches).toBe(1);
    await expect(page).toHaveURL(/status=APPROVED/);
});
