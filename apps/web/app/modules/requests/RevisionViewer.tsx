import { useI18n } from "~/lib/i18n";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { resolveLocalizedText, type PublishedRequestType, type RequestRevision } from "@workflow/contracts";
import { LineItemsSummary } from "~/components/forms/LineItemsEditor";

interface IRevisionViewerProps { revision: RequestRevision; definition?: PublishedRequestType | null; cycleId?: string; }
export function RevisionViewer({ revision, definition, cycleId }: IRevisionViewerProps)
{
    const { locale, t } = useI18n();
    return <section aria-label={t("requests.revisionSnapshot")} className="space-y-4 rounded-lg border p-4 wrap-anywhere">
        <h3 className="font-semibold">{t("requests.revision", { number: revision.revisionNumber })}</h3>
        <p className="text-sm text-muted-foreground">{t("requests.formVersion", { version: definition?.versionId === revision.formDefinitionVersionId ? definition.versionNumber : revision.formDefinitionVersionId })}{cycleId && <> · {t("requests.cycle", { id: cycleId })}</>}</p>
        {revision.submittedAt && <p className="text-sm text-muted-foreground">{t("requests.submittedAt", { date: formatInstantBangkok(revision.submittedAt, locale) })}</p>}
        <dl className="grid gap-4 sm:grid-cols-2">{Object.entries(revision.fields).map(([key, value]) =>
        {
            const field = definition?.fields.find((candidate) => candidate.key === key);
            const option = field?.constraints?.options?.find((candidate) => candidate.value === value);
            return <div key={key}><dt className="text-sm text-muted-foreground">{field ? resolveLocalizedText(field.label, locale) : key}</dt><dd>{typeof value === "boolean" ? value ? t("requests.yes") : t("requests.no") : option ? resolveLocalizedText(option.label, locale) : String(value ?? "—")}</dd></div>;
        })}</dl>
        {(revision.lineItems.length > 0 || revision.amount !== null) && <LineItemsSummary items={revision.lineItems} amount={revision.amount} currency={revision.currency} locale={locale} />}
    </section>;
}
