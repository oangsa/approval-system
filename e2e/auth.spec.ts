import { expect, test, type Page } from "@playwright/test";
import { apiUrl, webUrl } from "./helpers/environment";

const requester = { email: "requester-a@example.test", password: "Test-password-42!" };
const administrator = { email: "admin@example.test", password: "Test-password-42!" };

test("login cannot submit credentials before JavaScript is available", async ({ browser }) =>
{
    const context = await browser.newContext({ javaScriptEnabled: false });
    try
    {
        const page = await context.newPage();
        await page.goto(`${webUrl.origin}/auth/login`);
        await page.getByLabel("Email", { exact: true }).fill(requester.email);
        await page.getByLabel("Password", { exact: true }).fill(requester.password);
        await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
        await page.getByLabel("Password", { exact: true }).press("Enter");
        await expect(page).toHaveURL(`${webUrl.origin}/auth/login`);
        await expect(page.getByLabel("Password", { exact: true })).toHaveValue(requester.password);
    }
    finally
    {
        await context.close();
    }
});

async function signIn(page: Page, credentials: { email: string; password: string }): Promise<void>
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill(credentials.email);
    await page.getByLabel("Password", { exact: true }).fill(credentials.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
}

test("IA-E2E-01: a real login reaches the protected shell with the current identity", async ({ page }) =>
{
    await signIn(page, requester);
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await page.getByRole("button", { name: "Requester A" }).click();
    await expect(page.getByRole("region", { name: "Account details" })).toContainText("requester-a@example.test");
    await expect(page.getByRole("region", { name: "Account details" })).toContainText("Requester");
});

test("IA-E2E-04: wrong credentials show a generic error and never reach the shell", async ({ page }) =>
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill("requester-a@example.test");
    await page.getByLabel("Password", { exact: true }).fill("definitely-wrong");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
    await expect(page).toHaveURL(/\/auth\/login/);
});

test("IA-E2E-02: a returning browser bootstraps its session from the refresh cookie", async ({ page, context }) =>
{
    await signIn(page, requester);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();

    // A fresh page load in the same browser context must restore identity without re-entering credentials.
    await page.reload();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(page.getByText("requester-a@example.test")).toBeVisible();
    const cookies = await context.cookies();
    expect(cookies.some((cookie) => cookie.name === "refreshToken" && cookie.httpOnly)).toBe(true);
});

test("IA-E2E-03: logout ends the session and protected routes require signing in again", async ({ page }) =>
{
    await signIn(page, requester);
    await page.getByRole("button", { name: "Requester A" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth\/login\?from=%2Fdashboard/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
});

test("IA-E2E-03: switching accounts never renders the previous identity", async ({ page }) =>
{
    await signIn(page, requester);
    await page.getByRole("button", { name: "Requester A" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await signIn(page, administrator);
    await page.getByRole("button", { name: "Administrator" }).click();
    const menu = page.getByRole("region", { name: "Account details" });
    await expect(menu).toContainText("admin@example.test");
    await expect(menu).not.toContainText("requester-a@example.test");
    await expect(menu).toContainText("Administrator");
});

test("IA-WEB-05: the mobile drawer is keyboard operable and manages focus", async ({ page }) =>
{
    await signIn(page, requester);
    await page.setViewportSize({ width: 390, height: 844 });

    const trigger = page.getByRole("button", { name: "Open navigation menu" });
    await expect(trigger).toBeVisible();
    await trigger.click();

    const dialog = page.getByRole("dialog", { name: "Navigation menu" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog.getByRole("link", { name: /Dashboard/ })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await dialog.getByRole("link", { name: /Settings/ }).click();
    await expect(page).toHaveURL(/\/settings$/);
});

test("IA-E2E-05: public server-rendered HTML never contains private identity data", async ({ request }) =>
{
    const response = await request.get("/");
    const html = await response.text();
    expect(response.status()).toBe(200);
    expect(html).not.toContain("requester-a@example.test");
    expect(html).not.toContain("Requester A");
    expect(html).not.toContain("eyJ"); // no serialized JWT payload
});

test("the API rejects protected calls without credentials through the real listener", async ({ request }) =>
{
    const response = await request.get(`${apiUrl.origin}/api/v1/auth/me`);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("no-store");
});

test("IA-E2E-03: delayed bootstrap identity cannot replace a later account", async ({ page }) =>
{
    await signIn(page, requester);
    let release!: () => void;
    let captured!: () => void;
    const held = new Promise<void>((resolve) =>
    {
        release = resolve;
    });
    const received = new Promise<void>((resolve) =>
    {
        captured = resolve;
    });
    await page.route("**/api/v1/auth/me", async (route) =>
    {
        const response = await route.fetch();
        captured();
        await held;
        await route.fulfill({ response });
    }, { times: 1 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await received;
    await page.evaluate(() =>
    {
        history.pushState({}, "", "/auth/login");
        window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await page.getByLabel("Email", { exact: true }).fill(administrator.email);
    await page.getByLabel("Password", { exact: true }).fill(administrator.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("button", { name: "Administrator" })).toBeVisible();
    release();
    await page.getByRole("button", { name: "Administrator" }).click();
    const details = page.getByRole("region", { name: "Account details" });
    await expect(details).toContainText("admin@example.test");
    await expect(details).not.toContainText("requester-a@example.test");
    await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
});

test("IA-E2E-04: equivalent denials, injected throttle, and network recovery", async ({ page }) =>
{
    await page.goto("/auth/login");
    for (const email of [requester.email, "unknown@example.test", "disabled@example.test"])
    {
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page.getByLabel("Password", { exact: true }).fill("definitely-wrong");
        await page.getByRole("button", { name: "Sign in" }).click();
        await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
    }
    await page.route("**/api/v1/auth/login", async (route) =>
    {
        await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ message: "Too many requests" }) });
    }, { times: 1 });
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText(/too many/i);
    await page.route("**/api/v1/auth/login", async (route) =>
    {
        await route.abort("failed");
    }, { times: 1 });
    await page.getByLabel("Email", { exact: true }).fill(administrator.email);
    await page.getByLabel("Password", { exact: true }).fill(administrator.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText("We could not reach the server. Check your connection and try again.");
    await expect(page.getByRole("navigation", { name: "Primary" })).not.toBeVisible();
    let logins = 0;
    let refreshes = 0;
    page.on("request", (request) =>
    {
        if (request.url().endsWith("/auth/login")) logins++;
        if (request.url().endsWith("/auth/refresh")) refreshes++;
    });
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("button", { name: "Administrator" })).toBeVisible();
    expect(logins).toBe(1);
    expect(refreshes).toBe(0);
    expect(await page.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)))).toEqual([]);
});

test("IA-E2E-03: failed logout clears private UI and retry revokes credentials", async ({ page, context, request }) =>
{
    let bearer = "";
    page.on("request", (outgoing) =>
    {
        if (outgoing.url().endsWith("/auth/me")) bearer = outgoing.headers().authorization ?? "";
    });
    await signIn(page, requester);
    await page.reload();
    await expect(page.getByRole("button", { name: "Requester A" })).toBeVisible();
    const cookie = (await context.cookies()).find((item) => item.name === "refreshToken");
    expect(cookie).toBeDefined();
    let release!: () => void;
    let captured!: () => void;
    const held = new Promise<void>((resolve) =>
    {
        release = resolve;
    });
    const received = new Promise<void>((resolve) =>
    {
        captured = resolve;
    });
    await page.route("**/api/v1/auth/logout", async (route) =>
    {
        captured();
        await held;
        await route.abort("failed");
    }, { times: 1 });
    await page.getByRole("button", { name: "Requester A" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await received;
    await expect(page.getByRole("button", { name: "Requester A" })).not.toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    release();
    await expect(page.getByRole("alert")).toContainText("Server sign-out could not be confirmed");
    await page.getByRole("button", { name: "Retry sign out" }).click();
    await expect(page.getByRole("alert")).not.toBeVisible();
    expect((await request.get(`${apiUrl.origin}/api/v1/auth/me`, { headers: { authorization: bearer } })).status()).toBe(401);
    expect((await request.post(`${apiUrl.origin}/api/v1/auth/refresh`, { headers: { origin: webUrl.origin, cookie: `refreshToken=${cookie!.value}` } })).status()).toBe(401);
});

test("IA-WEB-05: expanded desktop sidebar and native mobile modal preserve keyboard access", async ({ page }) =>
{
    await signIn(page, requester);
    const navigation = page.getByRole("navigation", { name: "Primary" });
    const trigger = page.getByRole("button", { name: "Open navigation menu" });
    await expect(trigger).toBeHidden();
    const collapse = page.getByRole("button", { name: "Collapse navigation" });
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await collapse.click();
    await expect(page.getByRole("button", { name: "Expand navigation" })).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("button", { name: "Expand navigation" }).click();
    await expect(navigation.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Settings" })).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(navigation).toBeHidden();
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Navigation menu" });
    expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);
    for (let i = 0; i < 8; i++)
    {
        await page.keyboard.press("Tab");
        expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
        await page.keyboard.press("Shift+Tab");
        expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }
    await page.mouse.click(375, 30);
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("region", { name: "Account details" })).not.toBeVisible();
    await trigger.click();
    await page.setViewportSize({ width: 1000, height: 844 });
    await expect(dialog).not.toBeVisible();
});

test("English and Thai headings use the bundled variable fonts", async ({ page, context }) =>
{
    const session = await context.newCDPSession(page);
    await session.send("DOM.enable");
    await session.send("CSS.enable");

    for (const { locale, heading, subtitle, font } of [
        { locale: "en", heading: "Sign in", subtitle: "Approval system", font: "Inter" },
        { locale: "th", heading: "เข้าสู่ระบบ", subtitle: "ระบบจัดการคำขอและการอนุมัติ", font: "Noto Sans Thai" },
    ])
    {
        await context.addCookies([{ name: "workflow_lang", value: locale, url: webUrl.origin }]);
        await page.goto("/auth/login");
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
        await expect(page.locator("header").getByText(subtitle, { exact: true })).toBeVisible();
        await page.evaluate(async () =>
        {
            await document.fonts.ready;
        });
        const { root } = await session.send("DOM.getDocument");
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: "h1" });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts).toContainEqual(expect.objectContaining({ familyName: font, isCustomFont: true, glyphCount: expect.any(Number) }));
    }
});

test("the responsive header fits and retains language, theme and account controls", async ({ page }) =>
{
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page, requester);
    await page.goto("/requests");
    const header = page.locator("header");
    const account = header.getByRole("button", { name: "Requester A" });
    const menu = header.getByRole("button", { name: "Open navigation menu" });
    const panel = page.locator("#account-details");
    const html = page.locator("html");

    for (const width of [320, 390])
    {
        await page.setViewportSize({ width, height: 844 });
        for (const locale of ["en", "th"])
        {
            const label = locale === "en" ? "English" : "ไทย";
            await account.click();
            await panel.getByRole("button", { name: label, exact: true }).click();
            await expect(page.locator("html")).toHaveAttribute("lang", locale);
            await expect(panel.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            for (const control of await header.locator("button:visible").all())
            {
                const box = await control.boundingBox();
                expect(box).not.toBeNull();
                expect(box!.x).toBeGreaterThanOrEqual(0);
                expect(box!.x + box!.width).toBeLessThanOrEqual(width);
            }
            await page.reload();
            await expect(page.locator("html")).toHaveAttribute("lang", locale);
            await account.click();
            await expect(panel.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
            await page.keyboard.press("Escape");
            await expect(panel).toHaveCount(0);
        }
        // Return to English before checking the navigation and account disclosure names.
        await account.click();
        await panel.getByRole("button", { name: "English", exact: true }).click();
        await panel.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
        await expect(html).toHaveAttribute("data-theme", "dark");
        await panel.getByRole("button", { name: "Switch to light mode", exact: true }).click();
        await expect(html).toHaveAttribute("data-theme", "light");
        await page.keyboard.press("Escape");
        await menu.click();
        await expect(page.getByRole("dialog", { name: "Navigation menu" })).toBeVisible();
        await page.keyboard.press("Escape");
        await account.click();
        await expect(page.getByRole("region", { name: "Account details" })).toBeVisible();
        await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(header.getByText("My Requests", { exact: true })).toBeVisible();
    await expect(account.locator("span")).toBeVisible();
    const desktopAccountBox = await account.boundingBox();
    expect(desktopAccountBox).not.toBeNull();
    expect(desktopAccountBox!.height).toBeGreaterThanOrEqual(44);

    const thai = header.getByRole("button", { name: "ไทย", exact: true });
    await expect(thai).toHaveText("EN / ไทย");
    await thai.click();
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await header.getByRole("button", { name: "English", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    for (const mode of ["dark", "light"] as const)
    {
        await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
        await header.getByRole("button", { name: `Switch to ${mode} mode`, exact: true }).click();
        await expect(html).toHaveAttribute("data-theme", mode);
        await page.reload();
        await expect(header.getByRole("button", { name: mode === "dark" ? "Switch to light mode" : "Switch to dark mode", exact: true })).toBeVisible();
        await expect(html).toHaveAttribute("data-theme", mode);
        expect((await page.context().cookies()).find((cookie) => cookie.name === "workflow_theme")?.value).toBe(mode);
        if (mode === "dark") await expect(html).toHaveClass(/\bdark\b/);
        else await expect(html).not.toHaveClass(/\bdark\b/);
    }
});
