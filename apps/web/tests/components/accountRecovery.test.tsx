import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, test, vi } from "vitest";
import { PublicAccountPage } from "../../app/modules/accounts/PublicAccountPage";
import { OneTimeSecrets } from "../../app/modules/accounts/OneTimeSecrets";
import { accountApi } from "../../app/api/accounts";
import { ApiFailure } from "../../app/api/errors";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { meta as registerMeta } from "../../app/routes/auth/register";
const session = vi.hoisted(() => ({ generation: 1 }));
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => session }));
vi.mock("../../app/api/accounts", () => ({ accountApi: { register: vi.fn(), recover: vi.fn() } }));
beforeEach(() =>
{
    vi.resetAllMocks(); session.generation = 1;
});
test("one-time secret display requires acknowledgment and never writes browser storage", () =>
{
    const stored = vi.spyOn(Storage.prototype, "setItem"), done = vi.fn();
    render(<OneTimeSecrets values={["Synthetic-display-fixture"]} title="Save codes" description="Synthetic component state" onDone={done} />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(done).toHaveBeenCalledOnce(); expect(stored).not.toHaveBeenCalled();
    stored.mockRestore();
});
test("public registration captures one response without automatic retries and clears it on account generation change", async () =>
{
    vi.mocked(accountApi.register).mockResolvedValue({ recoveryCodes: Array.from({ length: 10 }, (_, index) => `Synthetic-component-code-${index}`), user: {} } as never);
    const view = render(<MemoryRouter><PublicAccountPage mode="register" /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Synthetic user" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "synthetic@example.test" } });
    fireEvent.change(screen.getByLabelText("Password", { exact: true }), { target: { value: "Synthetic-password-42!" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "Synthetic-password-42!" } });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));
    await screen.findByRole("region", { name: "One-time secrets" });
    expect(accountApi.register).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    session.generation++;
    view.rerender(<MemoryRouter><PublicAccountPage mode="register" /></MemoryRouter>);
    expect(screen.queryByRole("region", { name: "One-time secrets" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("");
});
test("an old-generation recovery response cannot end the new account session", async () =>
{
    let resolve!: () => void;
    vi.mocked(accountApi.recover).mockImplementationOnce(() => new Promise((done) =>
    {
        resolve = () => done({ message: "Synthetic completion" });
    }));
    const view = render(<MemoryRouter><PublicAccountPage mode="recover" /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "synthetic@example.test" } });
    fireEvent.change(screen.getByLabelText("Recovery code"), { target: { value: "Synthetic test proof" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "Synthetic-password-42!" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "Synthetic-password-42!" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(accountApi.recover).toHaveBeenCalledOnce());
    session.generation++;
    view.rerender(<MemoryRouter><PublicAccountPage mode="recover" /></MemoryRouter>);
    await act(async () => resolve());
    expect(screen.getByRole("heading", { name: "Recover your account" })).toBeVisible();
});

test("public account copy switches immediately while preserving an in-progress registration and one-time acknowledgment", async () =>
{
    vi.mocked(accountApi.register).mockResolvedValue({
        recoveryCodes: Array.from({ length: 10 }, (_, index) => `Synthetic-localized-code-${index}`),
        user: {
            id: "00000000-0000-4000-8000-000000000001",
            displayName: "Synthetic user",
            email: "synthetic@example.test",
            roles: ["REQUESTER"],
            isActive: true,
            department: null,
        },
    });
    render(<PreferencesProvider initialLanguage="en"><MemoryRouter><PublicAccountPage mode="register" /></MemoryRouter></PreferencesProvider>);
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Synthetic user" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "synthetic@example.test" } });
    fireEvent.change(screen.getByLabelText("Password", { exact: true }), { target: { value: "Synthetic-password-42!" } });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Passwords must match.");
    expect(accountApi.register).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("heading", { name: "สร้างบัญชี" })).toBeVisible();
    expect(document.title).toBe("สร้างบัญชี · ระบบจัดการคำขอและการอนุมัติ");
    expect(screen.getByLabelText("ชื่อที่แสดง")).toHaveValue("Synthetic user");
    expect(screen.getByLabelText("อีเมล")).toHaveValue("synthetic@example.test");
    expect(screen.getByRole("alert")).toHaveTextContent("รหัสผ่านทั้งสองช่องต้องตรงกัน");
    fireEvent.change(screen.getByLabelText("ยืนยันรหัสผ่าน"), { target: { value: "Synthetic-password-42!" } });
    fireEvent.click(screen.getByRole("button", { name: "สร้างบัญชี" }));
    expect(await screen.findByRole("region", { name: "รหัสที่แสดงเพียงครั้งเดียว" })).toBeVisible();
    expect(screen.getByRole("button", { name: "ดำเนินการต่อ" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("region", { name: "One-time secrets" })).toBeVisible();
    expect(screen.getByText("Synthetic-localized-code-0")).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    expect(accountApi.register).toHaveBeenCalledOnce();
});

test("recovery translates a stable API error and preserves the support ID without rendering server text", async () =>
{
    vi.mocked(accountApi.recover).mockRejectedValueOnce(new ApiFailure({
        kind: "http",
        status: 400,
        code: "RECOVERY_CREDENTIAL_INVALID",
        requestId: "synthetic-support-id",
        message: "Internal diagnostic text",
    }));
    render(<PreferencesProvider initialLanguage="en"><MemoryRouter><PublicAccountPage mode="recover" /></MemoryRouter></PreferencesProvider>);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "synthetic@example.test" } });
    fireEvent.change(screen.getByLabelText("Recovery code"), { target: { value: "Synthetic test proof" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "Synthetic-password-42!" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "Synthetic-password-42!" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The recovery credential is invalid or expired.");
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert).toHaveTextContent("รหัสกู้คืนไม่ถูกต้องหรือหมดอายุแล้ว");
    expect(alert).toHaveTextContent("synthetic-support-id");
    expect(alert).not.toHaveTextContent("Internal diagnostic text");
    expect(accountApi.recover).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "English" }));
});

test("registration uses English document metadata when root preferences are absent", () =>
{
    expect(registerMeta()).toEqual([{ title: "Create account · Workflow and Approval System" }]);
});
