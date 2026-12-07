import { describe, expect, test } from "vitest";
import { resolveLocalizedText } from "@workflow/contracts";
import { ApiFailure } from "../../app/api/errors";
import { dictionaries, interpolate, translate } from "../../app/lib/i18n";
import { en, type TranslationKey } from "../../app/lib/i18n/en";
import { th } from "../../app/lib/i18n/th";
import { mapErrorCode, mapErrorDetails, presentLocalizedFailure } from "../../app/lib/i18n/errors";
import { formatCalendarDate, formatCalendarDateIso, formatInstantBangkok } from "../../app/lib/i18n/formatters";

function extractPlaceholders(template: string): string[]
{
    const matches = template.match(/\{(\w+)\}/g) ?? [];
    return [...new Set(matches)].sort();
}

describe("i18n dictionaries, error mapping, and formatters (I18N-01..04, UI-04)", () =>
{
    test("I18N-01: en and th dictionaries have full key parity, non-empty strings, and matching placeholders", () =>
    {
        const enKeys = Object.keys(en) as TranslationKey[];
        const thKeys = Object.keys(th);

        expect(thKeys.sort()).toEqual([...enKeys].sort());

        for (const key of enKeys)
        {
            const enValue = en[key];
            const thValue = th[key];
            expect(typeof thValue).toBe("string");
            expect(thValue.trim().length, `Missing Thai translation for key "${key}"`).toBeGreaterThan(0);
            expect(extractPlaceholders(thValue), `Mismatched placeholders for key "${key}"`).toEqual(extractPlaceholders(enValue));
        }

        expect(dictionaries.en).toBe(en);
        expect(dictionaries.th).toBe(th);
        expect(interpolate("Hello {name}", { name: "Ada" })).toBe("Hello Ada");
        expect(translate("th", "errors.WITH_REQUEST_ID", { message: "ล้มเหลว", requestId: "req-123" })).toBe("ล้มเหลว รหัสอ้างอิง: req-123");
    });

    test("I18N-02: resolveLocalizedText uses Thai when present and falls back to English when missing or blank", () =>
    {
        expect(resolveLocalizedText({ en: "Travel Request", th: "คำขอเดินทาง" }, "en")).toBe("Travel Request");
        expect(resolveLocalizedText({ en: "Travel Request", th: "คำขอเดินทาง" }, "th")).toBe("คำขอเดินทาง");
        expect(resolveLocalizedText({ en: "Travel Request" }, "th")).toBe("Travel Request");
        expect(resolveLocalizedText({ en: "Travel Request", th: "   " }, "th")).toBe("Travel Request");
        expect(resolveLocalizedText(undefined, "th")).toBe("");
    });

    test("I18N-02 / I18N-03: mapErrorCode, mapErrorDetails, and presentLocalizedFailure map known codes, strip unsafe traces, and fall back to English", () =>
    {
        const documentedCodes = [
            "UNAUTHENTICATED",
            "INVALID_CREDENTIALS",
            "INVALID_SESSION",
            "FORBIDDEN",
            "SELF_APPROVAL_FORBIDDEN",
            "NOT_FOUND",
            "OBJECT_NOT_FOUND",
            "BAD_REQUEST",
            "VALIDATION_ERROR",
            "REQUIRED",
            "REQUEST_STALE",
            "APPROVAL_TASK_STALE",
            "INVALID_REQUEST_TRANSITION",
            "BUDGET_LIMIT_EXCEEDED",
            "FILE_TOO_LARGE",
            "UNSUPPORTED_MEDIA_TYPE",
            "RATE_LIMITED",
            "SERVICE_UNAVAILABLE",
            "INTERNAL_ERROR",
        ] as const;

        for (const code of documentedCodes)
        {
            const enMsg = mapErrorCode(code, "en");
            const thMsg = mapErrorCode(code, "th");
            expect(enMsg.trim().length).toBeGreaterThan(0);
            expect(thMsg.trim().length).toBeGreaterThan(0);
            expect(thMsg).not.toBe(enMsg);
        }

        expect(mapErrorCode("UNKNOWN_CUSTOM_CODE", "th", "Custom safe English explanation")).toBe("Custom safe English explanation");
        expect(mapErrorCode("UNKNOWN_CUSTOM_CODE", "th", "SELECT * FROM users WHERE id = 1")).toBe(en["errors.UNKNOWN"]);
        expect(mapErrorCode("UNKNOWN_CUSTOM_CODE", "th", "TypeError: x\n at handler (app.ts:12:3)")).toBe(en["errors.UNKNOWN"]);

        const details = mapErrorDetails([
            { field: "title", code: "REQUIRED", message: "Title is required" },
            { field: "custom", code: "FUTURE_CODE", message: "Safe detail fallback" },
            { field: "leak", code: "FUTURE_CODE", message: "postgres ECONNREFUSED 127.0.0.1" },
        ], "th");
        expect(details[0]?.localizedMessage).toBe(th["errors.REQUIRED"]);
        expect(details[1]?.localizedMessage).toBe("Safe detail fallback");
        expect(details[2]?.localizedMessage).toBe(en["errors.UNKNOWN"]);

        const failure = new ApiFailure({
            kind: "http",
            status: 422,
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            requestId: "req-422-id",
            details: [{ field: "amount", code: "BUDGET_LIMIT_EXCEEDED", message: "Exceeds ceiling" }],
        });
        const presentedTh = presentLocalizedFailure(failure, "Fallback", "th");
        expect(presentedTh.message).toBe(th["errors.VALIDATION_ERROR"]);
        expect(presentedTh.code).toBe("VALIDATION_ERROR");
        expect(presentedTh.requestId).toBe("req-422-id");
        expect(presentedTh.details?.[0]?.localizedMessage).toBe(th["errors.BUDGET_LIMIT_EXCEEDED"]);

        const statusFallback = presentLocalizedFailure(
            new ApiFailure({ kind: "http", status: 503, message: "Service down", requestId: "req-503-id" }),
            "Fallback",
            "th",
        );
        expect(statusFallback.message).toBe(th["errors.SERVICE_UNAVAILABLE"]);
        expect(statusFallback.requestId).toBe("req-503-id");
    });

    test("I18N-03: formatInstantBangkok formats UTC instants in Asia/Bangkok with Gregorian year 2026", () =>
    {
        const formattedEn = formatInstantBangkok("2026-11-30T08:00:00Z", "en");
        const formattedTh = formatInstantBangkok("2026-11-30T08:00:00Z", "th");

        expect(formattedEn).toContain("15:00");
        expect(formattedEn).toContain("2026");
        expect(formattedEn).toContain("30");

        expect(formattedTh).toContain("15:00");
        expect(formattedTh).toContain("2026");
        expect(formattedTh).not.toContain("2569");
        expect(formattedTh).toContain("30");

        const midnightCrossEn = formatInstantBangkok("2026-11-30T18:30:00.000Z", "en");
        const midnightCrossTh = formatInstantBangkok("2026-11-30T18:30:00.000Z", "th");
        expect(midnightCrossEn).toContain("01:30");
        expect(midnightCrossEn).toContain("1 Dec 2026");
        expect(midnightCrossTh).toContain("01:30");
        expect(midnightCrossTh).toContain("2026");
        expect(midnightCrossTh).not.toContain("2569");
    });

    test("I18N-04: formatCalendarDate and formatCalendarDateIso preserve exact calendar date without timezone shift or Buddhist year", () =>
    {
        const enDate = formatCalendarDate("2026-11-30", "en");
        const thDate = formatCalendarDate("2026-11-30", "th");

        expect(enDate).toContain("30");
        expect(enDate).toContain("2026");
        expect(enDate).not.toContain("29");
        expect(enDate).not.toContain("Dec");

        expect(thDate).toContain("30");
        expect(thDate).toContain("2026");
        expect(thDate).not.toContain("2569");
        expect(thDate).not.toContain("29");

        expect(formatCalendarDateIso("2026-11-30")).toBe("2026-11-30");
        expect(formatCalendarDateIso("not-a-date")).toBe("not-a-date");
    });
});

test("network and malformed responses retain localized contextual recovery instructions", () =>
{
    const failure = new ApiFailure({ kind: "network", message: "Network request failed" });
    expect(presentLocalizedFailure(failure, "Retry the unchanged action safely.", "en").message).toBe("Retry the unchanged action safely.");
    expect(presentLocalizedFailure(failure, "ลองดำเนินการเดิมอีกครั้ง", "th").message).toBe("ลองดำเนินการเดิมอีกครั้ง");
    expect(presentLocalizedFailure(new ApiFailure({ kind: "malformed", status: 200, message: "Unexpected HTML" }), "ดาวน์โหลดไม่ได้", "th").message).toBe("ดาวน์โหลดไม่ได้");
});
