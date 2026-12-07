import { ZodError } from "zod";
import type { Locale } from "~/lib/i18n";
import { formatErrorWithRequestId, mapErrorDetail, presentLocalizedFailure } from "~/lib/i18n/errors";

export function configurationError(failure: unknown, fallback: string, locale: Locale): string
{
    if (failure instanceof ZodError)
    {
        return failure.issues.map((issue) => `${issue.path.join(".") || "Form"}: ${mapErrorDetail({ code: "VALIDATION_ERROR", message: issue.message }, locale)}`).join(". ");
    }
    const view = presentLocalizedFailure(failure, fallback, locale);
    const details = view.details?.map((issue) => `${issue.field}: ${issue.localizedMessage}`).join(". ");
    return formatErrorWithRequestId(details ? `${view.message} ${details}` : view.message, view.requestId, locale);
}
