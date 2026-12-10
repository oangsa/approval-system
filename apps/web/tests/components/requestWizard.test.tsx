import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { PublishedRequestType } from "@workflow/contracts";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { RequestWizard } from "../../app/modules/requests/RequestWizard";
import { server } from "../helpers/server";

const showDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

beforeAll(() =>
{
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value: function (this: HTMLDialogElement)
        {
            this.open = true;
        },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true,
        value: function (this: HTMLDialogElement)
        {
            this.open = false;
        },
    });
});

afterAll(() =>
{
    if (showDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showDescriptor);
    else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    if (closeDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "close", closeDescriptor);
    else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
});

afterEach(() =>
{
    document.cookie = "workflow_lang=; Path=/; Max-Age=0";
});

vi.mock("../../app/modules/auth/sessionContext", () => ({
    useSession: () => ({
        generation: 1,
        user: {
            id: "7bb91ef4-5982-405f-8bd5-61b5c3cf410b",
            displayName: "Requester",
            roles: ["REQUESTER"],
            department: { id: "dep-1", name: "Operations" },
        },
    }),
}));

const localizedType: PublishedRequestType = {
    id: "8bb91ef4-5982-405f-8bd5-61b5c3cf410b",
    code: "PROCUREMENT",
    name: { en: "Procurement Request", th: "คำขอจัดซื้อ" },
    description: { en: "Request equipment or vendor purchases", th: "ขออนุมัติจัดซื้ออุปกรณ์หรือบริการ" },
    versionId: "9bb91ef4-5982-405f-8bd5-61b5c3cf410b",
    versionNumber: 1,
    isEnabled: true,
    supportsLineItems: false,
    monetary: false,
    publishedAt: "2026-11-06T00:00:00Z",
    fields: [
        {
            key: "vendorName",
            kind: "TEXT",
            required: true,
            label: { en: "Vendor Name", th: "ชื่อผู้ขาย" },
            description: { en: "Enter registered vendor", th: "ระบุชื่อผู้ขายที่ลงทะเบียนไว้" },
        },
        {
            key: "costCenter",
            kind: "TEXT",
            required: false,
            label: { en: "Cost Center" },
            description: { en: "Optional cost center code" },
        },
        {
            key: "category",
            kind: "SELECT",
            required: false,
            label: { en: "Category", th: "หมวดหมู่" },
            constraints: {
                options: [
                    { value: "hw", label: { en: "Hardware", th: "ฮาร์ดแวร์" } },
                    { value: "other", label: { en: "Other" } },
                ],
            },
        },
    ],
};

test("I18N-05: switching language updates localized request-type and field labels with English fallback while preserving draft inputs", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([localizedType], {
                headers: {
                    "X-Pagination": JSON.stringify({
                        currentPage: 1,
                        pageSize: 100,
                        totalPages: 1,
                        totalCount: 1,
                        hasPrevious: false,
                        hasNext: false,
                    }),
                },
            }),
        ),
    );

    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: "/", Component: RequestWizard }]);

    render(
        <PreferencesProvider initialTheme="light" initialLanguage="en">
            <LanguageControl variant="full" />
            <RouterProvider router={router} />
        </PreferencesProvider>,
    );

    const typeSelect = await screen.findByRole("combobox", { name: "Request type (required)" });
    await user.selectOptions(typeSelect, localizedType.id);
    expect(screen.getByText("Request equipment or vendor purchases")).toBeVisible();

    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("textbox", { name: "Title (required)" }));
    await user.paste("Laptop procurement");
    await user.click(screen.getByRole("textbox", { name: "Justification (required)" }));
    await user.paste("New engineer onboarding");

    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("textbox", { name: "Vendor Name (required)" }));
    await user.paste("Acme Supply");
    await user.click(screen.getByRole("textbox", { name: "Cost Center" }));
    await user.paste("CC-2026");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "hw");

    await user.click(screen.getByRole("button", { name: "ไทย" }));

    const vendorInput = screen.getByRole("textbox", { name: "ชื่อผู้ขาย (จำเป็น)" });
    expect(vendorInput).toHaveValue("Acme Supply");
    expect(screen.getByText("ระบุชื่อผู้ขายที่ลงทะเบียนไว้")).toBeVisible();

    const costCenterInput = screen.getByRole("textbox", { name: "Cost Center" });
    expect(costCenterInput).toHaveValue("CC-2026");
    expect(screen.getByText("Optional cost center code")).toBeVisible();

    const categorySelect = screen.getByRole("combobox", { name: "หมวดหมู่" });
    expect(categorySelect).toHaveValue("hw");
    expect(screen.getByRole("option", { name: "ฮาร์ดแวร์" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Other" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "ย้อนกลับ" }));
    expect(screen.getByRole("textbox", { name: "ชื่อ (จำเป็น)" })).toHaveValue("Laptop procurement");
    expect(screen.getByRole("textbox", { name: "เหตุผล (จำเป็น)" })).toHaveValue("New engineer onboarding");

    await user.click(screen.getByRole("button", { name: "ย้อนกลับ" }));
    expect(screen.getByRole("option", { name: "คำขอจัดซื้อ" })).toBeInTheDocument();
    expect(screen.getByText("ขออนุมัติจัดซื้ออุปกรณ์หรือบริการ")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("option", { name: "Procurement Request" })).toBeInTheDocument();
    expect(screen.getByText("Request equipment or vendor purchases")).toBeVisible();
});

test.each([[500, "INTERNAL_ERROR"], [503, "SERVICE_UNAVAILABLE"]])("discovery failure %s follows language and retains support ID until retry", async (status, code) =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    let calls = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) =>
    {
        release = resolve;
    });
    server.use(http.post("http://localhost/api/v1/request-types/search", async () =>
    {
        calls++;
        if (calls === 1) await pending;
        return calls === 1
            ? HttpResponse.json({ statusCode: status, code, message: "private database failure", error: code, requestId: "3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4b31" }, { status })
            : HttpResponse.json([localizedType], { headers: { "X-Pagination": JSON.stringify({ currentPage: 1, pageSize: 100, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false }) } });
    }));
    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: "/", Component: RequestWizard }]);
    render(<PreferencesProvider initialTheme="light" initialLanguage="en"><LanguageControl variant="full" /><RouterProvider router={router} /></PreferencesProvider>);
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    release();
    expect(await screen.findByRole("alert")).toHaveTextContent("3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4b31");
    expect(screen.queryByText("private database failure")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("รหัสอ้างอิง: 3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4b31");
    expect(calls).toBe(1);
    await user.click(screen.getByRole("button", { name: "ลองโหลดอีกครั้ง" }));
    expect(await screen.findByRole("option", { name: "คำขอจัดซื้อ" })).toBeInTheDocument();
    expect(calls).toBe(2);
});


test("configured validation and Boolean review follow the selected language", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const type: PublishedRequestType = { ...localizedType, fields: [
        { key: "requiredText", kind: "TEXT", required: true, label: { en: "Name", th: "ชื่อรายการ" }, constraints: { minLength: 4 } },
        { key: "first", kind: "BOOLEAN", required: false, label: { en: "First", th: "แรก" } },
        { key: "second", kind: "BOOLEAN", required: false, label: { en: "Second", th: "ที่สอง" } },
    ] };
    server.use(http.post("http://localhost/api/v1/request-types/search", () => HttpResponse.json([type], { headers: { "X-Pagination": JSON.stringify({ currentPage: 1, pageSize: 100, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false }) } })));
    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: "/", Component: RequestWizard }]);
    render(<PreferencesProvider initialTheme="light" initialLanguage="en"><LanguageControl variant="full" /><RouterProvider router={router} /></PreferencesProvider>);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Request type (required)" }), type.id);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("textbox", { name: "Title (required)" }));
    await user.paste(`  ${"😀".repeat(201)}  `);
    expect(document.getElementById("title.counter")).toHaveTextContent("201 / 200");
    await user.type(screen.getByRole("textbox", { name: "Justification (required)" }), "Reason");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(document.getElementById("title.error")).toHaveTextContent("200");
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(document.getElementById("title.error")).toHaveTextContent("200");
    expect(document.getElementById("title.error")).toHaveTextContent("ไม่เกิน");
    await user.click(screen.getByRole("button", { name: "English" }));
    await user.clear(screen.getByRole("textbox", { name: "Title (required)" }));
    await user.paste(`  ${"😀".repeat(200)}  `);
    expect(document.getElementById("title.counter")).toHaveTextContent("200 / 200");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(document.getElementById("fields.requiredText.error")).toHaveTextContent("Name is required");
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(document.getElementById("fields.requiredText.error")).toHaveTextContent("โปรดระบุ ชื่อรายการ");
    await user.type(screen.getByRole("textbox", { name: "ชื่อรายการ (จำเป็น)" }), "x");
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(document.getElementById("fields.requiredText.error")).toHaveTextContent("ขั้นต่ำ 4");
    await user.type(screen.getByRole("textbox", { name: "ชื่อรายการ (จำเป็น)" }), "value");
    await user.selectOptions(screen.getByRole("combobox", { name: "แรก" }), "true");
    await user.selectOptions(screen.getByRole("combobox", { name: "ที่สอง" }), "false");
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("ใช่")).toBeVisible();
    expect(screen.getByText("ไม่ใช่")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByText("Yes")).toBeVisible();
    expect(screen.getByText("No")).toBeVisible();
});

test("I17-ERR-07 sibling: reviewUpdatedForm 503 retains requestId and translates without extra refetches", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const requestId = "3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4503";
    let typeReadCalls = 0;
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([localizedType], {
                headers: {
                    "X-Pagination": JSON.stringify({
                        currentPage: 1,
                        pageSize: 100,
                        totalPages: 1,
                        totalCount: 1,
                        hasPrevious: false,
                        hasNext: false,
                    }),
                },
            }),
        ),
        http.post("http://localhost/api/v1/requests", () =>
            HttpResponse.json(
                {
                    statusCode: 409,
                    code: "FORM_DEFINITION_CHANGED",
                    message: "Form definition changed",
                    error: "Conflict",
                    requestId: "3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4409",
                },
                { status: 409 },
            ),
        ),
        http.get(`http://localhost/api/v1/request-types/${localizedType.id}`, () =>
        {
            typeReadCalls += 1;
            return HttpResponse.json(
                {
                    statusCode: 503,
                    code: "SERVICE_UNAVAILABLE",
                    message: "SELECT * FROM form_definitions",
                    error: "Service Unavailable",
                    requestId,
                },
                { status: 503 },
            );
        }),
    );

    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: "/", Component: RequestWizard }]);
    render(
        <PreferencesProvider initialTheme="light" initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl variant="full" />
            <RouterProvider router={router} />
        </PreferencesProvider>,
    );

    await user.selectOptions(await screen.findByRole("combobox", { name: "Request type (required)" }), localizedType.id);
    await user.click(screen.getByRole("button", { name: "Save Draft" }));
    await user.click(await screen.findByRole("button", { name: "Review updated form" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The service is temporarily unavailable. Try again.");
    expect(alert).toHaveTextContent(`Request ID: ${requestId}`);
    expect(alert).not.toHaveTextContent("SELECT * FROM");
    expect(typeReadCalls).toBe(1);

    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert).toHaveTextContent("บริการขัดข้องชั่วคราว โปรดลองอีกครั้ง");
    expect(alert).toHaveTextContent(`รหัสอ้างอิง: ${requestId}`);
    expect(typeReadCalls).toBe(1);

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(alert).toHaveTextContent(`Request ID: ${requestId}`);
    expect(typeReadCalls).toBe(1);
});

test("RequestWizard confirm dialog traps Tab and Shift+Tab within dialog controls", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const simpleType: PublishedRequestType = { ...localizedType, fields: [] };
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([simpleType], {
                headers: {
                    "X-Pagination": JSON.stringify({
                        currentPage: 1,
                        pageSize: 100,
                        totalPages: 1,
                        totalCount: 1,
                        hasPrevious: false,
                        hasNext: false,
                    }),
                },
            }),
        ),
    );
    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: "/", Component: RequestWizard }]);
    render(
        <PreferencesProvider initialTheme="light" initialLanguage="en" detectClientLanguage={false}>
            <RouterProvider router={router} />
        </PreferencesProvider>,
    );
    await user.selectOptions(await screen.findByRole("combobox", { name: "Request type (required)" }), simpleType.id);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByRole("textbox", { name: "Title (required)" }), "Laptop");
    await user.type(screen.getByRole("textbox", { name: "Justification (required)" }), "Work");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Submit request" }));
    const keepEditing = screen.getByRole("button", { name: "Keep editing" });
    const confirmSubmit = screen.getByRole("button", { name: "Confirm submission" });
    keepEditing.focus();
    await user.tab({ shift: true });
    expect(confirmSubmit).toHaveFocus();
    await user.tab();
    expect(keepEditing).toHaveFocus();
});
