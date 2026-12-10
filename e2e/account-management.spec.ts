import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { apiUrl } from "./helpers/environment";

// This journey handles live synthetic recovery proofs. No trace, screenshots
// or video may persist them, including when an interaction fails.
test.use({ trace: "off", screenshot: "off", video: "off" });
test.setTimeout(120_000);
async function login(page: Page, email: string, password: string)
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const response = page.waitForResponse((item) => item.url().endsWith("/api/v1/auth/login") && item.request().method() === "POST");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const payload = await (await response).json() as { accessToken: string };
    await expect(page).toHaveURL(/\/dashboard$/);
    return payload.accessToken;
}
async function acknowledgeSecret(page: Page, safePath: string)
{
    try
    {
        const region = page.getByRole("region", { name: "One-time secrets" });
        await expect(region.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
        await region.getByRole("checkbox", { name: "I saved the codes securely." }).check();
        await region.getByRole("button", { name: "Continue", exact: true }).click();
        await expect(region).not.toBeVisible();
    }
    catch
    {
        await page.goto(safePath);
        throw new Error("One-time display interaction failed; sensitive details redacted");
    }
}
async function chooseDepartment(page: Page)
{
    await page.getByRole("button", { name: "Choose trusted department", exact: true }).click();
    const picker = page.getByRole("dialog", { name: "Choose trusted department", exact: true });
    await picker.getByLabel("Search trusted department").fill("Operations");
    await picker.getByRole("button", { name: "Select OPS — Operations", exact: true }).click();
}
test("E2E-10 signup, trusted assignment, account administration and one-time recovery", async ({ browser, page }) =>
{
    const adminContext = await browser.newContext(), manualContext = await browser.newContext();
    const admin = await adminContext.newPage(), manual = await manualContext.newPage();
    for (const current of [page, admin, manual]) current.setDefaultTimeout(15_000);
    let phase = "registration";
    const suffix = randomUUID().slice(0, 8), email = `signup-${suffix}@example.test`, displayName = `Synthetic signup ${suffix}`;
    const password = `Synthetic-${randomUUID()}-aA1!`;
    const nextPassword = `Replacement-${randomUUID()}-aA1!`, changedPassword = `Changed-${randomUUID()}-aA1!`, assistedPassword = `Assisted-${randomUUID()}-aA1!`;
    const sensitiveValues = [password, nextPassword, changedPassword, assistedPassword];
    try
    {
        await page.goto("/auth/register");
        await page.getByLabel("Display name", { exact: true }).fill(displayName);
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page.getByLabel("Password", { exact: true }).fill(password);
        await page.getByLabel("Confirm password", { exact: true }).fill(password);
        const registeredResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/auth/register") && response.request().method() === "POST");
        await page.getByRole("button", { name: "Register", exact: true }).click();
        const registered = await (await registeredResponse).json() as { user: { id: string; roles: string[]; department: unknown }; recoveryCodes: string[] };
        sensitiveValues.push(...registered.recoveryCodes);
        try
        {
            expect(registered.user.roles).toEqual(["REQUESTER"]);
            expect(registered.user.department).toBeNull();
            expect(registered.recoveryCodes.length).toBe(10);
            const persisted = await page.evaluate((codes) => [localStorage, sessionStorage].some((storage) => Object.values(storage).some((value) => codes.some((code) => value.includes(code)))), registered.recoveryCodes);
            expect(persisted).toBe(false);
            await acknowledgeSecret(page, "/auth/login");
        }
        catch
        {
            await page.goto("/auth/login");
            throw new Error("Registration issuance assertion failed; sensitive details redacted");
        }
        phase = "draft creation";
        const originalToken = await login(page, email, password);
        await page.goto("/requests/new");
        await page.getByLabel("Request type (required)").selectOption({ label: "General request" });
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.getByLabel("Title", { exact: false }).fill(`Synthetic registration draft ${suffix}`);
        await page.getByLabel("Justification", { exact: false }).fill("Synthetic registration and trusted department journey.");
        const draftResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/requests") && response.request().method() === "POST");
        await page.getByRole("button", { name: "Save Draft", exact: true }).click();
        const draft = await (await draftResponse).json() as { id: string; status: string };
        expect(draft.status).toBe("DRAFT");
        await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toHaveClass(/text-status-success/);

        phase = "administrator department creation";
        await login(admin, "admin@example.test", "Test-password-42!");
        await admin.goto("/admin/departments");
        await admin.getByRole("button", { name: "New department", exact: true }).click();
        await admin.getByRole("dialog").getByLabel("Department code").fill(`E2E_${suffix}`);
        await admin.getByRole("dialog").getByLabel("Department name").fill(`Synthetic department ${suffix}`);
        await admin.getByRole("button", { name: "Save department", exact: true }).click();
        await expect(admin.getByRole("dialog")).not.toBeVisible();
        await expect(admin.getByRole("status").filter({ hasText: "Department created." })).toHaveClass(/text-status-success/);
        await expect(admin.getByRole("table").getByText(`Synthetic department ${suffix}`, { exact: true })).toBeVisible();

        phase = "trusted assignment";
        await admin.goto("/admin/users");
        await admin.getByLabel("Search field").selectOption("email,displayName");
        await admin.getByLabel("Search users").fill(email);
        await admin.getByRole("button", { name: "Search", exact: true }).click();
        await admin.getByRole("link", { name: displayName, exact: true }).click();
        await chooseDepartment(admin);
        const assignment = admin.waitForResponse((response) => response.url().endsWith(`/users/${registered.user.id}/department`) && response.request().method() === "PUT");
        await admin.getByRole("button", { name: "Save department", exact: true }).click();
        expect((await assignment).status()).toBe(200);
        const revoked = await page.request.get(`${apiUrl.origin}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${originalToken}` } });
        expect(revoked.status()).toBe(401);
        await page.goto("/dashboard");
        await expect(page).toHaveURL(/\/auth\/login/);
        phase = "trusted departmental submission";
        const assignedToken = await login(page, email, password);
        await page.goto(`/requests/${draft.id}/edit`);
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.getByLabel("Category", { exact: false }).selectOption("OPERATIONS");
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect(page.getByLabel("Attach supporting file")).toBeVisible();
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.getByRole("button", { name: "Submit request", exact: true }).click();
        const submitted = page.waitForResponse((response) => response.url().endsWith("/submit") && response.request().method() === "POST");
        await page.getByRole("button", { name: "Confirm submission", exact: true }).click();
        expect((await submitted).status()).toBe(200);

        phase = "saved-code recovery";
        await page.goto("/auth/recover");
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page.getByLabel("Recovery code", { exact: true }).fill(registered.recoveryCodes[0]!);
        await page.getByLabel("New password", { exact: true }).fill(nextPassword);
        await page.getByLabel("Confirm password", { exact: true }).fill(nextPassword);
        await page.getByRole("button", { name: "Reset password", exact: true }).click();
        await expect(page).toHaveURL(/\/auth\/login(?:\?.*)?$/);
        expect((await page.request.get(`${apiUrl.origin}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${assignedToken}` } })).status()).toBe(401);
        await login(page, email, nextPassword);
        phase = "account security";
        await page.goto("/settings");
        await page.getByLabel("Current password", { exact: true }).fill(nextPassword);
        await page.getByLabel("New password", { exact: true }).fill(changedPassword);
        await page.getByLabel("Confirm new password", { exact: true }).fill(changedPassword);
        await page.getByRole("button", { name: "Change password", exact: true }).click();
        await expect(page).toHaveURL(/\/auth\/login(?:\?.*)?$/);
        await login(page, email, changedPassword);
        phase = "account security";
        await page.goto("/settings");
        await page.getByLabel("Current password", { exact: true }).fill(changedPassword);
        await page.getByRole("button", { name: "Generate new recovery codes", exact: true }).click();
        await acknowledgeSecret(page, "/settings");

        phase = "assisted recovery issuance";
        await admin.goto(`/admin/users/${registered.user.id}`);
        await admin.getByLabel("Verification attestation", { exact: true }).fill("Independent synthetic claimant verification completed outside the application.");
        await admin.getByLabel("Recovery reason", { exact: true }).fill("Synthetic user has lost all saved codes.");
        await admin.getByRole("checkbox", { name: /I independently verified/ }).check();
        const grantResponse = admin.waitForResponse((response) => response.url().endsWith("/recovery-grants") && response.request().method() === "POST");
        await admin.getByRole("button", { name: "Issue reset grant", exact: true }).click();
        const grant = await (await grantResponse).json() as { oneTimeCode: string | null };
        if (grant.oneTimeCode) sensitiveValues.push(grant.oneTimeCode);
        try
        {
            expect(typeof grant.oneTimeCode === "string").toBe(true);
            await acknowledgeSecret(admin, "/admin/users");
        }
        catch
        {
            phase = "trusted assignment";
        await admin.goto("/admin/users");
            throw new Error("Assisted issuance display failed; sensitive details redacted");
        }
        phase = "assisted redemption";
        await page.goto("/auth/assisted-reset");
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page.getByLabel("One-time administrator code", { exact: true }).fill(grant.oneTimeCode!);
        await page.getByLabel("New password", { exact: true }).fill(assistedPassword);
        await page.getByLabel("Confirm password", { exact: true }).fill(assistedPassword);
        await page.getByRole("button", { name: "Reset password", exact: true }).click();
        await expect(page).toHaveURL(/\/auth\/login(?:\?.*)?$/);
        const finalToken = await login(page, email, assistedPassword);
        phase = "assisted recovery issuance";
        await admin.goto(`/admin/users/${registered.user.id}`);
        await admin.getByRole("checkbox", { name: "Active account", exact: true }).uncheck();
        const disabled = admin.waitForResponse((response) => response.url().endsWith(`/users/${registered.user.id}`) && response.request().method() === "PATCH");
        await admin.getByRole("button", { name: "Save profile", exact: true }).click();
        expect((await disabled).status()).toBe(200);
        await expect(admin.getByRole("status").filter({ hasText: "User changes saved." })).toHaveClass(/text-status-success/);
        expect((await page.request.get(`${apiUrl.origin}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${finalToken}` } })).status()).toBe(401);

        phase = "trusted assignment";
        await admin.goto("/admin/users");
        await admin.getByRole("button", { name: "New user", exact: true }).click();
        const manualEmail = `manual-${suffix}@example.test`;
        await admin.getByRole("dialog", { name: "Create user" }).getByLabel("Display name", { exact: true }).fill(`Synthetic manual ${suffix}`);
        await admin.getByRole("dialog", { name: "Create user" }).getByLabel("Email", { exact: true }).fill(manualEmail);
        await admin.getByLabel("Initial password", { exact: true }).fill(password);
        await admin.getByRole("dialog", { name: "Create user" }).getByRole("button", { name: "Create user", exact: true }).click();
        await expect(admin).toHaveURL(/\/admin\/users\/[0-9a-f-]+$/);
        await expect(admin.getByRole("status").filter({ hasText: "User created." })).toHaveClass(/text-status-success/);
        await login(manual, manualEmail, password);
    }
    catch (error)
    {
        let message = error instanceof Error ? error.message : "Account journey failed";
        for (const value of sensitiveValues) message = message.split(value).join("[REDACTED]");
        throw new Error(`Account journey failed during ${phase}: ${message}`);
    }
    finally
    {
        // Remove any transient secret DOM before Playwright builds failure context.
        for (const current of [page, admin, manual])
        {
            if (!current.isClosed()) await current.goto("/auth/login").catch(() =>
{});
        }
        await adminContext.close().catch(() =>
{});
        await manualContext.close().catch(() =>
{});
    }
});
