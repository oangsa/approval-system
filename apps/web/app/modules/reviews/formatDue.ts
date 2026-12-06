import type { ApprovalTask } from "@workflow/contracts";
import { translate, type Locale } from "~/lib/i18n";
import { formatInstantBangkok } from "~/lib/i18n/formatters";

export function formatInstant(value: string, locale: Locale = "en"): string
{
    return `${formatInstantBangkok(value, locale)} (Bangkok)`;
}

export function formatDueLabel(task: ApprovalTask, locale: Locale = "en"): string
{
    if (!task.dueAt) return translate(locale, "reviews.NoDueDate");
    return formatInstant(task.dueAt, locale);
}
