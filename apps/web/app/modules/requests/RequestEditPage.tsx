import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useSession } from "~/modules/auth/sessionContext";
import { resumeDraft } from "~/services/requestService";
import { ActionButton } from "~/components/actions/ActionButton";
import { RequestWizard } from "./RequestWizard";

export function RequestEditPage()
{
    const { locale, t } = useI18n();
    const { id } = useParams();
    const { user, generation } = useSession();
    const scope = `${generation}:${user?.id}:${id}`;
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<{ scope: string; result?: Awaited<ReturnType<typeof resumeDraft>>; failure?: unknown } | null>(null);
    useEffect(() =>
    {
        if (!id || !user?.roles.includes("REQUESTER")) return;
        const controller = new AbortController();
        setState(null);
        resumeDraft(id, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setState({ scope, result });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setState({ scope, failure: failure ?? new Error("Request failed") });
        });
        return () => controller.abort();
    }, [id, user?.id, generation, scope, attempt]);
    if (!user?.roles.includes("REQUESTER")) return <p role="alert">{t("requests.editDenied")}</p>;
    const current = state?.scope === scope ? state : null;
    if (current?.result) return <RequestWizard key={scope} initial={current.result} />;
    if (current?.failure)
    {
        const error = presentLocalizedFailure(current.failure, t("requests.editError"), locale);
        return <div role="alert" className="space-y-3"><p>{error.message}</p>{error.requestId && <p className="text-sm text-muted-foreground">{t("collection.requestId")} <span className="select-all">{error.requestId}</span></p>}{!error.terminal && <ActionButton onClick={() => setAttempt((value) => value + 1)}>{t("requests.retryDraft")}</ActionButton>}<Link className="block underline" to="/requests">{t("requests.myRequests")}</Link></div>;
    }
    return <p role="status">{t("requests.loadingDraft")}</p>;
}
