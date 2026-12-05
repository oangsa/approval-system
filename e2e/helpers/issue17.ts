import { expect, type Page } from "@playwright/test";

export async function loginIssue17(page: Page, email = "requester-a@example.test")
{
    await page.goto("/auth/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill("Test-password-42!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
}

export async function logoutIssue17(page: Page, displayName = "Requester A")
{
    await page.getByRole("button", { name: displayName, exact: true }).click();
    await page.getByRole("region", { name: "Account details" }).getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/login$/);
}

export async function expectNoPageOverflow(page: Page)
{
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
