import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { useI18n } from "~/lib/i18n";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { RevisionHistory } from "./RevisionHistory";
import { RequestOwnerActions } from "./RequestOwnerActions";
import { ArrowLeft } from "lucide-react";
import { AuditTimeline } from "./AuditTimeline";
import { Link, useLocation } from "react-router";
import { useSession } from "~/modules/auth/sessionContext";
import { useRef, type KeyboardEvent } from "react";
import type { PublishedRequestType, RequestDetail } from "@workflow/contracts";
import { resolveLocalizedText } from "@workflow/contracts";
import { PriorityBadge } from "~/components/status/PriorityBadge";
import { RequestResult, RequestStatus } from "./RequestResult";
import { requestTypeLabel } from "./requestPresentation";
import { ApprovalTab } from "./ApprovalTab";
import { DiscussionFilesPanel } from "./DiscussionFilesPanel";

const tabs = ["Overview", "Approval", "History", "Discussion / Files"] as const;
const tabKeys = ["overview", "approval", "history", "discussion"] as const;
const tabQueryGroups = ["tab"] as const;
function parseTabUrl(params: URLSearchParams)
{
    const tab = params.get("tab");
    return tab === null ? "overview" : tabKeys.find((key) => key === tab) ?? null;
}
interface IRequestDetailTabsProps { detail: RequestDetail; definition: PublishedRequestType | null; onChanged?: (detail: RequestDetail) => void; onUnavailable?: () => void; }
export function RequestDetailTabs({ detail, definition, onChanged, onUnavailable }: IRequestDetailTabsProps)
{
    const { user, generation } = useSession();
    const { state } = useLocation();
    const requestListSearch: unknown = state?.requestListSearch;
    const { setParams, query, recovered, dismiss } = useRecoverableSearchParams(parseTabUrl, tabQueryGroups, generation);
    const selected = tabKeys.indexOf(query ?? "overview");
    function setSelected(index: number)
    {
        setParams((current) =>
        {
            const next = new URLSearchParams(current);
            next.set("tab", tabKeys[index]!);
            return next;
        }, { state });
    }
    const refs = useRef<(HTMLButtonElement | null)[]>([]);
    const statusRef = useRef<HTMLSpanElement>(null);
    const { locale, t } = useI18n();
    const tabLabels = [t("requests.overview"), t("requests.approval"), t("requests.history"), t("requests.discussion")];
    function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number)
    {
        let next = index;
        if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        else return;
        event.preventDefault();
        setSelected(next);
        refs.current[next]?.focus();
    }
    return <div className="space-y-6">
        {user?.roles.includes("REQUESTER") && detail.requester.id === user.id && <Link to={{ pathname: "/requests", search: typeof requestListSearch === "string" ? requestListSearch : "" }} className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"><ArrowLeft aria-hidden="true" className="size-4" />{t("requests.myRequests")}</Link>}
        <UrlParameterNotice visible={recovered} dismiss={dismiss} />
        <header className="space-y-6 rounded-xl border bg-card p-5 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                    <p className="text-sm font-medium tabular-nums text-muted-foreground">{detail.requestNumber ?? t("requests.draftRequest")}</p>
                    <h1 className="wrap-anywhere text-3xl font-semibold tracking-tight sm:text-4xl">{detail.title || t("requests.untitled")}</h1>
                </div>
                <RequestStatus ref={statusRef} tabIndex={-1} status={detail.status} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 border-t pt-5 wrap-anywhere sm:grid-cols-2 xl:grid-cols-3 [&_dd]:font-medium [&_dt]:text-sm [&_dt]:text-muted-foreground">
                <div><dt>{t("requests.type")}</dt><dd>{definition ? resolveLocalizedText(definition.name, locale) : requestTypeLabel(detail.typeCode)}</dd></div>
                <div><dt>{t("requests.priority")}</dt><dd><PriorityBadge priority={detail.priority} /></dd></div>
                <div><dt>{t("requests.requester")}</dt><dd>{detail.requester.displayName}</dd></div>
                <div><dt>{t("requests.department")}</dt><dd>{detail.department?.name ?? t("requests.noDepartment")}</dd></div>
                <div><dt>{t("requests.lastUpdated")}</dt><dd><time dateTime={detail.updatedAt}>{formatInstantBangkok(detail.updatedAt, locale)}</time></dd></div>
            </dl>
            <RequestOwnerActions key={detail.id} detail={detail} onChanged={onChanged} onUnavailable={onUnavailable} onFocusFallback={() => statusRef.current?.focus()} />
        </header>
        <div role="tablist" aria-label={t("requests.details")} className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/60 p-1 sm:flex sm:flex-wrap">{tabs.map((tab, index) => <button key={tab} ref={(node) =>
        {
            refs.current[index] = node;
        }} type="button" role="tab" id={`request-tab-${index}`} aria-controls={`request-panel-${index}`} aria-selected={selected === index} tabIndex={selected === index ? 0 : -1} onClick={() => setSelected(index)} onKeyDown={(event) => navigate(event, index)} className="min-h-11 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none aria-selected:bg-card aria-selected:text-foreground aria-selected:shadow-sm">{tabLabels[index]}</button>)}</div>
        {tabs.map((tab, index) => <section key={tab} role="tabpanel" id={`request-panel-${index}`} aria-labelledby={`request-tab-${index}`} hidden={selected !== index} tabIndex={0} className="rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
            {index === 0 && <RequestResult detail={detail} definition={definition} showSummary={false} />}
            {index === 1 && selected === 1 && <ApprovalTab detail={detail} />}
            {index === 2 && selected === 2 && <div className="space-y-6 rounded-xl border bg-card p-5 sm:p-8"><RevisionHistory key={`${detail.id}:${detail.version}`} detail={detail} definition={definition} /><AuditTimeline key={`${detail.id}:${detail.version}`} requestId={detail.id} /></div>}
            {index === 3 && selected === 3 && <DiscussionFilesPanel key={detail.id} detail={detail} />}
        </section>)}
    </div>;
}
