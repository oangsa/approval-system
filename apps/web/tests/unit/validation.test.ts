import { describe, expect, test } from "vitest";
import { z } from "zod";
import { conditionSchema, createRequestSchema, requestFieldSchema, requestTypeCodeSchema, type RequestField } from "@workflow/contracts";
import { formatFieldIssue, formatZodIssue } from "../../app/lib/i18n/validation";

function firstIssue(schema: z.ZodType, value: unknown): z.core.$ZodIssue
{
    const result = schema.safeParse(value);
    if (result.success) throw new Error("Expected invalid input");
    return result.error.issues[0]!;
}

describe("validation localization", () =>
{
    test("preserves identifier rules and English messages", () =>
    {
        const code = firstIssue(requestTypeCodeSchema, "1bad");
        const key = firstIssue(requestFieldSchema.shape.key, "Bad-key");
        expect(formatZodIssue(code, "en")).toBe(code.message);
        expect(formatZodIssue(code, "th")).toContain("ยัติภังค์");
        expect(formatZodIssue(key, "th")).toContain("ตัวพิมพ์เล็ก");
        expect(formatZodIssue(key, "th")).toContain("ขีดล่าง");
    });

    test("localizes types, length and exclusive numeric bounds", () =>
    {
        expect(formatZodIssue(firstIssue(z.number(), "x"), "th")).toBe("ต้องเป็นตัวเลข");
        expect(formatZodIssue(firstIssue(z.string().min(3), "x"), "th")).toContain("3 ตัวอักษร");
        expect(formatZodIssue(firstIssue(z.array(z.string()).max(1), ["a", "b"]), "th")).toContain("1 รายการ");
        expect(formatZodIssue(firstIssue(z.number().gt(2), 2), "th")).toContain("มากกว่า 2");
        expect(formatZodIssue(firstIssue(z.number().lt(5), 5), "th")).toContain("น้อยกว่า 5");
    });

    test("formats actual quantity, money and condition issues", () =>
    {
        const schema = z.object({ lineItems: createRequestSchema.shape.lineItems });
        const quantity = firstIssue(schema, { lineItems: [{ description: "a", quantity: "0", unitAmount: "1" }] });
        expect(formatZodIssue(quantity, "th")).toContain("17 หลัก");
        const money = firstIssue(z.object({ monetaryAmount: z.string().regex(/^[0-9]+$/) }), { monetaryAmount: "bad" });
        expect(formatZodIssue(money, "th")).toContain("16 หลัก");
        expect(formatZodIssue(firstIssue(conditionSchema, {}), "th")).toContain("16 ข้อ");
    });

    test("translates configured-field errors with their kind and range", () =>
    {
        const field: RequestField = { key: "detail", kind: "TEXTAREA", label: { en: "Detail", th: "รายละเอียด" }, required: true, constraints: { minLength: 3, maxLength: 20 } };
        const range = { field: "fields.detail", code: "OUT_OF_RANGE", message: "Text length is outside the allowed range." };
        expect(formatFieldIssue(range, "en", field)).toBe(range.message);
        expect(formatFieldIssue(range, "th", field)).toContain("ขั้นต่ำ 3, สูงสุด 20");
        for (const [kind, expected] of [["DATE", "YYYY-MM-DD"], ["DECIMAL", "6 ตำแหน่ง"], ["SELECT", "ตัวเลือก"]] as const)
        {
            expect(formatFieldIssue({ ...range, code: "INVALID_VALUE" }, "th", { ...field, kind })).toContain(expected);
        }
        expect(formatFieldIssue({ ...range, code: "OUT_OF_RANGE" }, "th", { ...field, kind: "DATE", constraints: { min: "2026-01-01", max: "2026-12-31" } })).toContain("2026-01-01");
    });
});
