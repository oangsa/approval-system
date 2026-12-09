import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { StatusBadge, OverdueBadge } from "../../app/components/status/StatusBadge";
import { PriorityBadge } from "../../app/components/status/PriorityBadge";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { FieldRenderer } from "../../app/components/forms/FieldRenderer";
import { RequestCollection } from "../../app/components/collections/RequestCollection";

const statuses = ["DRAFT", "PENDING", "RETURNED", "APPROVED", "REJECTED", "WITHDRAWN", "WAITING", "ACTIONABLE", "CANCELLED"] as const;

test("UI-02/UI-24: all request and task badges carry text and decorative icons; locale changes preserve status and priority", async () =>
{
    const user = userEvent.setup();
    const { container } = render(<PreferencesProvider initialLanguage="en">
        <LanguageControl />
        {statuses.map((status) => <StatusBadge key={status} status={status} />)}
        <OverdueBadge /><PriorityBadge priority="URGENT" />
    </PreferencesProvider>);
    for (const label of ["Draft", "Pending approval", "Returned for revision", "Rejected", "Withdrawn", "Waiting", "Action required", "Cancelled", "Overdue", "Urgent"])
    {
        expect(screen.getByText(label)).toBeVisible();
    }
    expect(container.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(statuses.length + 2);
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByText("ฉบับร่าง")).toBeVisible();
    expect(screen.getByText("รออนุมัติ")).toBeVisible();
    expect(screen.getByText("เกินกำหนด")).toBeVisible();
    expect(screen.getByText("เร่งด่วน")).toBeVisible();
});

test("I18N-05: shared fields use manual Thai preference and English metadata fallback while retaining transport values", async () =>
{
    const user = userEvent.setup();
    let selected: unknown;
    render(<PreferencesProvider initialLanguage="th"><FieldRenderer
        field={{ key: "location", kind: "SELECT", required: true, label: { en: "Delivery location" }, constraints: { options: [{ value: "HQ", label: { en: "Head office" } }] } }}
        value="" onChange={(value) =>
{
 selected = value;
}} error="กรุณาเลือกสถานที่"
    /></PreferencesProvider>);
    const field = screen.getByRole("combobox", { name: "Delivery location (จำเป็น)" });
    expect(field).toHaveAccessibleDescription("กรุณาเลือกสถานที่");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("option", { name: "เลือกตัวเลือก" })).toBeInTheDocument();
    await user.selectOptions(field, "HQ");
    expect(selected).toBe("HQ");
});

test("UI-16: shared collection localizes pagination and keeps canonical page callbacks", async () =>
{
    const user = userEvent.setup();
    let requestedPage = 0;
    render(<PreferencesProvider initialLanguage="th"><RequestCollection
        items={[{ id: "example" }]} columns={["ชื่อ"]} loading={false} error=""
        pagination={{ currentPage: 1, pageSize: 1, totalCount: 2, totalPages: 2, hasPrevious: false, hasNext: true }}
        onPageChange={(page) =>
{
 requestedPage = page;
}}
        renderDesktopRow={() => <td>Example</td>} renderMobileCard={() => <p>Example</p>}
    /></PreferencesProvider>);
    const pagination = screen.getByRole("navigation", { name: "การเปลี่ยนหน้าผลการค้นหา" });
    expect(pagination).toHaveTextContent("2 รายการ");
    expect(pagination).toHaveTextContent("หน้า 1 จาก 2");
    expect(screen.getByRole("button", { name: "ก่อนหน้า" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(requestedPage).toBe(2);
});

test("status remains a focus target after the owner action that triggered it disappears", () =>
{
    render(<StatusBadge status="WITHDRAWN" tabIndex={-1} />);
    const status = screen.getByText("Withdrawn");
    status.focus();
    expect(status).toHaveFocus();
    expect(status).toHaveAttribute("tabindex", "-1");
});
