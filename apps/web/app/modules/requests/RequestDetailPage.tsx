import { useScopedState } from "~/lib/useScopedState";
import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { PublishedRequestType, RequestDetail } from "@workflow/contracts";
import { readRequestResult } from "~/services/requestService";
import { Button } from "~/components/ui/button";
import { useSession } from "~/modules/auth/sessionContext";
import { RequestDetailTabs } from "./RequestDetailTabs";

export function RequestDetailPage()
{
    const { t, locale } = useI18n();
    const { id } = useParams();
    const { generation, user } = useSession();
    const userId = user?.id;
    const scope = `${generation}:${user?.id ?? ""}:${id ?? ""}`;
    const [attempt, setAttempt] = useState(0);
    const loadScope = JSON.stringify([scope, attempt]);
    const [error, setError] = useScopedState<{ scope: string; failure: unknown } | null>(loadScope, null);
    const [result, setResult] = useScopedState<{ scope: string; detail: RequestDetail; definition: PublishedRequestType | null } | null>(loadScope, null);
    useEffect(() =>
    {
        const controller = new AbortController();
        if (!id || !userId) return () => controller.abort();
        readRequestResult(id, controller.signal, generation).then(({ detail, definition }) =>
        {
            if (!controller.signal.aborted) setResult({ scope, detail, definition });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setError({ scope, failure });
        });
        return () => controller.abort();
    }, [id, attempt, generation, userId, scope, setError, setResult]);
    const viewError = error?.scope === scope ? presentLocalizedFailure(error.failure, t("requests.loadRequestError"), locale) : null;
    return <div className="mx-auto max-w-5xl space-y-6">{viewError ? <div role="alert" className="space-y-3 rounded-lg border bg-card p-6"><p>{viewError.message}</p>{viewError.requestId && <p className="text-sm text-muted-foreground">{t("collection.requestId")} <span className="select-all">{viewError.requestId}</span></p>}{viewError.status === 403 && <Link className="inline-block rounded-md bg-primary px-4 py-2 text-primary-foreground" to="/dashboard">{t("requests.dashboard")}</Link>}{!viewError.terminal && <Button onClick={() => setAttempt((value) => value + 1)}>{t("requests.retry")}</Button>}</div> : result?.scope === scope ? <RequestDetailTabs key={scope} detail={result.detail} definition={result.definition} onChanged={(detail) => setResult({ ...result, detail })} onUnavailable={() => setAttempt((value) => value + 1)} /> : <div role="status" className="grid min-h-[calc(100svh-7rem)] place-content-center justify-items-center gap-3 text-sm text-muted-foreground lg:min-h-[calc(100svh-8rem)]">
        <LoaderCircle aria-hidden="true" className="size-7 text-primary motion-safe:animate-spin" />
        <span>{t("requests.loadingRequest")}</span>
    </div>}</div>;
}
