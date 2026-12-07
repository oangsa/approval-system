import { useEffect } from "react";
import type { MetaArgs } from "react-router";
import { ZodError } from "zod";
import { isApiFailure } from "~/api/errors";
import { createTranslator, useI18n, type Locale, type TranslationKey } from "~/lib/i18n";
import { formatErrorWithRequestId, mapErrorCode } from "~/lib/i18n/errors";
import { routeLocale } from "~/lib/i18n/routeLocale";

export type AccountProblem = { key: TranslationKey } | { failure: unknown };

const validationKeys: Partial<Record<string, TranslationKey>> = {
    email: "auth.login.emailError",
    displayName: "account.validation.displayName",
    name: "account.validation.departmentName",
    code: "account.validation.departmentCode",
    password: "account.passwordLength",
    initialPassword: "account.passwordLength",
    newPassword: "account.passwordLength",
    currentPassword: "account.validation.currentPassword",
    recoveryCode: "account.validation.recoveryCode",
    oneTimeCode: "account.validation.adminCode",
    verificationAttestation: "account.validation.attestation",
    reason: "account.validation.reason",
};

export function formatAccountProblem(problem: AccountProblem | null | undefined, locale: Locale, options?: { registration?: boolean; currentPassword?: boolean }): string
{
    if (!problem) return "";
    const t = createTranslator(locale);
    if ("key" in problem) return t(problem.key);
    const { failure } = problem;
    if (failure instanceof ZodError)
    {
        const field = failure.issues[0]?.path[0];
        const key = typeof field === "string" ? validationKeys[field] : undefined;
        return t(key ?? "errors.VALIDATION_ERROR");
    }
    const fallback = t(options?.registration ? "account.register.connectionError" : "errors.UNKNOWN");
    if (!isApiFailure(failure)) return fallback;

    const generic = t("errors.UNKNOWN");
    const message = failure.kind !== "http" ? fallback
        : options?.currentPassword && failure.code === "RECOVERY_CREDENTIAL_INVALID"
            ? t("account.security.currentPasswordInvalid")
            : mapErrorCode(failure.code, locale, generic);
    const details = new Set(failure.details?.map(({ code }) => mapErrorCode(code, locale, generic)));
    details.delete(generic);
    details.delete(message);
    return formatErrorWithRequestId([message, ...details].join(" "), failure.requestId, locale);
}

function accountDocumentTitle(t: ReturnType<typeof createTranslator>, page: TranslationKey): string
{
    return t("account.documentTitle", { page: t(page), product: t("landing.footerBrand") });
}

export function accountMeta(matches: MetaArgs["matches"], title: TranslationKey)
{
    return [{ title: accountDocumentTitle(createTranslator(routeLocale(matches)), title) }];
}

export function useAccountDocumentTitle(title: TranslationKey)
{
    const { t } = useI18n();
    useEffect(() =>
    {
        document.title = accountDocumentTitle(t, title);
    }, [t, title]);
}
