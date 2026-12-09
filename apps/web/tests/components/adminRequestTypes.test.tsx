import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { translate } from "../../app/lib/i18n";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { AdminRequestTypeDetail, AdminRequestTypeSummary, PublishedRequestType, RequestTypeDraftDto, UserRole } from "@workflow/contracts";
import { RequestTypesListPage } from "../../app/modules/admin/requestTypes/RequestTypesListPage";
import { RequestTypeEditorPage } from "../../app/modules/admin/requestTypes/RequestTypeEditorPage";
import { RequestTypePreview } from "../../app/modules/admin/requestTypes/RequestTypePreview";
import { requestTypeApi } from "../../app/api/requestTypes";
import { ApiFailure } from "../../app/api/errors";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";

let currentRoles: UserRole[] = ["ADMINISTRATOR"];
vi.mock("../../app/modules/auth/sessionContext", () => ({
    useSession: () => ({ generation: 1, user: { id: "admin-1", displayName: "Admin", roles: currentRoles } }),
}));

vi.mock("../../app/api/requestTypes", () => ({
    requestTypeApi: {
        searchAdmin: vi.fn(),
        readAdmin: vi.fn(),
        readVersion: vi.fn(),
        create: vi.fn(),
        patchDraft: vi.fn(),
        branchDraft: vi.fn(),
        publish: vi.fn(),
        enable: vi.fn(),
        disable: vi.fn(),
    },
}));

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

beforeEach(() =>
{
    currentRoles = ["ADMINISTRATOR"];
    vi.clearAllMocks();
});

const typeId = "11111111-1111-4111-8111-111111111111";
const versionId = "22222222-2222-4222-8222-222222222222";

const summaryItem: AdminRequestTypeSummary = {
    id: typeId,
    code: "PROCURE",
    name: { en: "Procurement", th: "จัดซื้อ" },
    isEnabled: true,
    monetary: true,
    supportsLineItems: true,
    version: 1,
    publishedVersionId: versionId,
    publishedVersionNumber: 1,
    publishedAt: "2026-11-25T00:00:00.000Z",
    hasDraft: true,
    updatedAt: "2026-11-25T00:00:00.000Z",
};

const detailItem: AdminRequestTypeDetail = {
    id: typeId,
    code: "PROCURE",
    isEnabled: true,
    version: 1,
    publishedVersion: {
        id: typeId,
        code: "PROCURE",
        name: { en: "Procurement", th: "จัดซื้อ" },
        versionId,
        versionNumber: 1,
        isEnabled: true,
        monetary: true,
        supportsLineItems: true,
        fields: [],
        publishedAt: "2026-11-25T00:00:00.000Z",
    },
    draft: {
        name: { en: "Procurement", th: "จัดซื้อ" },
        monetary: true,
        supportsLineItems: true,
        fields: [
            {
                key: "urgentFlag",
                kind: "BOOLEAN",
                label: { en: "Urgent?" },
                required: false,
            },
            {
                key: "reason",
                kind: "TEXT",
                label: { en: "Urgent reason", th: "เหตุผลด่วน" },
                required: false,
                visibleWhen: { all: [{ fieldKey: "urgentFlag", operator: "EQ", value: false }] },
                requiredWhen: { all: [{ fieldKey: "urgentFlag", operator: "PRESENT" }] },
            },
        ],
    },
    versions: [{ versionId, versionNumber: 1, publishedAt: "2026-11-25T00:00:00.000Z" }],
    createdAt: "2026-11-25T00:00:00.000Z",
    updatedAt: "2026-11-25T00:00:00.000Z",
};

test("UI-12 non-admin receives forbidden view without calling admin APIs", () =>
{
    currentRoles = ["REQUESTER"];
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Administrator access is required");
    expect(requestTypeApi.searchAdmin).not.toHaveBeenCalled();

    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/new", Component: RequestTypeEditorPage }], { initialEntries: ["/admin/request-types/new"] })} />);
    expect(requestTypeApi.create).not.toHaveBeenCalled();
});

test("UI-12 list page searches, disables with confirmation, and refreshes", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [summaryItem],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });
    vi.mocked(requestTypeApi.disable).mockResolvedValue({ ...summaryItem, isEnabled: false, version: 2 });

    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} />);

    expect(await screen.findAllByText("Procurement")).not.toHaveLength(0);
    await user.click(screen.getAllByRole("button", { name: "Disable" })[0]!);
    expect(screen.getByRole("dialog", { name: "Disable request type?" })).toBeVisible();
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Disable request type?");
    await user.click(screen.getByRole("button", { name: "Confirm disable" }));
    await waitFor(() => expect(requestTypeApi.disable).toHaveBeenCalledWith(typeId, { expectedVersion: 1 }, expect.any(String), 1));
});

test("Thai admin list localizes the confirmation and falls back to English metadata", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [{ ...summaryItem, name: { en: "Procurement" } }],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="th"><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    expect(await screen.findAllByText("Procurement")).not.toHaveLength(0);
    await user.click(screen.getAllByRole("button", { name: "ปิดใช้งาน" })[0]!);
    expect(screen.getByRole("dialog", { name: "ปิดใช้งานประเภทคำขอนี้หรือไม่" })).toBeVisible();
    expect(screen.getByRole("button", { name: "ยืนยันการปิดใช้งาน" })).toBeVisible();
});

test("Thai editor displays localized validation while preserving edits", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailItem);
    vi.mocked(requestTypeApi.patchDraft).mockRejectedValue(new ApiFailure({ kind: "http", status: 422, code: "VALIDATION_ERROR", message: "Invalid", details: [{ field: "name.en", code: "REQUIRED", message: "Required" }] }));
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="th"><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} /></PreferencesProvider>);

    const metadata = await screen.findByRole("region", { name: "ข้อมูลประเภทคำขอ" });
    const name = within(metadata).getByLabelText("ชื่อภาษาอังกฤษ (จำเป็น)");
    await user.clear(name);
    await user.type(name, "Edited");
    await user.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("โปรดกรอกข้อมูลในช่องนี้");
    expect(name).toHaveValue("Edited");
});

test("UI-12 editor supports add/reorder, live shared-evaluator preview, 422/409 draft preservation, and publish confirmation", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailItem);
    vi.mocked(requestTypeApi.patchDraft)
        .mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 422, code: "VALIDATION_ERROR", message: "Cyclic dependency", details: [{ field: "fields[0].key", code: "VALIDATION_ERROR", message: "Cyclic dependency" }] }))
        .mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 409, code: "CONFLICT", message: "Version conflict" }))
        .mockResolvedValueOnce({
            id: typeId,
            code: "PROCURE",
            name: { en: "Procurement Edited", th: "จัดซื้อ" },
            isEnabled: true,
            monetary: true,
            supportsLineItems: true,
            fields: detailItem.draft!.fields,
            version: 2,
            publishedVersionId: versionId,
            publishedVersionNumber: 1,
            updatedAt: "2026-11-25T01:00:00.000Z",
        } satisfies RequestTypeDraftDto);
    vi.mocked(requestTypeApi.publish).mockResolvedValue({
        ...detailItem.publishedVersion!,
        versionId: "33333333-3333-4333-8333-333333333333",
        versionNumber: 2,
    } satisfies PublishedRequestType);

    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} />);

    const nameInput = await screen.findByLabelText("English name (required)");
    expect(nameInput).toHaveValue("Procurement");

    // Live shared-evaluator preview reacts to boolean false as PRESENT.
    const preview = screen.getByRole("complementary", { name: "Live form preview" });
    const previewFlag = within(preview).getByLabelText("Urgent?");
    expect(within(preview).queryByLabelText(/Urgent reason/)).not.toBeInTheDocument();
    await user.selectOptions(previewFlag, "false");
    expect(within(preview).getByLabelText(/Urgent reason/)).toBeVisible();
    await user.selectOptions(within(preview).getByLabelText("Preview language"), "th");
    expect(within(preview).getByLabelText(/เหตุผลด่วน/)).toBeVisible();

    // Reorder field 2 up.
    await user.click(screen.getByRole("button", { name: "Move Urgent reason up" }));
    const fieldSections = screen.getAllByRole("region", { name: /^Field \d+:/ });
    expect(fieldSections[0]).toHaveAccessibleName("Field 1: Urgent reason");

    // Edit name, hit 422 and 409 while preserving editable input, then succeed on save.
    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste("Procurement Edited");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cyclic dependency");
    expect(nameInput).toHaveValue("Procurement Edited");

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Version conflict");
    expect(screen.getByRole("button", { name: "Reload latest" })).toBeVisible();
    expect(nameInput).toHaveValue("Procurement Edited");

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Draft saved.");

    // Publish requires confirmation dialog.
    await user.click(screen.getByRole("button", { name: "Publish version" }));
    expect(screen.getByRole("dialog", { name: "Publish immutable version 2?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Confirm publish" }));
    await waitFor(() => expect(requestTypeApi.publish).toHaveBeenCalledWith(typeId, { expectedVersion: 2 }, expect.any(String), 1));
});

const detailWithDecimalAndSelect: AdminRequestTypeDetail = {
    ...detailItem,
    draft: {
        name: { en: "Procurement" },
        monetary: true,
        supportsLineItems: false,
        fields: [
            {
                key: "amountCap",
                kind: "DECIMAL",
                label: { en: "Amount cap" },
                required: false,
            },
            {
                key: "category",
                kind: "SELECT",
                label: { en: "Category" },
                required: true,
                constraints: {
                    options: [
                        { value: "IT", label: { en: "IT" } },
                        { value: "OTHER", label: { en: "Other" } },
                    ],
                },
            },
            {
                key: "urgentFlag",
                kind: "BOOLEAN",
                label: { en: "Urgent?" },
                required: false,
            },
            {
                key: "note",
                kind: "TEXT",
                label: { en: "Note" },
                required: false,
                visibleWhen: {
                    all: [{ fieldKey: "amountCap", operator: "GT", value: "100.00" }],
                },
            },
        ],
    },
};

test("UI-12 ConditionBuilder preserves IN typing and surfaces incompatible operators", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailWithDecimalAndSelect);
    vi.mocked(requestTypeApi.disable).mockResolvedValue({ ...summaryItem, isEnabled: false, version: 2 });
    vi.mocked(requestTypeApi.patchDraft).mockResolvedValue({
        id: typeId,
        code: "PROCURE",
        name: { en: "Unsaved Name" },
        isEnabled: true,
        monetary: true,
        supportsLineItems: false,
        fields: detailWithDecimalAndSelect.draft!.fields,
        version: 3,
        publishedVersionId: versionId,
        publishedVersionNumber: 1,
        updatedAt: "2026-11-25T02:00:00.000Z",
    });

    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} />);

    await screen.findByLabelText("English name (required)");

    // Changing DECIMAL amountCap to TEXT surfaces GT (incompatible) instead of silently showing EQ.
    const amountKind = document.getElementById("fields[0].kind") as HTMLSelectElement;
    await user.selectOptions(amountKind, "TEXT");
    const noteOperator = document.getElementById("fields[3].visibleWhen.all.0.operator") as HTMLSelectElement;
    expect(noteOperator.value).toBe("GT");
    expect(within(noteOperator).getByRole("option", { name: "GT (incompatible)" })).toBeInTheDocument();

    // B04: typed IN membership controls for SELECT checkboxes, BOOLEAN checkboxes, and TEXT items preserving commas.
    const noteTarget = document.getElementById("fields[3].visibleWhen.all.0.field") as HTMLSelectElement;
    await user.selectOptions(noteTarget, "category");
    await user.selectOptions(noteOperator, "IN");
    const itCheckbox = document.getElementById("fields[3].visibleWhen.all.0.value.opt.0") as HTMLInputElement;
    const otherCheckbox = document.getElementById("fields[3].visibleWhen.all.0.value.opt.1") as HTMLInputElement;
    expect(itCheckbox).toBeChecked();
    expect(otherCheckbox).not.toBeChecked();
    await user.click(otherCheckbox);
    expect(otherCheckbox).toBeChecked();

    const noteSection = screen.getByRole("region", { name: "Field 4: Note" });
    await user.click(within(noteSection).getAllByRole("button", { name: "Add AND rule" })[1]!);
    const reqTarget = document.getElementById("fields[3].requiredWhen.all.0.field") as HTMLSelectElement;
    const reqOperator = document.getElementById("fields[3].requiredWhen.all.0.operator") as HTMLSelectElement;
    await user.selectOptions(reqTarget, "urgentFlag");
    await user.selectOptions(reqOperator, "IN");
    const trueCheckbox = document.getElementById("fields[3].requiredWhen.all.0.value.true") as HTMLInputElement;
    const falseCheckbox = document.getElementById("fields[3].requiredWhen.all.0.value.false") as HTMLInputElement;
    expect(trueCheckbox).toBeChecked();
    await user.click(falseCheckbox);
    expect(falseCheckbox).toBeChecked();

    // Also add a TEXT IN rule with comma-containing values via Add value.
    await user.click(within(noteSection).getAllByRole("button", { name: "Add AND rule" })[0]!);
    const textTarget = document.getElementById("fields[3].visibleWhen.all.1.field") as HTMLSelectElement;
    const textOperator = document.getElementById("fields[3].visibleWhen.all.1.operator") as HTMLSelectElement;
    await user.selectOptions(textTarget, "amountCap");
    await user.selectOptions(textOperator, "IN");
    const firstTextValue = document.getElementById("fields[3].visibleWhen.all.1.value") as HTMLInputElement;
    // Paste fixture words, but type the comma to verify IN values do not split while editing.
    await user.click(firstTextValue);
    await user.paste("Bangkok");
    await user.type(firstTextValue, ",");
    await user.paste(" Thailand");
    await user.click(within(noteSection).getByRole("button", { name: "Add value" }));
    const secondTextValue = document.getElementById("fields[3].visibleWhen.all.1.value.1") as HTMLInputElement;
    await user.click(secondTextValue);
    await user.paste("Chiang Mai, Thailand");

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(requestTypeApi.patchDraft).toHaveBeenCalledWith(
        typeId,
        expect.objectContaining({
            expectedVersion: 1,
            name: { en: "Procurement" },
            fields: expect.arrayContaining([
                expect.objectContaining({
                    key: "note",
                    visibleWhen: {
                        all: [
                            { fieldKey: "category", operator: "IN", value: ["IT", "OTHER"] },
                            { fieldKey: "amountCap", operator: "IN", value: ["Bangkok, Thailand", "Chiang Mai, Thailand"] },
                        ],
                    },
                    requiredWhen: { all: [{ fieldKey: "urgentFlag", operator: "IN", value: [true, false] }] },
                }),
            ]),
        }),
        expect.any(String),
        1,
    ));
});

test("UI-12 Disable keeps unsaved draft edits and updates the version", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailWithDecimalAndSelect);
    vi.mocked(requestTypeApi.disable).mockResolvedValue({ ...summaryItem, isEnabled: false, version: 2 });
    vi.mocked(requestTypeApi.patchDraft).mockResolvedValue({
        ...summaryItem,
        name: { en: "Unsaved Name" },
        monetary: true,
        supportsLineItems: false,
        fields: detailWithDecimalAndSelect.draft!.fields,
        version: 3,
        publishedVersionId: versionId,
        publishedVersionNumber: 1,
        updatedAt: "2026-11-25T02:00:00.000Z",
    });
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} />);
    const nameInput = await screen.findByLabelText("English name (required)");
    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste("Unsaved Name");
    const noteOperator = document.getElementById("fields[3].visibleWhen.all.0.operator") as HTMLSelectElement;
    await user.selectOptions(noteOperator, "GTE");
    await user.click(screen.getByRole("button", { name: "Disable" }));
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Disable request type?");
    await user.click(screen.getByRole("button", { name: "Confirm disable" }));
    await waitFor(() => expect(requestTypeApi.disable).toHaveBeenCalledWith(typeId, { expectedVersion: 1 }, expect.any(String), 1));
    expect(nameInput).toHaveValue("Unsaved Name");
    expect(noteOperator).toHaveValue("GTE");
    expect(requestTypeApi.readAdmin).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(requestTypeApi.patchDraft).toHaveBeenCalledWith(typeId, expect.objectContaining({
        expectedVersion: 2,
        name: { en: "Unsaved Name" },
        fields: expect.arrayContaining([expect.objectContaining({
            key: "note",
            visibleWhen: { all: [{ fieldKey: "amountCap", operator: "GTE", value: "100.00" }] },
        })]),
    }), expect.any(String), 1));
});

test("B03 RequestTypePreview treats inherited Object.prototype field keys such as constructor as unset", async () =>
{
    const user = userEvent.setup();
    render(
        <RequestTypePreview
            code="PROTO"
            definition={{
                name: { en: "Prototype safety" },
                monetary: false,
                supportsLineItems: false,
                fields: [
                    { key: "constructor", kind: "TEXT", label: { en: "Constructor" }, required: false },
                    { key: "dependent", kind: "TEXT", label: { en: "Dependent" }, required: true, visibleWhen: { all: [{ fieldKey: "constructor", operator: "PRESENT" }] } },
                ],
            }}
        />,
    );

    const constructorInput = screen.getByLabelText("Constructor");
    expect(constructorInput).toHaveValue("");
    expect(screen.queryByLabelText(/Dependent/)).not.toBeInTheDocument();

    await user.type(constructorInput, "custom");
    expect(screen.getByLabelText(/Dependent/)).toBeVisible();
});

test("UI-12 list page Published only filter requires hasDraft=false and Reset filters recovers empty matches", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 0, totalCount: 0, hasPrevious: false, hasNext: false },
    });

    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} />);

    await screen.findByText("No request types configured yet.");
    await user.click(screen.getByRole("button", { name: /^Filters$/ }));
    const filters = screen.getByRole("dialog", { name: "Advanced filters" });
    await user.selectOptions(within(filters).getByRole("combobox", { name: /^Draft state$/ }), "published");
    await user.click(within(filters).getByRole("button", { name: /^Apply filters$/ }));

    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({
            search: [
                { name: "isPublished", condition: "EQUAL", value: true },
                { name: "hasDraft", condition: "EQUAL", value: false },
            ],
        }),
        expect.any(AbortSignal),
        1,
    ));
    expect(await screen.findByText("No request types match your filters.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: [] }),
        expect.any(AbortSignal),
        1,
    ));
});

test("language changes preserve unsaved admin fields without rereading the record", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailItem);
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} /></PreferencesProvider>);
    const metadata = await screen.findByRole("region", { name: "Type metadata" });
    const name = within(metadata).getByLabelText("English name (required)");
    await user.clear(name);
    await user.click(name);
    await user.paste("Unsaved localized name");
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    const translatedMetadata = await screen.findByRole("region", { name: "ข้อมูลประเภทคำขอ" });
    expect(within(translatedMetadata).getByLabelText("ชื่อภาษาอังกฤษ (จำเป็น)")).toHaveValue("Unsaved localized name");
    expect(requestTypeApi.readAdmin).toHaveBeenCalledTimes(1);
});


test("request type validation feedback follows language while retaining draft", async () =>
{
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/new", Component: RequestTypeEditorPage }], { initialEntries: ["/admin/request-types/new"] })} /></PreferencesProvider>);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Fix the highlighted validation");
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("alert")).not.toHaveTextContent("Fix the highlighted validation");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Fix the highlighted validation");
});


test("pending administrator success follows language and keeps edits", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailWithDecimalAndSelect);
    let resolve!: (value: AdminRequestTypeSummary) => void;
    vi.mocked(requestTypeApi.disable).mockReturnValue(new Promise((done) =>
    {
        resolve = done;
    }));
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} /></PreferencesProvider>);
    const name = await screen.findByLabelText("English name (required)");
    await user.clear(name);
    await user.type(name, "Retained edit");
    await user.click(screen.getByRole("button", { name: "Disable" }));
    await user.click(screen.getByRole("button", { name: "Confirm disable" }));
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    resolve({ ...summaryItem, isEnabled: false, version: 2 });
    expect(await screen.findByRole("status")).toHaveTextContent("ปิดใช้งาน");
    expect(within(screen.getByRole("region", { name: "ข้อมูลประเภทคำขอ" })).getByLabelText("ชื่อภาษาอังกฤษ (จำเป็น)")).toHaveValue("Retained edit");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("status")).toHaveTextContent("disabled");
    expect(requestTypeApi.disable).toHaveBeenCalledTimes(1);
    expect(requestTypeApi.readAdmin).toHaveBeenCalledTimes(1);
});


test("created draft navigation feedback follows language", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailItem);
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [{ pathname: `/admin/request-types/${typeId}`, state: { statusMessage: { key: "admin.draftCreated" } } }] })} /></PreferencesProvider>);
    expect(await screen.findByText("Draft created.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("status")).toHaveTextContent("สร้างฉบับร่างแล้ว");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("status")).toHaveTextContent("Draft created.");
    expect(requestTypeApi.readAdmin).toHaveBeenCalledTimes(1);
});


test("inline field validation follows language without clearing the configured field", async () =>
{
    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/new", Component: RequestTypeEditorPage }], { initialEntries: ["/admin/request-types/new"] })} /></PreferencesProvider>);
    await user.click(screen.getByRole("button", { name: "Add field" }));
    const key = screen.getByLabelText("Field key (required)");
    await user.clear(key);
    await user.type(key, "BAD!");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    const fieldSection = key.closest<HTMLElement>("section")!;
    expect(fieldSection).toHaveTextContent("Field key must start with a lowercase letter");
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(fieldSection).not.toHaveTextContent("Field key must start with a lowercase letter");
    expect(within(fieldSection).getAllByText(/รหัสช่องข้อมูลต้องขึ้นต้น/)).toHaveLength(2);
    expect(key).toHaveValue("BAD!");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(within(fieldSection).getAllByText(/Field key must start with a lowercase letter/)).toHaveLength(2);
    expect(requestTypeApi.create).not.toHaveBeenCalled();
});


test("IR-07A Thai admin list renders accessible sort buttons for Code and Name with initial code asc", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [summaryItem],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });

    render(<PreferencesProvider initialLanguage="th"><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    expect(await screen.findAllByText("จัดซื้อ")).not.toHaveLength(0);
    const codeButton = screen.getByRole("button", { name: "รหัส" });
    const nameButton = screen.getByRole("button", { name: "ชื่อ" });
    expect(codeButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
    expect(nameButton.closest("th")).toHaveAttribute("aria-sort", "none");
});


test("IR-07B Thai admin list toggles Code sort order and resets pageNumber to 1 from page 2", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockImplementation(async (query) => ({
        items: [summaryItem],
        pagination: {
            currentPage: query.pageNumber ?? 1,
            pageSize: query.pageSize ?? 20,
            totalPages: 2,
            totalCount: 25,
            hasPrevious: (query.pageNumber ?? 1) > 1,
            hasNext: (query.pageNumber ?? 1) < 2,
        },
    }));

    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="th"><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    expect(await screen.findAllByText("จัดซื้อ")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ pageNumber: 2, orderBy: "code asc" }),
        expect.any(AbortSignal),
        1,
    ));

    await user.click(screen.getByRole("button", { name: "รหัส" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ pageNumber: 1, orderBy: "code desc" }),
        expect.any(AbortSignal),
        1,
    ));
    expect(screen.getByRole("button", { name: "รหัส" }).closest("th")).toHaveAttribute("aria-sort", "descending");

    await user.click(screen.getByRole("button", { name: "รหัส" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ pageNumber: 1, orderBy: "code asc" }),
        expect.any(AbortSignal),
        1,
    ));
    expect(screen.getByRole("button", { name: "รหัส" }).closest("th")).toHaveAttribute("aria-sort", "ascending");
});


test("IR-07C Thai admin list sends canonical name sort fields instead of Thai labels", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [summaryItem],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });

    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="th"><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    expect(await screen.findAllByText("จัดซื้อ")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "ชื่อ" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ orderBy: "name asc" }),
        expect.any(AbortSignal),
        1,
    ));
    expect(screen.getByRole("button", { name: "ชื่อ" }).closest("th")).toHaveAttribute("aria-sort", "ascending");

    await user.click(screen.getByRole("button", { name: "ชื่อ" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ orderBy: "name desc" }),
        expect.any(AbortSignal),
        1,
    ));
    expect(screen.getByRole("button", { name: "ชื่อ" }).closest("th")).toHaveAttribute("aria-sort", "descending");
});


test("IR-07D switching English -> Thai -> English preserves active Name sort and button accessibility", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [summaryItem],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });

    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    expect(await screen.findAllByText("Procurement")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Name" }));
    await waitFor(() => expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ orderBy: "name asc" }),
        expect.any(AbortSignal),
        1,
    ));
    expect(screen.getByRole("button", { name: "Name" }).closest("th")).toHaveAttribute("aria-sort", "ascending");

    await user.click(screen.getByRole("button", { name: "ไทย" }));
    const thaiNameButton = await screen.findByRole("button", { name: "ชื่อ" });
    expect(thaiNameButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("button", { name: "รหัส" }).closest("th")).toHaveAttribute("aria-sort", "none");

    await user.click(screen.getByRole("button", { name: "English" }));
    const englishNameButton = await screen.findByRole("button", { name: "Name" });
    expect(englishNameButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("button", { name: "Code" }).closest("th")).toHaveAttribute("aria-sort", "none");
    expect(requestTypeApi.searchAdmin).toHaveBeenLastCalledWith(
        expect.objectContaining({ orderBy: "name asc" }),
        expect.any(AbortSignal),
        1,
    );
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(2);
});


test("list-load failure translates across en -> th -> en without extra searchAdmin calls", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockRejectedValue(
        new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "Unavailable", requestId: "list-req-1" }),
    );

    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(alert).toHaveTextContent("list-req-1");
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("alert")).toHaveTextContent(translate("th", "errors.SERVICE_UNAVAILABLE"));
    expect(screen.getByRole("alert")).toHaveTextContent("list-req-1");
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("alert")).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(screen.getByRole("alert")).toHaveTextContent("list-req-1");
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(1);
});


test("toggle disable failure translates across en -> th -> en without extra API calls", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [summaryItem],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });
    vi.mocked(requestTypeApi.disable).mockRejectedValue(
        new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "Unavailable", requestId: "toggle-req-1" }),
    );

    const user = userEvent.setup();
    render(<PreferencesProvider initialLanguage="en"><LanguageControl /><RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} /></PreferencesProvider>);

    expect(await screen.findAllByText("Procurement")).not.toHaveLength(0);
    await user.click(screen.getAllByRole("button", { name: "Disable" })[0]!);
    await user.click(screen.getByRole("button", { name: "Confirm disable" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(alert).toHaveTextContent("toggle-req-1");
    expect(requestTypeApi.disable).toHaveBeenCalledTimes(1);
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("alert")).toHaveTextContent(translate("th", "errors.SERVICE_UNAVAILABLE"));
    expect(screen.getByRole("alert")).toHaveTextContent("toggle-req-1");
    expect(requestTypeApi.disable).toHaveBeenCalledTimes(1);
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("alert")).toHaveTextContent(translate("en", "errors.SERVICE_UNAVAILABLE"));
    expect(screen.getByRole("alert")).toHaveTextContent("toggle-req-1");
    expect(requestTypeApi.disable).toHaveBeenCalledTimes(1);
    expect(requestTypeApi.searchAdmin).toHaveBeenCalledTimes(1);
});

test("RequestTypesListPage toggleDialog traps Tab and Shift+Tab within dialog controls", async () =>
{
    vi.mocked(requestTypeApi.searchAdmin).mockResolvedValue({
        items: [summaryItem],
        pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
    });
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types", Component: RequestTypesListPage }], { initialEntries: ["/admin/request-types"] })} />);
    expect(await screen.findAllByText("Procurement")).not.toHaveLength(0);
    await user.click(screen.getAllByRole("button", { name: "Disable" })[0]!);
    const dialog = screen.getByRole("dialog", { name: "Disable request type?" });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    const confirm = within(dialog).getByRole("button", { name: "Confirm disable" });
    cancel.focus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
});

test("RequestTypeEditorPage publishDialog and toggleDialog trap Tab and Shift+Tab within dialog controls", async () =>
{
    vi.mocked(requestTypeApi.readAdmin).mockResolvedValue(detailItem);
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: "/admin/request-types/:id", Component: RequestTypeEditorPage }], { initialEntries: [`/admin/request-types/${typeId}`] })} />);
    await screen.findByLabelText("English name (required)");

    await user.click(screen.getByRole("button", { name: "Publish version" }));
    const publishDialog = screen.getByRole("dialog", { name: "Publish immutable version 2?" });
    const publishCancel = within(publishDialog).getByRole("button", { name: "Cancel" });
    const publishConfirm = within(publishDialog).getByRole("button", { name: "Confirm publish" });
    publishCancel.focus();
    await user.tab({ shift: true });
    expect(publishConfirm).toHaveFocus();
    await user.tab();
    expect(publishCancel).toHaveFocus();
    await user.click(publishCancel);

    await user.click(screen.getByRole("button", { name: "Disable" }));
    const toggleDialog = screen.getByRole("dialog", { name: "Disable request type?" });
    const toggleCancel = within(toggleDialog).getByRole("button", { name: "Cancel" });
    const toggleConfirm = within(toggleDialog).getByRole("button", { name: "Confirm disable" });
    toggleCancel.focus();
    await user.tab({ shift: true });
    expect(toggleConfirm).toHaveFocus();
    await user.tab();
    expect(toggleCancel).toHaveFocus();
});
