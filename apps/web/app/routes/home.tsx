import type { MetaArgs } from "react-router";
import { routeLocale } from "~/lib/i18n/routeLocale";
import { useEffect } from "react";
import { Navigate } from "react-router";
import { translate, useI18n } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";
import { LandingPage } from "~/modules/landing/LandingPage";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return [
        { title: translate(routeLocale(matches), "home.title") },
        { name: "description", content: translate(routeLocale(matches), "home.description") },
    ];
}

export default function Home()
{
    const { status } = useSession();
    const { t } = useI18n();
    const title = t("home.title");

    useEffect(() =>
    {
        if (status !== "authenticated" && typeof document !== "undefined")
        {
            document.title = title;
        }
    }, [status, title]);

    return status === "authenticated" ? <Navigate to="/dashboard" replace /> : <LandingPage />;
}
