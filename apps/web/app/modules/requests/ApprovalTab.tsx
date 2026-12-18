import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { useEffect, useState } from "react";
import type { ApproverSummary, RequestDetail } from "@workflow/contracts";
import { useSession } from "~/modules/auth/sessionContext";
import { readApprovers } from "~/services/requestService";
import { Button } from "~/components/ui/button";
import { ApprovalProgress } from "./ApprovalProgress";

interface IApprovalTabProps { detail: RequestDetail; }
export function ApprovalTab({ detail }: IApprovalTabProps)
{
    const { t, locale } = useI18n();
    const { user, generation } = useSession();
    const [attempt, setAttempt] = useState(0);
    const userId = user?.id;
    const scope = `${generation}:${user?.id ?? ""}:${detail.id}:${detail.version}:${attempt}`;
    const [state, setState] = useState<{ scope: string; approvers?: ApproverSummary[]; failure?: unknown } | null>(null);
    useEffect(() =>
    {
        if (!userId) return;
        const controller = new AbortController();
        void readApprovers(detail.id, controller.signal, generation).then((approvers) =>
        {
            if (!controller.signal.aborted) setState({ scope, approvers });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setState({ scope, failure });
        });
        return () => controller.abort();
    }, [detail.id, generation, scope, userId]);
    const current = state?.scope === scope ? state : null;
    const error = current?.failure ? presentLocalizedFailure(current.failure, t("requests.loadApprovalError"), locale) : null;
    const activeStage = current?.approvers?.find((slot) => slot.status === "ACTIONABLE")?.stageNumber ?? null;
    return <div className="space-y-5 rounded-xl border bg-card p-5 sm:p-8">
        <div className="space-y-1"><h2 className="text-lg font-semibold">{t("requests.currentApproval")}</h2>{current?.approvers && <p className="text-sm text-muted-foreground">{activeStage === null ? t("requests.noActiveStage") : t("requests.stageActive", { stage: activeStage })}</p>}</div>
        {error ? <div role="alert" className="space-y-3"><p>{error.message}</p>{error.requestId && <p className="select-text text-sm">{t("requests.requestId", { id: error.requestId })}</p>}{!error.terminal && <Button onClick={() => setAttempt((value) => value + 1)}>{t("requests.retry")}</Button>}</div> : current?.approvers ? <ApprovalProgress approvers={current.approvers} currentStageNumber={activeStage} userId={user?.id} /> : <p role="status">{t("requests.loadingApproval")}</p>}
    </div>;
}
