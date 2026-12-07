import { resolveLocalizedText, type IFieldIssue, type RequestField } from "@workflow/contracts";
import type { z } from "zod";
import { translate, type Locale, type TranslationKey } from "./index";
import { mapErrorDetail } from "./errors";

export function formatZodIssue(issue: z.core.$ZodIssue, locale: Locale): string
{
    if (locale === "en") return issue.message;
    switch (issue.code)
    {
        case "too_small":
            return translate(locale, issue.origin === "string" ? "validation.minimumCharacters" : issue.origin === "array" ? "validation.minimumItems" : issue.inclusive ? "validation.minimum" : "validation.greater", { bound: String(issue.minimum) });
        case "too_big":
            return translate(locale, issue.origin === "string" ? "validation.maximumCharacters" : issue.origin === "array" ? "validation.maximumItems" : issue.inclusive ? "validation.maximum" : "validation.less", { bound: String(issue.maximum) });
        case "invalid_type":
        {
            const types: Record<string, TranslationKey> = {
                string: "validation.typeString", number: "validation.typeNumber", int: "validation.typeInteger",
                boolean: "validation.typeBoolean", array: "validation.typeArray", object: "validation.typeObject",
            };
            return translate(locale, types[issue.expected] ?? "validation.unknown");
        }
        case "invalid_format":
        {
            if (issue.message === "Code must start with a letter and use letters, numbers, hyphens, or underscores.") return translate(locale, "validation.codeFormat");
            if (issue.message === "Field key must start with a lowercase letter and use letters, numbers, or underscores.") return translate(locale, "validation.fieldKeyFormat");
            if (issue.format === "date") return translate(locale, "validation.dateFormat");
            if (issue.format === "regex" && issue.path.at(-1) === "quantity") return translate(locale, "validation.decimalFormat");
            if (issue.format === "regex" && (issue.path.at(-1) === "unitAmount" || issue.path.at(-1) === "monetaryAmount")) return translate(locale, "validation.moneyFormat");
            return translate(locale, "validation.unknown");
        }
        case "invalid_value": return translate(locale, "validation.values", { values: issue.values.map(String).join(", ") });
        case "custom":
            if (issue.message === "Condition must include at least one non-empty group and at most 16 rules total.")
            {
                return translate(locale, "validation.condition");
            }
            if (issue.path[0] === "lineItems" && issue.path.at(-1) === "quantity")
            {
                return translate(locale, "validation.quantity");
            }
            if (issue.path.length === 1 && issue.path[0] === "fields")
            {
                return translate(locale, "validation.fields");
            }
            return translate(locale, "validation.unknown");
        default: return translate(locale, "validation.unknown");
    }
}

export function formatFieldIssue(issue: IFieldIssue, locale: Locale, field?: RequestField): string
{
    if (!field)
    {
        return mapErrorDetail(issue, locale);
    }
    if (locale === "en") return issue.message;
    const label = resolveLocalizedText(field.label, locale);
    if (issue.code === "REQUIRED")
    {
        return translate(locale, "validation.required", { label });
    }
    if (issue.code === "INVALID_VALUE")
    {
        const keys: Partial<Record<RequestField["kind"], TranslationKey>> = {
            DECIMAL: "validation.invalidDecimal", DATE: "validation.invalidDate",
            SELECT: "validation.invalidSelect", BOOLEAN: "validation.invalidBoolean",
        };
        return translate(locale, keys[field.kind] ?? "validation.invalid", { label });
    }
    if (issue.code === "OUT_OF_RANGE")
    {
        const text = field.kind === "TEXT" || field.kind === "TEXTAREA";
        const min = text ? field.constraints?.minLength : field.constraints?.min;
        const max = text ? field.constraints?.maxLength : field.constraints?.max;
        const bounds = [min !== undefined ? translate(locale, "validation.minimumBound", { bound: min }) : "", max !== undefined ? translate(locale, "validation.maximumBound", { bound: max }) : ""].filter(Boolean).join(", ");
        return translate(locale, "validation.range", { label, bounds });
    }
    return mapErrorDetail(issue, locale);
}
