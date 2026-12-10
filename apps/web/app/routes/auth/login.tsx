import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { useEffect } from "react";
import type { MetaArgs } from "react-router";
import { routeLocale } from "~/lib/i18n/routeLocale";
import { Link, Navigate, useNavigate } from "react-router";
import { ProductIdentity } from "~/components/layout/ProductIdentity";
import { HeaderPreferences } from "~/components/preferences/HeaderPreferences";
import { translate, useI18n } from "~/lib/i18n";
import { LoginForm } from "~/modules/auth/LoginForm";
import { useSession } from "~/modules/auth/sessionContext";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return [{ title: translate(routeLocale(matches), "auth.login.documentTitle") }];
}

const loginQueryGroups = ["from"] as const;
const appOrigin = "https://approval.invalid";

function parseReturnUrl(params: URLSearchParams): string | null
{
    const value = params.get("from");
    if (value === null) return "/dashboard";
    return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && URL.canParse(value, appOrigin)
        && new URL(value, appOrigin).origin === appOrigin ? value : null;
}

export default function LoginRoute()
{
    const { status, generation, signIn, logoutWarning, retryPending, retrySignOut } = useSession();
    const { t } = useI18n();
    useEffect(() =>
    {
        document.title = t("auth.login.documentTitle");
    }, [t]);
    const { query, recovered, dismiss } = useRecoverableSearchParams(parseReturnUrl, loginQueryGroups, generation);
    const navigate = useNavigate();
    const from = query ?? "/dashboard";

    if (status === "authenticated") return <Navigate to={from} replace />;

    return (
        <div className="flex min-h-svh flex-col bg-background text-foreground">
            <header className="border-b">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
                    <Link to="/" aria-label={t("landing.homeAria")} className="flex min-w-0 items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <ProductIdentity />
                    </Link>
                    <HeaderPreferences variant="public" />
                </div>
            </header>
            <main className="flex flex-1 items-center justify-center p-6">
                <div className="w-full max-w-sm space-y-6">
                    <div className="space-y-1 text-center">
                        <h1 className="text-xl font-semibold">{t("auth.login.title")}</h1>
                        <p className="text-sm text-muted-foreground">{t("auth.login.subtitle")}</p>
                    </div>
                    <UrlParameterNotice visible={recovered} dismiss={dismiss} />
                    {logoutWarning && <FeedbackNotice tone="warning" role="alert">{t("auth.login.logoutWarning")} <button type="button" disabled={retryPending} onClick={() => void retrySignOut()}>{t("auth.login.retrySignOut")}</button></FeedbackNotice>}
                    <LoginForm
                        onSubmit={async (credentials) =>
                        {
                            await signIn(credentials);
                            navigate(from, { replace: true });
                        }}
                    />
                    <nav className="flex flex-wrap justify-center gap-4 text-sm underline"><Link to="/auth/register">{t("auth.login.register")}</Link><Link to="/auth/recover">{t("auth.login.recover")}</Link></nav>
                </div>
            </main>
        </div>
    );
}
