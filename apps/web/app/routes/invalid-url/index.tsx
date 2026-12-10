import { ArrowLeft, Link2Off } from "lucide-react";
import { useEffect } from "react";
import { data, useNavigate, type MetaArgs } from "react-router";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { translate, useI18n } from "~/lib/i18n";
import { routeLocale } from "~/lib/i18n/routeLocale";

export function loader()
{
    return data(null, { status: 404 });
}

export function meta({ matches }: Pick<MetaArgs, "matches">)
{
    return [{ title: translate(routeLocale(matches), "root.invalidUrl") }];
}

export default function InvalidUrlRoute()
{
    const { t } = useI18n();
    const navigate = useNavigate();
    const title = t("root.invalidUrl");
    useEffect(() =>
    {
        document.title = title;
    }, [title]);

    function goBack()
    {
        const navigation = (window as Window & { navigation?: { canGoBack: boolean } }).navigation;
        const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (navigation?.canGoBack ?? historyIndex > 0)
        {
            void navigate(-1);
            return;
        }

        const referrer = document.referrer ? new URL(document.referrer) : null;
        if (referrer?.origin === window.location.origin && referrer.pathname !== window.location.pathname)
        {
            window.location.replace(referrer.href);
            return;
        }
        void navigate("/", { replace: true });
    }

    return <main className="mx-auto grid min-h-dvh max-w-lg items-center px-4 py-8">
        <div className="space-y-5 rounded-xl border bg-card p-6 sm:p-8">
            <div className="grid size-11 place-items-center rounded-lg bg-muted text-muted-foreground">
                <Link2Off aria-hidden="true" className="size-5" />
            </div>
            <PageHeader title={title} description={t("root.invalidUrlDescription")} />
            <ActionButton type="button" variant="primary" onClick={goBack}>
                <ArrowLeft aria-hidden="true" className="size-4" />
                {t("root.back")}
            </ActionButton>
        </div>
    </main>;
}
