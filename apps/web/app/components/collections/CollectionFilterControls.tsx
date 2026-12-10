import { useState, type ReactNode } from "react";
import { ListFilter, X } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { useI18n } from "~/lib/i18n";
import { CollectionDialog } from "./CollectionDialog";

interface IFilterButtonProps
{
    count: number;
    open: boolean;
    onOpen(): void;
}

export function CollectionFilterButton({ count, open, onOpen }: IFilterButtonProps)
{
    const { t } = useI18n();
    return <ActionButton type="button" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen}>
        <ListFilter aria-hidden="true" className="size-4" />
        {t("requests.filters")}
        {count > 0 && <span aria-hidden="true" className="rounded bg-secondary px-1.5 text-xs tabular-nums">{count}</span>}
    </ActionButton>;
}

interface ICollectionFilterChip
{
    key: string;
    label: ReactNode;
    onRemove(): void;
}

interface ICollectionFilterChipsProps
{
    chips: ICollectionFilterChip[];
    onClear(): void;
}

export function CollectionFilterChips({ chips, onClear }: ICollectionFilterChipsProps)
{
    const { t } = useI18n();
    if (chips.length === 0) return null;
    const [removePrefix, removeSuffix] = t("requests.remove").split("{label}");

    return <div role="group" aria-label={t("reports.AppliedFilters")} className="flex min-w-0 max-w-full flex-wrap items-center gap-2 border-t pt-3">
        {chips.map((chip) => <ActionButton key={chip.key} type="button" size="small" className="min-w-0 max-w-full shrink bg-muted/40" onClick={chip.onRemove}>
            <span className="sr-only">{removePrefix}</span>
            <span className="min-w-0 whitespace-normal wrap-anywhere text-left">{chip.label}</span>
            <span className="sr-only">{removeSuffix}</span>
            <X aria-hidden="true" className="size-3 shrink-0" />
        </ActionButton>)}
        <ActionButton type="button" variant="ghost" size="small" onClick={onClear}>{t("requests.clearAll")}</ActionButton>
    </div>;
}

interface ICollectionFilterEditorProps<T>
{
    value: T;
    empty: T;
    onApply(value: T): void;
    onClose(): void;
    validate?(value: T): string | undefined;
    children(draft: T, setDraft: (draft: T) => void): ReactNode;
}

export function CollectionFilterEditor<T>({ value, empty, onApply, onClose, validate, children }: ICollectionFilterEditorProps<T>)
{
    const { t } = useI18n();
    const [draft, setDraft] = useState(value);
    const error = validate?.(draft);

    return <CollectionDialog title={t("requests.advancedFilters")} description={t("requests.filterDescription")} onClose={onClose}>
        <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">{children(draft, setDraft)}</div>
        {error && <p role="alert" className="px-4 pb-4 text-sm text-destructive sm:px-6">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t p-4 sm:px-6">
            <ActionButton type="button" variant="ghost" className="mr-auto" onClick={() => setDraft(empty)}>{t("requests.resetFilters")}</ActionButton>
            <ActionButton type="button" onClick={onClose}>{t("requests.cancel")}</ActionButton>
            <ActionButton type="button" variant="primary" disabled={!!error} onClick={() => onApply(draft)}>{t("requests.applyFilters")}</ActionButton>
        </div>
    </CollectionDialog>;
}
