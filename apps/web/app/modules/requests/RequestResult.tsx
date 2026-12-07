import { useI18n } from "~/lib/i18n";
import type { Ref } from "react";
import { resolveLocalizedText, type PublishedRequestType, type RequestDetail } from "@workflow/contracts";
import { LineItemsSummary } from "~/components/forms/LineItemsEditor";
import { StatusBadge } from "~/components/status/StatusBadge";
import { PriorityBadge } from "~/components/status/PriorityBadge";
import { requestTypeLabel } from "./requestPresentation";

export interface IRequestResultProps { detail: RequestDetail; definition?: PublishedRequestType | null; showSummary?: boolean; }
interface IRequestStatusProps { status: RequestDetail["status"]; ref?: Ref<HTMLSpanElement>; tabIndex?: number; }
export function RequestStatus({ status, ref, tabIndex }: IRequestStatusProps)
{
    return <StatusBadge ref={ref} tabIndex={tabIndex} status={status} />;
}
export function RequestResult({ detail, definition, showSummary = true }: IRequestResultProps)
{
    const revision = detail.status === "RETURNED" ? detail.workingRevision : detail.submittedRevision ?? detail.workingRevision;
    const SectionHeading = showSummary ? "h3" : "h2";
    const fields = Object.entries(revision?.fields ?? {});
    const { locale, t } = useI18n();
    return <section aria-label={t("requests.result")} className="divide-y rounded-xl border bg-card px-5 wrap-anywhere sm:px-8">
        {showSummary && <div className="space-y-4 py-5 sm:py-6">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <h2 className="min-w-0 text-xl font-semibold">{detail.title || t("requests.untitled")}</h2><RequestStatus status={detail.status} />
            </div>
            <dl className="grid gap-4 sm:grid-cols-2 [&_dt]:text-sm [&_dt]:text-muted-foreground">
                <div><dt>{t("requests.number")}</dt><dd>{detail.requestNumber ?? t("requests.unassigned")}</dd></div>
                <div><dt>{t("requests.department")}</dt><dd>{detail.department?.name ?? t("requests.unassigned")}</dd></div>
                <div><dt>{t("requests.priority")}</dt><dd><PriorityBadge priority={detail.priority} /></dd></div>
                <div><dt>{t("requests.type")}</dt><dd>{definition ? resolveLocalizedText(definition.name, locale) : requestTypeLabel(detail.typeCode)}</dd></div>
            </dl>
        </div>}
        <div className="space-y-2 py-5 sm:py-6">
            <SectionHeading className="font-semibold">{t("requests.justification")}</SectionHeading>
            <p className="max-w-prose leading-relaxed whitespace-pre-wrap">{detail.justification || t("requests.noJustification")}</p>
        </div>
        {fields.length > 0 && <div className="space-y-4 py-5 sm:py-6">
            <SectionHeading className="font-semibold">{t("requests.details")}</SectionHeading>
            <dl className="grid gap-4 sm:grid-cols-2">{fields.map(([key, value]) =>
            {
                const field = definition?.fields.find((candidate) => candidate.key === key);
                const option = field?.constraints?.options?.find((candidate) => candidate.value === value);
                return <div key={key}>
                    <dt className="text-sm text-muted-foreground">{field ? resolveLocalizedText(field.label, locale) : key.replace(/([A-Z])/g, " $1").replace(/^./, (initial) => initial.toUpperCase())}</dt>
                    <dd>{typeof value === "boolean" ? value ? t("requests.yes") : t("requests.no") : option ? resolveLocalizedText(option.label, locale) : String(value)}</dd>
                </div>;
            })}</dl>
        </div>}
        {revision && (revision.lineItems.length > 0 || revision.amount !== null) && <div className="space-y-3 py-5 sm:py-6">
            <SectionHeading className="font-semibold">{revision.lineItems.length ? t("requests.lineItems") : t("requests.amount")}</SectionHeading>
            <LineItemsSummary items={revision.lineItems} amount={revision.amount} currency={revision.currency} locale={locale} />
        </div>}
    </section>;
}
