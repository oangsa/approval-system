import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { reportSearchSchema, type ReportAggregateRow } from "@workflow/contracts";
import { ReportPdfRenderer } from "../../src/Infrastructures/Reporting/ReportPdfRenderer";
import { extractPdfText } from "../helpers/pdfText";

describe("ReportPdfRenderer", () =>
{
    test("PDF-UNIT-01 renders valid PDF with Thai labels, long labels, safe filters, Bangkok time, page scope, totals and zero-group message", async () =>
    {
        const renderer = new ReportPdfRenderer();
        const longThaiLabel = "ฝ่ายจัดซื้อและบริหารพัสดุกลาง (Procurement & Logistics) — แผนกอนุมัติงบประมาณประจำปีสำหรับโครงการพัฒนาระบบสารสนเทศองค์กรระยะยาว";
        const query = reportSearchSchema.parse({
            dimension: "DEPARTMENT",
            pageNumber: 1,
            pageSize: 20,
            search: [
                { name: "status", condition: "EQUAL", value: "PENDING" },
                { name: "departmentId", condition: "ISNOTNULL" },
            ],
            searchTerm: { name: "label", value: "จัดซื้อ" },
            orderBy: "count desc",
        });

        const bytes = await renderer.Render({
            query,
            result: {
                items: [
                    { dimension: "DEPARTMENT", key: "11111111-1111-4111-8111-111111111111", label: longThaiLabel, count: 14 },
                    { dimension: "DEPARTMENT", key: "22222222-2222-4222-8222-222222222222", label: "Operations & Finance", count: 6 },
                ],
                pagination: {
                    currentPage: 1,
                    pageSize: 20,
                    totalPages: 1,
                    totalCount: 2,
                    hasPrevious: false,
                    hasNext: false,
                },
            },
            generatedAt: new Date("2026-11-30T08:15:30.000Z"),
        });

        expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
        expect(new TextDecoder().decode(bytes.slice(-16)).trimEnd().endsWith("%%EOF")).toBe(true);
        const parsed = await extractPdfText(bytes);
        expect(parsed.numPages).toBe(1);
        expect(parsed.fullText).toContain("Request Summary Report");
        expect(parsed.fullText).toContain("Dimension: DEPARTMENT");
        expect(parsed.fullText).toContain("2026-11-30 15:15:30 ICT (Asia/Bangkok)");
        expect(parsed.fullText).toContain("status EQUAL PENDING");
        expect(parsed.fullText).toContain("departmentId ISNOTNULL");
        expect(parsed.fullText).toContain('label CONTAINS "จัดซื้อ"');
        expect(parsed.fullText).toContain("Page 1 of 1 (page size 20, 2 total groups)");
        expect(parsed.fullText).toContain("ฝ่ายจัดซื้อและบริหารพัสดุกลาง");
        expect(parsed.fullText).toContain("Operations & Finance");
        expect(parsed.fullText).toContain("14");
        expect(parsed.fullText).toContain("6");
        expect(parsed.fullText).toContain("Groups on page: 2");
        expect(parsed.fullText).toContain("Total on page: 20");
        expect(parsed.fullText).toContain("Page 1 of 1");

        const emptyBytes = await renderer.Render({
            query: reportSearchSchema.parse({ dimension: "OUTCOME" }),
            result: {
                items: [],
                pagination: {
                    currentPage: 1,
                    pageSize: 20,
                    totalPages: 0,
                    totalCount: 0,
                    hasPrevious: false,
                    hasNext: false,
                },
            },
            generatedAt: new Date("2026-11-30T08:15:30.000Z"),
        });

        expect(new TextDecoder().decode(emptyBytes.slice(0, 5))).toBe("%PDF-");
        const emptyParsed = await extractPdfText(emptyBytes);
        expect(emptyParsed.numPages).toBe(1);
        expect(emptyParsed.fullText).toContain("Dimension: OUTCOME");
        expect(emptyParsed.fullText).toContain("Filters: None");
        expect(emptyParsed.fullText).toContain("No groups match the current scope and filters.");
        expect(emptyParsed.fullText).toContain("Total on page: 0");
    });

    test("PDF-UNIT-02 paginates cleanly across multiple pages with Thai and long labels", async () =>
    {
        const renderer = new ReportPdfRenderer();
        const items: ReportAggregateRow[] = Array.from({ length: 45 }, (_, index) => ({
            dimension: "TYPE",
            key: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
            label: `ประเภทคำขอที่ ${index + 1} — คำอธิบายแบบยาวสำหรับทดสอบการขึ้นหน้าใหม่อัตโนมัติและไม่ให้ข้อความทับซ้อนกัน (Group ${index + 1})`,
            count: index + 1,
        }));

        const bytes = await renderer.Render({
            query: reportSearchSchema.parse({
                dimension: "TYPE",
                pageNumber: 1,
                pageSize: 50,
                search: [
                    { name: "createdAt", condition: "GREATEROREQUAL", value: "2026-11-30T17:00:00.000Z" },
                    { name: "createdAt", condition: "LESSER", value: "2026-12-01T17:00:00.000Z" },
                ],
            }),
            result: {
                items,
                pagination: {
                    currentPage: 1,
                    pageSize: 50,
                    totalPages: 1,
                    totalCount: 45,
                    hasPrevious: false,
                    hasNext: false,
                },
            },
            generatedAt: new Date("2026-11-30T00:00:00.000Z"),
        });

        const parsed = await extractPdfText(bytes);
        expect(parsed.numPages).toBeGreaterThan(1);
        expect(parsed.fullText).toContain("createdAt GREATEROREQUAL 2026-12-01 00:00:00 ICT (Asia/Bangkok)");
        expect(parsed.fullText).toContain("createdAt LESSER 2026-12-02 00:00:00 ICT (Asia/Bangkok)");
        expect(parsed.fullText).not.toMatch(/\bSELECT\b|\bWHERE\b|>=|<=/i);
        expect(parsed.fullText).toContain("ประเภทคำขอที่ 1 ");
        expect(parsed.fullText).toContain("ประเภทคำขอที่ 45 ");
        expect(parsed.fullText).toContain("สำหรับทดสอบ");
        expect(parsed.fullText).toContain("Groups on page: 45");
        expect(parsed.fullText).toContain("Total on page: 1035");
        for (let pageIndex = 0; pageIndex < parsed.numPages; pageIndex++)
        {
            expect(parsed.pages[pageIndex]).toContain(`Page ${pageIndex + 1} of ${parsed.numPages}`);
        }

        const distRenderer = new ReportPdfRenderer({
            moduleUrl: pathToFileURL(path.resolve(import.meta.dirname, "../../dist/index.js")),
        });
        const distBytes = await distRenderer.Render({
            query: reportSearchSchema.parse({ dimension: "STATUS" }),
            result: {
                items: [{ dimension: "STATUS", key: "PENDING", label: "คำขอรออนุมัติ (น้ำ/สำหรับ)", count: 3 }],
                pagination: { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
            },
            generatedAt: new Date("2026-11-30T00:00:00.000Z"),
        });
        const distParsed = await extractPdfText(distBytes);
        expect(distParsed.numPages).toBe(1);
        expect(distParsed.fullText).toContain("คำขอรออนุมัติ (น้ำ/สำหรับ)");
    });

    test("PDF-UNIT-03 rejects cleanly on missing font assets and injected document errors", async () =>
    {
        const emptyDir = mkdtempSync(path.join(tmpdir(), "missing-fonts-"));
        try
        {
            const missingFontsRenderer = new ReportPdfRenderer({ fontsDir: emptyDir });
            await expect(
                missingFontsRenderer.Render({
                    query: reportSearchSchema.parse({}),
                    result: {
                        items: [],
                        pagination: { currentPage: 1, pageSize: 20, totalPages: 0, totalCount: 0, hasPrevious: false, hasNext: false },
                    },
                    generatedAt: new Date("2026-11-30T00:00:00.000Z"),
                }),
            ).rejects.toThrow("Required Noto Sans Thai font files could not be resolved");
        }
        finally
        {
            rmSync(emptyDir, { recursive: true, force: true });
        }

        const failingStreamRenderer = new ReportPdfRenderer({
            createDocument: () =>
            {
                const emitter = new EventEmitter() as unknown as PDFKit.PDFDocument;
                const stub = emitter as unknown as Record<string, unknown>;
                stub.page = { width: 595, height: 842 };
                stub.y = 48;
                stub.registerFont = () => stub;
                stub.font = () => stub;
                stub.fontSize = () => stub;
                stub.fillColor = () => stub;
                stub.text = () => stub;
                stub.heightOfString = () => 12;
                stub.save = () => stub;
                stub.restore = () => stub;
                stub.rect = () => stub;
                stub.fill = () => stub;
                stub.moveTo = () => stub;
                stub.lineTo = () => stub;
                stub.lineWidth = () => stub;
                stub.strokeColor = () => stub;
                stub.stroke = () => stub;
                stub.addPage = () => stub;
                stub.bufferedPageRange = () => ({ start: 0, count: 1 });
                stub.switchToPage = () => stub;
                stub.end = () =>
                {
                    emitter.emit("error", new Error("Injected PDF stream failure"));
                };
                return emitter;
            },
        });

        await expect(
            failingStreamRenderer.Render({
                query: reportSearchSchema.parse({}),
                result: {
                    items: [],
                    pagination: { currentPage: 1, pageSize: 20, totalPages: 0, totalCount: 0, hasPrevious: false, hasNext: false },
                },
                generatedAt: new Date("2026-11-30T00:00:00.000Z"),
            }),
        ).rejects.toThrow("Injected PDF stream failure");
    });
});
