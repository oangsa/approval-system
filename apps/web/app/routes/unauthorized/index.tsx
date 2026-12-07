import { useEffect } from "react";
import type { MetaArgs } from "react-router";
import { routeLocale } from "~/lib/i18n/routeLocale";
import { Link } from "react-router";
import { translate, useI18n } from "~/lib/i18n";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return [{ title: translate(routeLocale(matches), "unauthorized.documentTitle") }];
}

export default function UnauthorizedRoute()
{
    const { t } = useI18n();
    useEffect(() =>
    {
        document.title = t("unauthorized.documentTitle");
    }, [t]);

    return (
        <main className="mx-auto max-w-xl space-y-3 p-8">
            <h1 className="text-2xl font-semibold">{t("unauthorized.heading")}</h1>
            <p className="text-muted-foreground">{t("unauthorized.description")}</p>
            <Link to="/dashboard" className="text-sm font-medium underline underline-offset-4">{t("unauthorized.returnToDashboard")}</Link>
        </main>
    );
}