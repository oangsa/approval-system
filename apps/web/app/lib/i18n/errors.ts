import type { ErrorDetail } from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { presentCollaborationFailure, presentFailure, type IViewError } from "~/modules/requests/requestPresentation";
import type { TranslationKey } from "./en";
import { translate, type Locale } from "./index";

const KNOWN_ERROR_KEYS: Record<string, TranslationKey> = {
    UNAUTHENTICATED: "errors.UNAUTHENTICATED",
    INVALID_CREDENTIALS: "errors.INVALID_CREDENTIALS",
    INVALID_SESSION: "errors.INVALID_SESSION",
    FORBIDDEN: "errors.FORBIDDEN",
    SELF_APPROVAL_FORBIDDEN: "errors.SELF_APPROVAL_FORBIDDEN",
    NOT_FOUND: "errors.NOT_FOUND",
    OBJECT_NOT_FOUND: "errors.OBJECT_NOT_FOUND",
    BAD_REQUEST: "errors.BAD_REQUEST",
    VALIDATION_ERROR: "errors.VALIDATION_ERROR",
    REQUIRED: "errors.REQUIRED",
    FORM_FIELD_NOT_APPLICABLE: "errors.FORM_FIELD_NOT_APPLICABLE",
    FORM_DEFINITION_CHANGED: "errors.FORM_DEFINITION_CHANGED",
    REQUEST_STALE: "errors.REQUEST_STALE",
    APPROVAL_TASK_STALE: "errors.APPROVAL_TASK_STALE",
    STALE_VERSION: "errors.STALE_VERSION",
    STALE_CONFIGURATION: "errors.STALE_CONFIGURATION",
    STALE_CLAIM: "errors.STALE_CLAIM",
    INVALID_REQUEST_TRANSITION: "errors.INVALID_REQUEST_TRANSITION",
    CONFIGURATION_INCOMPLETE: "errors.CONFIGURATION_INCOMPLETE",
    AMBIGUOUS_APPROVAL_POLICY: "errors.AMBIGUOUS_APPROVAL_POLICY",
    BUDGET_LIMIT_EXCEEDED: "errors.BUDGET_LIMIT_EXCEEDED",
    ASSIGNMENT_NOT_ELIGIBLE: "errors.ASSIGNMENT_NOT_ELIGIBLE",
    IDEMPOTENCY_CONFLICT: "errors.IDEMPOTENCY_CONFLICT",
    COMMIT_CONFLICT: "errors.COMMIT_CONFLICT",
    CONFLICT: "errors.CONFLICT",
    DUPLICATE_CODE: "errors.DUPLICATE_CODE",
    NO_ACTIVE_DRAFT: "errors.NO_ACTIVE_DRAFT",
    DRAFT_ALREADY_EXISTS: "errors.DRAFT_ALREADY_EXISTS",
    NO_PUBLISHED_VERSION: "errors.NO_PUBLISHED_VERSION",
    IMMUTABLE_FIELD: "errors.IMMUTABLE_FIELD",
    ATTACHMENT_EMPTY: "errors.ATTACHMENT_EMPTY",
    ATTACHMENT_LIMIT_REACHED: "errors.ATTACHMENT_LIMIT_REACHED",
    FILE_TOO_LARGE: "errors.FILE_TOO_LARGE",
    UNSUPPORTED_MEDIA_TYPE: "errors.UNSUPPORTED_MEDIA_TYPE",
    RATE_LIMITED: "errors.RATE_LIMITED",
    RECOVERY_CREDENTIAL_INVALID: "errors.RECOVERY_CREDENTIAL_INVALID",
    SERVICE_UNAVAILABLE: "errors.SERVICE_UNAVAILABLE",
    STORAGE_UNAVAILABLE: "errors.STORAGE_UNAVAILABLE",
    INTERNAL_ERROR: "errors.INTERNAL_ERROR",
};

const UNSAFE_MESSAGE_PATTERN = /\b(select|insert|update|delete|from|where)\b|\bpostgres|econnrefused|syntaxerror|typeerror|\bat\s+\S+\s*\(/i;

function safeEnglishFallback(candidate: string | undefined, defaultFallback: string): string
{
    const trimmed = candidate?.trim();
    if (!trimmed || UNSAFE_MESSAGE_PATTERN.test(trimmed))
    {
        return defaultFallback;
    }
    return trimmed;
}

export function mapErrorCode(code: string | undefined, locale: Locale, englishFallback?: string): string
{
    if (code && Object.prototype.hasOwnProperty.call(KNOWN_ERROR_KEYS, code))
    {
        return translate(locale, KNOWN_ERROR_KEYS[code]!);
    }
    return safeEnglishFallback(englishFallback, translate("en", "errors.UNKNOWN"));
}

export function mapErrorDetail(detail: Pick<ErrorDetail, "code" | "message">, locale: Locale): string
{
    return mapErrorCode(detail.code, locale, detail.message);
}

export function mapErrorDetails(details: readonly ErrorDetail[] | undefined, locale: Locale): Array<ErrorDetail & { localizedMessage: string }>
{
    if (!details?.length)
    {
        return [];
    }
    return details.map((detail) => ({
        ...detail,
        localizedMessage: mapErrorDetail(detail, locale),
    }));
}

function statusFallbackCode(status: number | undefined): string | undefined
{
    if (status === 401)
    {
        return "UNAUTHENTICATED";
    }
    if (status === 403)
    {
        return "FORBIDDEN";
    }
    if (status === 404)
    {
        return "NOT_FOUND";
    }
    if (status === 413)
    {
        return "FILE_TOO_LARGE";
    }
    if (status === 415)
    {
        return "UNSUPPORTED_MEDIA_TYPE";
    }
    if (status === 429)
    {
        return "RATE_LIMITED";
    }
    if (status === 503)
    {
        return "SERVICE_UNAVAILABLE";
    }
    if (status === 500)
    {
        return "INTERNAL_ERROR";
    }
    return undefined;
}

export interface ILocalizedViewError extends IViewError
{
    code?: string;
    details?: Array<ErrorDetail & { localizedMessage: string }>;
}

/** Translates API failures using presentFailure() / presentCollaborationFailure() as status/transport adapters. */
export function presentLocalizedFailure(failure: unknown, fallback: string, locale: Locale, mode: "default" | "collaboration" = "default"): ILocalizedViewError
{
    const adapted = mode === "collaboration"
        ? presentCollaborationFailure(failure, fallback)
        : presentFailure(failure, fallback);

    if (!isApiFailure(failure))
    {
        return { ...adapted };
    }

    if (failure.kind !== "http")
    {
        return { ...adapted, message: fallback, ...(failure.requestId ? { requestId: failure.requestId } : {}) };
    }

    const effectiveCode = failure.code ?? statusFallbackCode(adapted.status ?? failure.status);
    const message = mapErrorCode(effectiveCode, locale, adapted.message);
    const details = mapErrorDetails(failure.details, locale);

    return {
        ...adapted,
        message,
        ...(failure.requestId ? { requestId: failure.requestId } : {}),
        ...(failure.code ? { code: failure.code } : {}),
        ...(details.length > 0 ? { details } : {}),
    };
}

export function formatErrorWithRequestId(message: string, requestId: string | undefined, locale: Locale): string
{
    if (!requestId)
    {
        return message;
    }
    return translate(locale, "errors.WITH_REQUEST_ID", { message, requestId });
}

export interface IMessageFailure
{
    key: TranslationKey;
    cause?: unknown;
}

export function formatMessageFailure(error: IMessageFailure | null | undefined, locale: Locale, mode: "default" | "collaboration" = "default"): string
{
    if (!error) return "";
    const fallback = translate(locale, error.key);
    const { message, requestId, details } = presentLocalizedFailure(error.cause, fallback, locale, mode);
    const summary = [message, ...new Set(details?.map((detail) => detail.localizedMessage).filter((detail) => detail !== message))].join(" ");
    return formatErrorWithRequestId(summary, requestId, locale);
}
