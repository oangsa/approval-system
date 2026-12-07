import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import type { ReportSearch } from "@workflow/contracts";
import type { IReportPdfDocumentInput, IReportPdfRenderer } from "../../Domains/Reporting/Ports";

const REGULAR_FONT_FILE = "NotoSansThai-Regular.ttf";
const BOLD_FONT_FILE = "NotoSansThai-Bold.ttf";
const REGULAR_FONT_NAME = "NotoSansThai";
const BOLD_FONT_NAME = "NotoSansThai-Bold";

const PAGE_MARGIN = 48;
const FOOTER_RESERVE = 32;
const TABLE_HEADER_HEIGHT = 24;
const ROW_PADDING_Y = 6;
const MIN_ROW_HEIGHT = 22;

export interface IReportPdfRendererOptions
{
    fontsDir?: string;
    moduleUrl?: string | URL;
    createDocument?: (options: PDFKit.PDFDocumentOptions) => PDFKit.PDFDocument;
}

interface IResolvedFonts
{
    regular: string;
    bold: string;
}

function sanitizePdfText(value: string): string
{
    let cleaned = "";
    for (const char of value)
    {
        const code = char.charCodeAt(0);
        if ((code >= 0x00 && code <= 0x1f) || (code >= 0x7f && code <= 0x9f))
        {
            cleaned += " ";
            continue;
        }
        cleaned += char;
    }
    return cleaned.replace(/\s+/g, " ").trim();
}

function formatBangkokTimestamp(date: Date): string
{
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    });
    const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} ICT (Asia/Bangkok)`;
}

function formatFilterDescription(query: ReportSearch): string
{
    const parts: string[] = [];
    for (const filter of query.search)
    {
        if ("value" in filter)
        {
            if (filter.name === "createdAt")
            {
                const parsedDate = new Date(filter.value);
                const formatted = Number.isNaN(parsedDate.getTime())
                    ? sanitizePdfText(filter.value)
                    : formatBangkokTimestamp(parsedDate);
                parts.push(`${filter.name} ${filter.condition} ${formatted}`);
            }
            else
            {
                parts.push(`${filter.name} ${filter.condition} ${sanitizePdfText(filter.value)}`);
            }
        }
        else
        {
            parts.push(`${filter.name} ${filter.condition}`);
        }
    }
    if (query.searchTerm)
    {
        parts.push(`label CONTAINS "${sanitizePdfText(query.searchTerm.value)}"`);
    }
    return parts.length > 0 ? parts.join("; ") : "None";
}

function formatPageScope(input: IReportPdfDocumentInput): string
{
    const { pagination } = input.result;
    return `Page ${pagination.currentPage} of ${pagination.totalPages} (page size ${pagination.pageSize}, ${pagination.totalCount} total groups)`;
}

/**
 * Renders authorized aggregate report rows into a self-contained PDF buffer
 * with embedded Noto Sans Thai fonts and safe metadata only.
 */
export class ReportPdfRenderer implements IReportPdfRenderer
{
    private readonly createDocument: (options: PDFKit.PDFDocumentOptions) => PDFKit.PDFDocument;

    constructor(private readonly options: IReportPdfRendererOptions = {})
    {
        this.createDocument = options.createDocument ?? ((docOptions) => new PDFDocument(docOptions));
    }

    public async Render(input: IReportPdfDocumentInput): Promise<Uint8Array>
    {
        const fonts = this.resolveFonts();
        return new Promise<Uint8Array>((resolve, reject) =>
        {
            let settled = false;
            const fail = (error: unknown) =>
            {
                if (settled)
                {
                    return;
                }
                settled = true;
                reject(error instanceof Error ? error : new Error("Failed to render report PDF"));
            };

            try
            {
                const doc = this.createDocument({
                    size: "A4",
                    margin: PAGE_MARGIN,
                    bufferPages: true,
                    info: {
                        Title: "Request Summary Report",
                    },
                });
                const chunks: Buffer[] = [];
                doc.on("data", (chunk: Buffer | Uint8Array) =>
                {
                    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                });
                doc.on("error", fail);
                doc.on("end", () =>
                {
                    if (settled)
                    {
                        return;
                    }
                    settled = true;
                    resolve(new Uint8Array(Buffer.concat(chunks)));
                });

                this.drawDocument(doc, fonts, input);
                doc.end();
            }
            catch (error)
            {
                fail(error);
            }
        });
    }

    private resolveFonts(): IResolvedFonts
    {
        const baseModuleUrl = this.options.moduleUrl ?? import.meta.url;
        const candidates = this.options.fontsDir
            ? [this.options.fontsDir]
            : [
                fileURLToPath(new URL("../assets/fonts", baseModuleUrl)),
                fileURLToPath(new URL("../../../assets/fonts", baseModuleUrl)),
            ];

        for (const directory of candidates)
        {
            const regular = path.join(directory, REGULAR_FONT_FILE);
            const bold = path.join(directory, BOLD_FONT_FILE);
            if (existsSync(regular) && existsSync(bold))
            {
                return { regular, bold };
            }
        }

        throw new Error("Required Noto Sans Thai font files could not be resolved");
    }

    private drawDocument(doc: PDFKit.PDFDocument, fonts: IResolvedFonts, input: IReportPdfDocumentInput): void
    {
        doc.registerFont(REGULAR_FONT_NAME, fonts.regular);
        doc.registerFont(BOLD_FONT_NAME, fonts.bold);

        const contentWidth = doc.page.width - PAGE_MARGIN * 2;
        const countWidth = 96;
        const labelWidth = contentWidth - countWidth - 16;
        const labelX = PAGE_MARGIN + 8;
        const countX = PAGE_MARGIN + contentWidth - countWidth - 8;
        const maxContentY = doc.page.height - PAGE_MARGIN - FOOTER_RESERVE;

        doc.font(BOLD_FONT_NAME).fontSize(18).fillColor("#111827");
        doc.text("Request Summary Report", PAGE_MARGIN, PAGE_MARGIN, { width: contentWidth });

        let y = doc.y + 8;
        const metadataLines = [
            `Generated (Asia/Bangkok): ${formatBangkokTimestamp(input.generatedAt)}`,
            `Dimension: ${input.query.dimension}`,
            `Filters: ${formatFilterDescription(input.query)}`,
            `Order: ${input.query.orderBy}`,
            `Page scope: ${formatPageScope(input)}`,
        ];

        doc.font(REGULAR_FONT_NAME).fontSize(9.5).fillColor("#374151");
        for (const line of metadataLines)
        {
            const lineHeight = doc.heightOfString(line, { width: contentWidth });
            doc.text(line, PAGE_MARGIN, y, { width: contentWidth });
            y += lineHeight + 3;
        }

        y += 10;

        const drawTableHeader = (startY: number): number =>
        {
            doc.save();
            doc.rect(PAGE_MARGIN, startY, contentWidth, TABLE_HEADER_HEIGHT).fill("#F3F4F6");
            doc.restore();
            doc.font(BOLD_FONT_NAME).fontSize(10).fillColor("#111827");
            doc.text("Label", labelX, startY + 6, { width: labelWidth, lineBreak: false });
            doc.text("Count", countX, startY + 6, { width: countWidth, align: "right", lineBreak: false });
            doc.save();
            doc.moveTo(PAGE_MARGIN, startY + TABLE_HEADER_HEIGHT)
                .lineTo(PAGE_MARGIN + contentWidth, startY + TABLE_HEADER_HEIGHT)
                .lineWidth(0.75)
                .strokeColor("#D1D5DB")
                .stroke();
            doc.restore();
            return startY + TABLE_HEADER_HEIGHT;
        };

        const totalOnPage = input.result.items.reduce((sum, row) => sum + row.count, 0);

        if (input.result.items.length === 0)
        {
            y = drawTableHeader(y);
            doc.font(REGULAR_FONT_NAME).fontSize(10.5).fillColor("#4B5563");
            doc.text("No groups match the current scope and filters.", labelX, y + 10, { width: contentWidth - 16 });
            y = doc.y + 12;
        }
        else
        {
            y = drawTableHeader(y);

            for (const row of input.result.items)
            {
                const labelText = sanitizePdfText(row.label) || "(Empty)";
                doc.font(REGULAR_FONT_NAME).fontSize(10);
                const textHeight = doc.heightOfString(labelText, { width: labelWidth });
                const rowHeight = Math.max(MIN_ROW_HEIGHT, textHeight + ROW_PADDING_Y * 2);

                if (y + rowHeight > maxContentY)
                {
                    doc.addPage();
                    y = drawTableHeader(PAGE_MARGIN);
                }

                doc.font(REGULAR_FONT_NAME).fontSize(10).fillColor("#111827");
                doc.text(labelText, labelX, y + ROW_PADDING_Y, { width: labelWidth });
                doc.text(String(row.count), countX, y + ROW_PADDING_Y, { width: countWidth, align: "right", lineBreak: false });

                doc.save();
                doc.moveTo(PAGE_MARGIN, y + rowHeight)
                    .lineTo(PAGE_MARGIN + contentWidth, y + rowHeight)
                    .lineWidth(0.5)
                    .strokeColor("#E5E7EB")
                    .stroke();
                doc.restore();

                y += rowHeight;
            }
        }

        const summaryHeight = 28;
        if (y + summaryHeight > maxContentY)
        {
            doc.addPage();
            y = PAGE_MARGIN;
        }
        else
        {
            y += 10;
        }

        doc.font(BOLD_FONT_NAME).fontSize(10.5).fillColor("#111827");
        doc.text(`Groups on page: ${input.result.items.length}`, labelX, y, { width: labelWidth, lineBreak: false });
        doc.text(`Total on page: ${totalOnPage}`, countX - 80, y, { width: countWidth + 80, align: "right", lineBreak: false });

        const pageRange = doc.bufferedPageRange();
        for (let pageIndex = 0; pageIndex < pageRange.count; pageIndex++)
        {
            doc.switchToPage(pageRange.start + pageIndex);
            const savedBottom = doc.page.margins?.bottom;
            if (doc.page.margins)
            {
                doc.page.margins.bottom = 0;
            }
            try
            {
                const footerY = doc.page.height - PAGE_MARGIN + 8;
                doc.font(REGULAR_FONT_NAME).fontSize(8.5).fillColor("#6B7280");
                doc.text("Aggregate counts only — no private request payloads included.", PAGE_MARGIN, footerY, {
                    width: contentWidth - 100,
                    lineBreak: false,
                });
                doc.text(`Page ${pageIndex + 1} of ${pageRange.count}`, PAGE_MARGIN + contentWidth - 100, footerY, {
                    width: 100,
                    align: "right",
                    lineBreak: false,
                });
            }
            finally
            {
                if (doc.page.margins && savedBottom !== undefined)
                {
                    doc.page.margins.bottom = savedBottom;
                }
            }
        }
    }
}
