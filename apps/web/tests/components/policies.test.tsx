import { createApprovalPolicySchema, createAssignmentRuleSchema, createBudgetPolicySchema } from "@workflow/contracts";
import { configurationError } from "../../app/modules/admin/policies/configurationError";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { translate } from "../../app/lib/i18n";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { ApprovalPolicyDTO, AssignmentRuleDTO, UserRole } from "@workflow/contracts";
import { ApprovalPolicyEditorPage } from "../../app/modules/admin/policies/ApprovalPolicyEditorPage";
import { ConfigurationListPage } from "../../app/modules/admin/policies/ConfigurationListPage";
import { ConfigurationLookup } from "../../app/modules/admin/policies/ConfigurationLookup";
import { ConfigurationReference } from "../../app/modules/admin/policies/ConfigurationReference";
import { ApiFailure } from "../../app/api/errors";
import { configurationApi } from "../../app/api/configuration";
import { searchConfiguration, policyAction, lookupSelection, lookupConfiguration } from "../../app/services/configurationService";
let roles: UserRole[] = ["ADMINISTRATOR"];
const show = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
beforeAll(() =>
{
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement)
    {
        this.open = true;
    } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement)
    {
        this.open = false;
    } });
});
afterAll(() =>
{
    if (show) Object.defineProperty(HTMLDialogElement.prototype, "showModal", show);
    else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    if (close) Object.defineProperty(HTMLDialogElement.prototype, "close", close);
    else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
});
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => ({ generation: 0, user: { id: "admin", roles } }) }));
vi.mock("../../app/services/configurationService", async () =>
{
    const actual = await vi.importActual<typeof import("../../app/services/configurationService")>("../../app/services/configurationService");
    return { ...actual, searchConfiguration: vi.fn(), policyAction: vi.fn(), lookupSelection: vi.fn(), lookupConfiguration: vi.fn() };
});
const policy: ApprovalPolicyDTO = {
    id: "11111111-1111-4111-8111-111111111111", code: "ROUTING", typeId: "22222222-2222-4222-8222-222222222222",
    versionId: null, versionNumber: null, isPublished: false, isEnabled: true, priority: 10,
    departmentId: null, minAmount: null, maxAmount: null, version: 0,
    stages: [{ stageNumber: 1, reviewerAssignmentKeys: ["review"], slaBusinessMinutes: 480 }],
};
const pagination = { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasNext: false, hasPrevious: false };
function renderEditor(id = policy.id)
{
    return render(<RouterProvider router={createMemoryRouter([{ path: "/admin/approval-policies/:id", element: <ApprovalPolicyEditorPage /> }], { initialEntries: [`/admin/approval-policies/${id}`] })} />);
}
beforeEach(() =>
{
    vi.clearAllMocks();
    roles = ["ADMINISTRATOR"];
    vi.mocked(searchConfiguration).mockResolvedValue({ items: [policy], pagination });
    vi.mocked(lookupSelection).mockImplementation(async (_kind, id) => ({ id, label: `Label ${id}` }));
});
test("PRB-AC-05 nonadmin cannot load policy or configuration directory", () =>
{
    roles = ["REQUESTER"];
    const { unmount } = renderEditor();
    expect(screen.getByRole("alert")).toHaveTextContent("Administrator access required");
    unmount();
    render(<ConfigurationListPage kind="reviewer-assignments" />);
    expect(searchConfiguration).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Administrator access required");
});
test("PRB-AC-02/08 local preview handles temporarily invalid money without crashing or calling simulation API", async () =>
{
    const user = userEvent.setup();
    renderEditor();
    await screen.findByRole("heading", { name: "Policy ROUTING" });
    await user.type(screen.getByLabelText("Sample amount"), "20.20");
    expect(screen.getByRole("complementary")).toHaveTextContent("Amount matches");
    await user.type(screen.getByLabelText("Minimum amount (inclusive, optional)"), "invalid");
    expect(screen.getByRole("complementary")).toHaveTextContent("Local explanation only");
    await user.click(screen.getByRole("button", { name: "Add stage 2" }));
    expect(screen.getByRole("heading", { name: "Stage 2 — ALL must approve" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add stage 3" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish version" })).toBeDisabled();
    expect(policyAction).not.toHaveBeenCalled();
});
test("PRB-AC-09 stale draft save keeps edits and offers explicit reload", async () =>
{
    const user = userEvent.setup();
    vi.mocked(policyAction).mockRejectedValue(new ApiFailure({ kind: "http", status: 409, code: "CONFLICT", message: "Request conflict" }));
    renderEditor();
    await screen.findByRole("heading", { name: "Policy ROUTING" });
    const priority = screen.getByLabelText("Numeric priority");
    await user.clear(priority);
    await user.type(priority, "99");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The operation conflicts with the current state. Reload and try again.");
    expect(priority).toHaveValue(99);
    vi.mocked(searchConfiguration).mockResolvedValue({ items: [{ ...policy, priority: 20, version: 1 }], pagination });
    await user.click(screen.getByRole("button", { name: "Reload server version" }));
    await waitFor(() => expect(screen.getByLabelText("Numeric priority")).toHaveValue(20));
});
test("PRB-AC-01 published form stays read-only without perpetual busy state", async () =>
{
    vi.mocked(searchConfiguration).mockResolvedValue({ items: [{ ...policy, isPublished: true, versionId: "33333333-3333-4333-8333-333333333333", versionNumber: 1 }], pagination });
    renderEditor();
    await screen.findByRole("heading", { name: "Policy ROUTING" });
    expect(screen.getByLabelText("Numeric priority")).toBeDisabled();
    expect(screen.getByLabelText("Sample amount")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Branch new draft" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
});
test("PRB-AC-04 existing assignment key is read-only and omitted from PATCH payloads", async () =>
{
    const user = userEvent.setup();
    const assignment: AssignmentRuleDTO = {
        id: "44444444-4444-4444-8444-444444444444", key: "DEPT_REVIEW", departmentId: null,
        reviewerUserIds: ["55555555-5555-4555-8555-555555555555"], isActive: true, version: 0,
    };
    const updated: AssignmentRuleDTO = { ...assignment, version: 1 };
    vi.mocked(searchConfiguration).mockResolvedValue({ items: [assignment], pagination });
    const spy = vi.spyOn(configurationApi, "assignment").mockResolvedValue(updated);
    try
    {
        render(<ConfigurationListPage kind="reviewer-assignments" />);
        const editButtons = await screen.findAllByRole("button", { name: "Edit DEPT_REVIEW" });
        await user.click(editButtons[0]!);
        const keyInput = screen.getByLabelText("Assignment key");
        expect(keyInput).toHaveValue("DEPT_REVIEW");
        expect(keyInput).toHaveAttribute("readonly");
        await user.type(keyInput, "_RENAMED");
        expect(keyInput).toHaveValue("DEPT_REVIEW");
        await user.click(screen.getByRole("button", { name: "Save configuration" }));
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
        const [calledId, payload] = spy.mock.calls[0]!;
        expect(calledId).toBe(assignment.id);
        expect(payload).toEqual({ expectedVersion: 0, departmentId: null, reviewerUserIds: assignment.reviewerUserIds, isActive: true });
        expect(payload).not.toHaveProperty("key");
        await user.click(screen.getByRole("button", { name: "New assignment" }));
        expect(screen.getByLabelText("Assignment key")).not.toHaveAttribute("readonly");
    }
    finally
    {
        spy.mockRestore();
    }
});


test("configuration failure follows language without repeating fetch", async () =>
{
    const user = userEvent.setup();
    vi.mocked(searchConfiguration).mockRejectedValue(new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "Unavailable", requestId: "config-id" }));
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/", element: <ConfigurationListPage kind="approval-policies" /> }])} /></PreferencesProvider>);
    expect(await screen.findByText(/config-id/)).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByText(/config-id/)).toHaveTextContent(translate("th", "errors.SERVICE_UNAVAILABLE"));
    expect(searchConfiguration).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByText(/config-id/)).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(searchConfiguration).toHaveBeenCalledTimes(1);
});


test("configuration pending failure uses current language without restarting", async () =>
{
    let reject!: (reason: unknown) => void;
    vi.mocked(searchConfiguration).mockReturnValue(new Promise((_resolve, rejectPromise) =>
    {
        reject = rejectPromise;
    }));
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/", element: <ConfigurationListPage kind="approval-policies" /> }])} /></PreferencesProvider>);
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    reject(new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "Unavailable", requestId: "pending-id" }));
    expect(await screen.findByText(/pending-id/)).toHaveTextContent(translate("th", "errors.SERVICE_UNAVAILABLE"));
    expect(searchConfiguration).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByText(/pending-id/)).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(searchConfiguration).toHaveBeenCalledTimes(1);
});


test("ConfigurationLookup preserves dialog, search input, and selection while updating localized labels and errors without refetches", async () =>
{
    const user = userEvent.setup();
    vi.mocked(lookupSelection).mockResolvedValue({
        id: "type-1",
        label: "ONE — One",
        code: "ONE",
        name: { en: "One", th: "หนึ่ง" },
    });
    vi.mocked(lookupConfiguration)
        .mockResolvedValueOnce({
            items: [
                { id: "type-1", label: "ONE — One", code: "ONE", name: { en: "One", th: "หนึ่ง" } },
                { id: "type-2", label: "TWO — Two", code: "TWO", name: { en: "Two", th: "สอง" } },
            ],
            pagination,
        })
        .mockRejectedValueOnce(new ApiFailure({
            kind: "http",
            status: 503,
            code: "SERVICE_UNAVAILABLE",
            message: "Unavailable",
            requestId: "lookup-req-1",
        }));

    render(
        <PreferencesProvider initialLanguage="en">
            <LanguageControl />
            <ConfigurationLookup label="Request types" kind="types" values={["type-1"]} multiple onChange={vi.fn()} />
        </PreferencesProvider>,
    );

    expect(await screen.findByText("ONE — One")).toBeVisible();
    expect(lookupSelection).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: translate("en", "admin.chooseLabel", { label: "request types" }) }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findAllByText("TWO — Two")).not.toHaveLength(0);
    expect(lookupConfiguration).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getAllByRole("button", { name: /Select TWO — Two/ })[0]!);
    expect(within(dialog).getByText(translate("en", "admin.selectedCount", { count: 2 }))).toBeVisible();

    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(screen.getAllByText("ONE — หนึ่ง")).toHaveLength(2);
    expect(within(dialog).getAllByText("TWO — สอง")).not.toHaveLength(0);
    expect(within(dialog).getByText(translate("th", "admin.selectedCount", { count: 2 }))).toBeVisible();
    expect(lookupSelection).toHaveBeenCalledTimes(1);
    expect(lookupConfiguration).toHaveBeenCalledTimes(1);

    const searchInput = within(dialog).getByLabelText(translate("th", "admin.searchLabel", { label: "request types" }));
    await user.type(searchInput, "err");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(translate("th", "errors.SERVICE_UNAVAILABLE"));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("lookup-req-1");
    expect(lookupConfiguration).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(within(dialog).getByLabelText(translate("en", "admin.searchLabel", { label: "request types" }))).toHaveValue("err");
    expect(screen.getByText("ONE — One")).toBeVisible();
    expect(within(dialog).getByText(translate("en", "admin.selectedCount", { count: 2 }))).toBeVisible();
    expect(within(dialog).getByRole("alert")).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("lookup-req-1");
    expect(lookupSelection).toHaveBeenCalledTimes(1);
    expect(lookupConfiguration).toHaveBeenCalledTimes(2);
});


test("ConfigurationReference updates localized type label across en -> th -> en without refetching", async () =>
{
    const user = userEvent.setup();
    vi.mocked(lookupSelection).mockResolvedValue({
        id: "type-1",
        label: "ONE — One",
        code: "ONE",
        name: { en: "One", th: "หนึ่ง" },
    });

    render(
        <PreferencesProvider initialLanguage="en">
            <LanguageControl />
            <ConfigurationReference kind="types" id="type-1" />
        </PreferencesProvider>,
    );

    expect(await screen.findByText("ONE — One")).toBeVisible();
    expect(lookupSelection).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByText("ONE — หนึ่ง")).toBeVisible();
    expect(lookupSelection).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByText("ONE — One")).toBeVisible();
    expect(lookupSelection).toHaveBeenCalledTimes(1);
});

test.each([
    [createApprovalPolicySchema.safeParse({ code: "", typeId: "", priority: 0, stages: [{ stageNumber: 1, reviewerAssignmentKeys: [] }] }), ["Policy code", "Request type", "Stage 1 assignment keys"], ["typeId", "reviewerAssignmentKeys"]],
    [createAssignmentRuleSchema.safeParse({ key: "", reviewerUserIds: [], isActive: true }), ["Assignment key", "Eligible reviewers"], ["reviewerUserIds"]],
    [createBudgetPolicySchema.safeParse({ typeId: "", maxAmount: "", isActive: true }), ["Request type", "Maximum amount"], ["typeId", "maxAmount"]],
] as const)("configuration validation uses form labels and deduplicates field issues", (result, labels, rawFields) =>
{
    expect(result.success).toBe(false);
    const error = configurationError(result.error, "Fallback", "en");
    for (const label of labels) expect(error.split(label)).toHaveLength(2);
    for (const rawField of rawFields) expect(error).not.toContain(rawField);
});
