import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import type { PublishedRequestType } from "@workflow/contracts";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { RequestWizard } from "../../app/modules/requests/RequestWizard";
import { server } from "../helpers/server";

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
