import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, test, vi } from "vitest";
import { PublicAccountPage } from "../../app/modules/accounts/PublicAccountPage";
import { OneTimeSecrets } from "../../app/modules/accounts/OneTimeSecrets";
import { accountApi } from "../../app/api/accounts";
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
