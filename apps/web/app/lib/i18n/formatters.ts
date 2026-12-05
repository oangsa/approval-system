import { formatMoney } from "@workflow/contracts";
import type { Locale } from "./index";

export const BANGKOK_TIME_ZONE = "Asia/Bangkok";

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function intlLocale(locale: Locale): string
{
    return locale === "th" ? "th-TH-u-ca-gregory" : "en-GB-u-ca-gregory";
}

export function formatInstantBangkok(value: string | Date, locale: Locale = "en"): string
{
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime()))
    {
        return typeof value === "string" ? value : "";
    }
    return new Intl.DateTimeFormat(intlLocale(locale), {
        timeZone: BANGKOK_TIME_ZONE,
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}

export function formatCalendarDate(value: string, locale: Locale = "en"): string
{
    const match = CALENDAR_DATE_PATTERN.exec(value.trim());
    if (!match)
    {
        return value;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (
        Number.isNaN(utcDate.getTime())
        || utcDate.getUTCFullYear() !== year
        || utcDate.getUTCMonth() !== month - 1
        || utcDate.getUTCDate() !== day
    )
    {
        return value;
    }
    return new Intl.DateTimeFormat(intlLocale(locale), {
        timeZone: "UTC",
        dateStyle: "medium",
    }).format(utcDate);
}

export function formatCalendarDateIso(value: string): string
{
    const trimmed = value.trim();
    const match = CALENDAR_DATE_PATTERN.exec(trimmed);
    if (!match)
    {
        return value;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (
        Number.isNaN(utcDate.getTime())
        || utcDate.getUTCFullYear() !== year
        || utcDate.getUTCMonth() !== month - 1
        || utcDate.getUTCDate() !== day
    )
    {
        return value;
    }
    return trimmed;
}

export function formatCurrency(amount: string, currency = "THB", locale: Locale = "en"): string
{
    return formatMoney(amount, currency, locale);
}
