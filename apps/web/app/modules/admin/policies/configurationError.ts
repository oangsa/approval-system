import { ZodError } from "zod";
import { translate, type Locale } from "~/lib/i18n";
import { formatErrorWithRequestId, presentLocalizedFailure } from "~/lib/i18n/errors";
import type { TranslationKey } from "~/lib/i18n/en";
import { formatZodIssue } from "~/lib/i18n/validation";

const fieldLabels = new Map<string, TranslationKey>([
    ["code", "admin.policyCode"],
    ["key", "admin.assignmentKey"],
    ["priority", "admin.numericPriority"],
    ["typeId", "admin.requestType"],
    ["departmentId", "admin.department"],
    ["minAmount", "admin.minimumAmount"],
    ["maxAmount", "admin.maxAmount"],
    ["reviewerUserIds", "admin.eligibleReviewers"],
    ["isActive", "admin.active"],
]);

function fieldLabel(path: readonly PropertyKey[], locale: Locale): string
{
    if (path[0] === "stages" && typeof path[1] === "number")
    {
        const key = path[2] === "reviewerAssignmentKeys" ? "admin.stageKeys"
            : path[2] === "slaBusinessMinutes" ? "admin.stageMinutes" : "admin.stage";
        return translate(locale, key, { number: path[1] + 1 });
    }
    return translate(locale, fieldLabels.get(String(path[0])) ?? "admin.configuration");
}

function summarizeIssues(issues: Iterable<readonly [string, string]>): string
{
    const messages = new Map<string, Set<string>>();
    for (const [label, message] of issues)
    {
        const existing = messages.get(label) ?? new Set<string>();
        existing.add(message);
        messages.set(label, existing);
    }
    return Array.from(messages, ([label, details]) => `${label}: ${[...details].join(" ")}`).join(" · ");
}

export function configurationError(failure: unknown, fallback: string, locale: Locale): string
{
    if (failure instanceof ZodError)
    {
        return summarizeIssues(failure.issues.map((issue) =>
        {
            const field = issue.path[0];
            let message = formatZodIssue(issue, locale);
            if (issue.code === "invalid_format")
            {
                if (field === "minAmount" || field === "maxAmount") message = translate(locale, "validation.moneyFormat");
                else if (field === "typeId" || field === "departmentId" || field === "reviewerUserIds") message = translate(locale, "validation.unknown");
                else if (field === "code" || field === "key") message = translate(locale, "validation.configurationKeyFormat");
            }
            return [fieldLabel(issue.path, locale), message];
        }));
    }
    const view = presentLocalizedFailure(failure, fallback, locale);
    const details = summarizeIssues(view.details?.map((issue) => [
        fieldLabel(issue.field.split(".").map((part) => /^\d+$/.test(part) ? Number(part) : part), locale),
        issue.localizedMessage === view.message ? translate(locale, "validation.unknown") : issue.localizedMessage,
    ]) ?? []);
    const message = details && view.code === "VALIDATION_ERROR"
        ? details
        : [view.message, details].filter(Boolean).join(" ");
    return formatErrorWithRequestId(message, view.requestId, locale);
}
