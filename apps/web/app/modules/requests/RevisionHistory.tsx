import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { useEffect, useState } from "react";
import type { PublishedRequestType, RequestDetail } from "@workflow/contracts";
import { readRevision, readRevisions } from "~/services/requestService";
import { Button } from "~/components/ui/button";
import { useSession } from "~/modules/auth/sessionContext";
import { RevisionViewer } from "./RevisionViewer";

interface IRevisionHistoryProps { detail: RequestDetail; definition: PublishedRequestType | null; }
export function RevisionHistory({ detail, definition }: IRevisionHistoryProps)
{
    const { generation, user } = useSession();
    const scope = `${generation}:${user?.id}:${detail.id}`;
    return <History key={scope} detail={detail} definition={definition} generation={generation} signedIn={Boolean(user)} />;
}
interface IHistoryProps extends IRevisionHistoryProps { generation: number; signedIn: boolean; }
function History({ detail, definition, generation, signedIn }: IHistoryProps)
{
    const { locale, t } = useI18n();
    const [page, setPage] = useState(1);
    const [attempt, setAttempt] = useState(0);
    const [selected, setSelected] = useState("");
    const [snapshotAttempt, setSnapshotAttempt] = useState(0);
    const [list, setList] = useState<{ scope: string; result?: Awaited<ReturnType<typeof readRevisions>>; failure?: unknown } | null>(null);
    const [snapshot, setSnapshot] = useState<{ scope: string; result?: Awaited<ReturnType<typeof readRevision>>; failure?: unknown } | null>(null);
    const listScope = `${page}:${attempt}`;
    const snapshotScope = `${selected}:${snapshotAttempt}`;
    useEffect(() =>
    {
        const controller = new AbortController();
        if (signedIn) void readRevisions(detail.id, page, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setList({ scope: listScope, result });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setList({ scope: listScope, failure: failure ?? new Error("Request failed") });
        });
        return () => controller.abort();
    }, [detail.id, generation, signedIn, page, listScope]);
    useEffect(() =>
    {
        const controller = new AbortController();
        if (signedIn && selected) void readRevision(detail.id, selected, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setSnapshot({ scope: snapshotScope, result });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setSnapshot({ scope: snapshotScope, failure: failure ?? new Error("Request failed") });
        });
        return () => controller.abort();
    }, [detail.id, generation, signedIn, selected, snapshotScope]);
    const current = list?.scope === listScope ? list : null;
    const shown = snapshot?.scope === snapshotScope ? snapshot : null;
    const listError = current && "failure" in current && current.failure !== undefined
        ? presentLocalizedFailure(current.failure, t("requests.loadRevisionsError"), locale)
        : null;
    const snapshotError = shown && "failure" in shown && shown.failure !== undefined
        ? presentLocalizedFailure(shown.failure, t("requests.loadRevisionError"), locale)
        : null;
    const metadata = current?.result?.items.find((item) => item.id === selected);
    return <section aria-label={t("requests.revisionHistory")} className="space-y-4">
        <h2 className="text-lg font-semibold">{t("requests.revisionHistory")}</h2>
        {listError ? <div role="alert" className="space-y-2"><p>{listError.message}</p>{listError.requestId && <p className="text-sm text-muted-foreground">{t("collection.requestId")} <span className="select-all">{listError.requestId}</span></p>}{!listError.terminal && <Button onClick={() => setAttempt((value) => value + 1)}>{t("requests.retryRevisions")}</Button>}</div> : !current?.result ? <p role="status">{t("requests.loadingRevisions")}</p> : <>
            {current.result.items.length === 0 ? <p>{t("requests.noRevisions")}</p> : <label className="block space-y-2"><span>{t("requests.selectRevision")}</span><select className="w-full rounded-md border bg-background p-2" value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">{t("requests.chooseRevision")}</option>{current.result.items.map((item) => <option key={item.id} value={item.id}>{t("requests.revision", { number: item.revisionNumber })}{item.id === detail.submittedRevision?.id ? t("requests.current") : ""}</option>)}</select></label>}
            <nav aria-label={t("requests.revisionPages")} className="flex flex-wrap items-center gap-3"><Button disabled={!current.result.pagination.hasPrevious} onClick={() =>
{
 setSelected(""); setPage((value) => value - 1);
}}>{t("requests.previousRevisions")}</Button><span className="tabular-nums">{t("requests.page", { number: current.result.pagination.currentPage })}</span><Button disabled={!current.result.pagination.hasNext} onClick={() =>
{
 setSelected(""); setPage((value) => value + 1);
}}>{t("requests.nextRevisions")}</Button></nav>
        </>}
        {selected && (snapshotError ? <div role="alert" className="space-y-2"><p>{snapshotError.message}</p>{snapshotError.requestId && <p className="text-sm text-muted-foreground">{t("collection.requestId")} <span className="select-all">{snapshotError.requestId}</span></p>}{!snapshotError.terminal && <Button onClick={() => setSnapshotAttempt((value) => value + 1)}>{t("requests.retryRevision")}</Button>}</div> : shown?.result ? <RevisionViewer revision={shown.result} definition={definition?.versionId === shown.result.formDefinitionVersionId ? definition : null} cycleId={metadata?.cycleId} /> : <p role="status">{t("requests.loadingRevision")}</p>)}
    </section>;
}
