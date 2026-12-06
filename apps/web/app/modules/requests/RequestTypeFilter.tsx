import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { resolveLocalizedText } from "@workflow/contracts";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { Input } from "~/components/ui/input";
import { searchRequestTypes } from "~/services/requestService";
import type { RequestTypeSelection } from "./useRequestTypeSelection";

interface IRequestTypeFilterProps
{
    value: string;
    generation: number;
    selectedType?: RequestTypeSelection;
    onResolve?(type: RequestTypeSelection): void;
    invalid?: boolean;
    describedBy?: string;
    onChange(value: string): void;
}

export function RequestTypeFilter({ value, generation, selectedType, onResolve, invalid, describedBy, onChange }: IRequestTypeFilterProps)
{
    const { locale, t } = useI18n();
    const id = useId();
    const trigger = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState("");
    const [term, setTerm] = useState("");
    const [page, setPage] = useState(1);
    const [attempt, setAttempt] = useState(0);
    const [selection, setSelection] = useState<RequestTypeSelection | null>(null);
    const key = `${generation}:${term}:${page}:${attempt}`;
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof searchRequestTypes>>; failure?: unknown } | null>(null);
    useEffect(() =>
    {
        const trimmed = input.trim();
        if (trimmed === term) return;
        const timer = setTimeout(() =>
        {
            setTerm(trimmed);
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [input, term]);
    useEffect(() =>
    {
        if (!open) return;
        const controller = new AbortController();
        searchRequestTypes(term, page, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((error: unknown) =>
        {
            if (!controller.signal.aborted) setState({ key, failure: error ?? new Error("Request failed") });
        });
        return () => controller.abort();
    }, [open, key, term, page, generation]);
    const current = state?.key === key && input.trim() === term ? state : null;
    const chosen = selection?.id === value ? selection : selectedType?.id === value ? selectedType : undefined;
    const selectedLabel = chosen ? `${resolveLocalizedText(chosen.name, locale)} (${chosen.code})` : t("requests.selectedType");
    const error = current?.failure ? presentLocalizedFailure(current.failure, t("requests.wLoadTypes"), locale) : null;
    return <div className="min-w-0 space-y-2">
        <div className="flex items-center justify-between"><span id={`${id}-label`} className="text-xs font-medium text-muted-foreground">{t("requests.type")}</span>{value && <ActionButton type="button" variant="ghost" size="small" className="min-h-0 px-0 py-0 text-xs underline" onClick={() => onChange("")}>{t("requests.clearType")}</ActionButton>}</div>
        <ActionButton ref={trigger} type="button" aria-invalid={invalid || undefined} aria-describedby={describedBy} className="w-full min-w-0 justify-between px-3 text-left aria-invalid:border-destructive" aria-labelledby={`${id}-label ${id}-value`} aria-expanded={open} aria-controls={`${id}-options`} onClick={() =>
        {
            setState(null);
            setOpen((current) => !current);
        }}><span id={`${id}-value`} className="truncate">{value ? selectedLabel : t("requests.allTypes")}</span><ChevronDown aria-hidden="true" className="size-4 shrink-0" /></ActionButton>
        {open && <div id={`${id}-options`} className="space-y-3 rounded-md border p-3">
            <label className="grid gap-1 text-sm">{t("requests.searchTypes")}<Input value={input} maxLength={100} onChange={(event) => setInput(event.target.value)} placeholder={t("requests.typePlaceholder")} /></label>
            {!current && <p role="status" className="text-sm text-muted-foreground">{t("requests.wLoadingTypes")}</p>}
            {error && <div role="alert" className="space-y-1 text-sm"><p>{error.message}</p>{error.requestId && <p className="text-muted-foreground">{t("collection.requestId")} <span className="select-all">{error.requestId}</span></p>}{!error.terminal && <ActionButton className="mt-2 border px-3 py-2" type="button" onClick={() => setAttempt((value) => value + 1)}>{t("requests.retryTypes")}</ActionButton>}</div>}
            {current?.result && <>
                <p className="text-xs text-muted-foreground">{t("requests.typeHint")}</p>
                {!current.result.items.length && <p className="text-sm">{t("requests.noTypeMatches")}</p>}
                <ul className="max-h-44 space-y-1 overflow-y-auto">{current.result.items.map((type) => <li key={type.id}><ActionButton type="button" variant="ghost" className="w-full min-w-0 justify-start whitespace-normal px-3 text-left" onClick={() =>
                {
                    setSelection(type);
                    onResolve?.(type);
                    onChange(type.id);
                    setOpen(false);
                    trigger.current?.focus();
                }}><span className="min-w-0 wrap-anywhere">{resolveLocalizedText(type.name, locale)} <span className="text-muted-foreground">({type.code})</span>{type.id === value ? t("requests.selected") : ""}</span></ActionButton></li>)}</ul>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"><ActionButton type="button" size="small" disabled={!current.result.pagination.hasPrevious} onClick={() => setPage((value) => value - 1)}>{t("requests.wPreviousTypes")}</ActionButton><span>{t("requests.typesCount", { count: current.result.pagination.totalCount })}</span><ActionButton type="button" size="small" disabled={!current.result.pagination.hasNext} onClick={() => setPage((value) => value + 1)}>{t("requests.wNextTypes")}</ActionButton></div>
            </>}
        </div>}
    </div>;
}
