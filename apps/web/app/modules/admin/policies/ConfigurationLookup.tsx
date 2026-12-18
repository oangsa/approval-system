import { useScopedState } from "~/lib/useScopedState";
import { useEffect, useState } from "react";
import { type IPageResult } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { Input } from "~/components/ui/input";
import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure, formatErrorWithRequestId } from "~/lib/i18n/errors";
import { useSession } from "~/modules/auth/sessionContext";
import { formatSelectionLabel, lookupConfiguration, lookupSelection, type ISelection, type LookupKind } from "~/services/configurationService";
interface IConfigurationLookupProps
{
    label: string; kind: LookupKind; values: string[]; multiple?: boolean; optional?: boolean; emptyLabel?: string;
    onChange(values: string[]): void;
}
export function ConfigurationLookup({ label, kind, values, multiple = false, optional = false, emptyLabel, onChange }: IConfigurationLookupProps)
{
    const { generation } = useSession();
    const { t, locale } = useI18n();
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<string[]>([]);
    const [input, setInput] = useState("");
    const [term, setTerm] = useState("");
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<IPageResult<ISelection> | null>(null);
    const [retry, setRetry] = useState(0);
    const loadScope = JSON.stringify([open, kind, term, page, generation, retry]);
    const [loading, setLoading] = useScopedState(loadScope, open);
    const [lookupFailure, setLookupFailure] = useScopedState<unknown>(loadScope, null);
    const identities = JSON.stringify(values);
    const labelScope = JSON.stringify([kind, identities, generation]);
    const [labels, setLabels] = useScopedState<ISelection[]>(labelScope, []);
    useEffect(() =>
    {
        const controller = new AbortController();
        void Promise.all((JSON.parse(identities) as string[]).map((id) => lookupSelection(kind, id, controller.signal, generation).catch((): ISelection => ({ id, label: "", labelKey: "admin.chooseAgain" })))).then((items) =>
        {
            if (!controller.signal.aborted) setLabels(items);
        });
        return () => controller.abort();
    }, [kind, identities, generation, setLabels]);
    useEffect(() =>
    {
        const timer = setTimeout(() =>
        {
            setTerm(input.trim()); setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [input]);
    useEffect(() =>
    {
        if (!open) return;
        const controller = new AbortController();
        void lookupConfiguration(kind, term, page, controller.signal, generation).then((next) =>
        {
            if (!controller.signal.aborted)
            {
                setResult(next);
                setLookupFailure(null);
            }
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted)
            {
                setLookupFailure(failure);
            }
        }).finally(() =>
        {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [open, kind, term, page, generation, retry, setLoading, setLookupFailure]);
    const lookupErrorView = lookupFailure !== null ? presentLocalizedFailure(lookupFailure, t("admin.lookupFailed"), locale) : null;
    const error = lookupErrorView ? formatErrorWithRequestId(lookupErrorView.message, lookupErrorView.requestId, locale) : "";
    function choose(item: ISelection)
    {
        if (!multiple)
        {
            onChange([item.id]); setOpen(false); return;
        }
        setSelected((previous) => previous.includes(item.id) ? previous.filter((id) => id !== item.id) : [...previous, item.id]);
    }
    function selection(item: ISelection)
    {
        return <ActionButton type="button" aria-pressed={multiple ? selected.includes(item.id) : undefined} disabled={loading || input.trim() !== term} onClick={() => choose(item)}>{multiple && selected.includes(item.id) ? t("admin.remove") : t("admin.select")} {formatSelectionLabel(item, locale)}</ActionButton>;
    }
    return <div className="space-y-2">
        <p className="text-sm font-medium">{label}</p>
        <p className="break-words text-sm text-muted-foreground">{values.length ? labels.length ? labels.map((item) => formatSelectionLabel(item, locale)).join(", ") : t("admin.loadingSelection") : optional ? emptyLabel ?? t("admin.allDepartments") : t("admin.noSelection")}</p>
        <div className="flex flex-wrap gap-2"><ActionButton type="button" onClick={() =>
        {
            setSelected(values); setInput(""); setTerm(""); setPage(1); setOpen(true);
        }}>{t("admin.chooseLabel", { label: label.toLowerCase() })}</ActionButton>{(optional || multiple) && values.length > 0 && <ActionButton type="button" onClick={() => onChange([])}>{t("admin.clearLabel", { label: label.toLowerCase() })}</ActionButton>}</div>
        {open && <CollectionDialog title={t("admin.chooseLabel", { label: label.toLowerCase() })} description={t("admin.lookupDescription")} onClose={() => setOpen(false)}>
            <div className="space-y-4 p-6">
                <label className="grid gap-2 text-sm">{t("admin.searchLabel", { label: label.toLowerCase() })}<Input value={input} onChange={(event) => setInput(event.target.value)} /></label>
                <RequestCollection items={result?.items ?? []} pagination={result?.pagination ?? null} loading={loading} error={error} columns={[t("admin.name"), t("admin.select")]} emptyMessage={t("admin.noMatches")} onRetry={() => setRetry((value) => value + 1)} onPageChange={setPage} renderDesktopRow={(item) => <><td className="p-3">{formatSelectionLabel(item, locale)}</td><td className="p-3">{selection(item)}</td></>} renderMobileCard={(item) => <div>{selection(item)}</div>} />
                {multiple && <div className="flex flex-wrap justify-end gap-2"><p className="text-sm">{t("admin.selectedCount", { count: selected.length })}</p><ActionButton type="button" onClick={() => setOpen(false)}>{t("admin.cancel")}</ActionButton><ActionButton type="button" variant="primary" disabled={!selected.length || selected.length > 50} onClick={() =>
                {
                    onChange(selected); setOpen(false);
                }}>{t("admin.applySelection")}</ActionButton></div>}
            </div>
        </CollectionDialog>}
    </div>;
}
