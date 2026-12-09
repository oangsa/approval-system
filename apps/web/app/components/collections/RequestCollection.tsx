import { useI18n } from "~/lib/i18n";
import type { AriaAttributes, ReactNode } from "react";
import type { z } from "zod";
import { paginationSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Inbox } from "lucide-react";

interface ICollectionSort
{
    orderBy: string;
    fields: Record<string, string>;
    onChange(orderBy: string): void;
}

interface ICollectionPageSize
{
    value: number | string;
    options: readonly number[];
    onChange(value: string): void;
}

export interface IRequestCollectionProps<T extends { id: string }>
{
    items: T[];
    pagination: z.infer<typeof paginationSchema> | null;
    loading: boolean;
    refreshing?: boolean;
    error: string;
    columns: string[];
    emptyMessage?: string;
    loadingMessage?: string;
    requestId?: string;
    onRetry?: () => void;
    emptyAction?: ReactNode;
    sort?: ICollectionSort;
    mobileSortHeader?: boolean;
    pageSize?: ICollectionPageSize;
    onPageChange(page: number): void;
    renderDesktopRow(item: T): ReactNode;
    renderMobileCard(item: T): ReactNode;
}

export function RequestCollection<T extends { id: string }>({ items, pagination, loading, refreshing = false, error, columns, emptyMessage, loadingMessage, requestId, onRetry, emptyAction, sort, mobileSortHeader, pageSize, onPageChange, renderDesktopRow, renderMobileCard }: IRequestCollectionProps<T>)
{
    const { t } = useI18n();
    if (error) return <div role="alert" className="space-y-3 rounded-lg border bg-card p-6"><p>{error}</p>{requestId && <p className="text-sm text-muted-foreground">{t("collection.requestId")} <span className="select-all">{requestId}</span></p>}{onRetry && <ActionButton type="button" className="min-h-11 border px-4 hover:bg-secondary" onClick={onRetry}>{t("collection.retry")}</ActionButton>}</div>;

    const columnsWithSort = columns.map((column) =>
    {
        const field = sort?.fields[column];
        const active = !!field && sort?.orderBy.startsWith(`${field} `);
        const direction: AriaAttributes["aria-sort"] = active ? sort?.orderBy.endsWith(" desc") ? "descending" : "ascending" : "none";
        const Icon = direction === "descending" ? ArrowDown : direction === "ascending" ? ArrowUp : ArrowUpDown;
        const nextDirection = direction === "ascending" ? "desc" : "asc";
        const button = field && sort ? <ActionButton type="button" variant="ghost" className="min-h-11 gap-1.5 whitespace-nowrap px-2 text-xs" onClick={() => sort.onChange(`${field} ${nextDirection}`)}>{column}<Icon aria-hidden="true" className="size-3.5" /></ActionButton> : null;
        return { column, direction, button };
    });

    return <div className="space-y-4" aria-busy={loading || refreshing}>
        {loading && <p role="status" className="text-sm text-muted-foreground">{loadingMessage ?? t("collection.loading")}</p>}
        {refreshing && <p role="status" className="text-sm text-muted-foreground">{t("collection.refreshing")}</p>}
        {!loading && !items.length && <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center"><Inbox aria-hidden="true" className="size-8 text-muted-foreground" /><p role="status" className="text-sm text-muted-foreground">{emptyMessage ?? t("collection.empty")}</p>{emptyAction}</div>}
        {(loading || items.length > 0) && <div className="hidden overflow-x-auto rounded-lg border bg-card md:block"><table className="w-full text-left text-sm"><caption className="sr-only">{t("collection.caption")}</caption><thead className="bg-muted/60 text-muted-foreground"><tr>{columnsWithSort.map(({ column, direction, button }) => <th key={column} scope="col" aria-sort={button ? direction : undefined} className="px-3 py-2 text-xs font-medium">{button ?? column}</th>)}</tr></thead><tbody>{loading ? [1, 2, 3].map((row) => <tr key={row}><td colSpan={Math.max(1, columns.length)} className="p-3"><div aria-hidden="true" className="h-12 rounded bg-muted motion-safe:animate-pulse" /></td></tr>) : items.map((item) => <tr key={item.id} className="border-t transition-colors hover:bg-muted/40 motion-reduce:transition-none">{renderDesktopRow(item)}</tr>)}</tbody></table></div>}
        {mobileSortHeader && sort && (loading || items.length > 0) && <div role="group" aria-label={t("collection.sort")} className="flex flex-wrap gap-1 rounded-lg border bg-card px-2 md:hidden">
            {columnsWithSort.filter(({ button }) => button).map(({ column, direction, button }) => <div key={column}>{button}<span className="sr-only">{t(direction === "none" ? "collection.unsorted" : direction === "ascending" ? "collection.ascending" : "collection.descending")}</span></div>)}
        </div>}
        {loading && <div aria-hidden="true" className="space-y-3 md:hidden motion-safe:animate-pulse">{[1, 2, 3].map((row) => <div key={row} className="h-24 rounded-lg border bg-muted" />)}</div>}
        {!loading && items.length > 0 && <ul className="space-y-3 md:hidden">{items.map((item) => <li key={item.id} className="rounded-lg border bg-card p-4">{renderMobileCard(item)}</li>)}</ul>}
        {!loading && pagination && <nav aria-label={t("collection.pagination")} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border bg-card px-3 py-2 text-sm">
            <div className="space-y-0.5 text-muted-foreground tabular-nums">
                <p aria-live="polite">{t("collection.results", { count: pagination.totalCount })}</p>
                {items.length > 0 && <p className="text-xs">{t("collection.showing", { start: (pagination.currentPage - 1) * pagination.pageSize + 1, end: (pagination.currentPage - 1) * pagination.pageSize + items.length })}</p>}
            </div>
            <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-2">
                {pageSize && <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    {t("collection.rowsPerPage")}
                    <select className="min-h-11 w-auto rounded-lg border bg-background px-2 text-sm text-foreground tabular-nums focus-visible:outline-2 focus-visible:outline-ring md:min-h-9" value={pageSize.value} onChange={(event) => pageSize.onChange(event.target.value)}>
                        {pageSize.options.map((size) => <option key={size} value={size}>{size}</option>)}
                    </select>
                </label>}
                <div className="flex items-center gap-1.5">
                    <ActionButton type="button" size="icon" aria-label={t("collection.previous")} title={t("collection.previous")} disabled={refreshing || !pagination.hasPrevious} onClick={() => onPageChange(pagination.currentPage - 1)}>
                        <ChevronLeft aria-hidden="true" className="size-4" />
                    </ActionButton>
                    {pagination.totalPages > 0 && <p aria-live="polite" className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {t("collection.page", { page: pagination.currentPage, pages: pagination.totalPages })}
                    </p>}
                    <ActionButton type="button" size="icon" aria-label={t("collection.next")} title={t("collection.next")} disabled={refreshing || !pagination.hasNext} onClick={() => onPageChange(pagination.currentPage + 1)}>
                        <ChevronRight aria-hidden="true" className="size-4" />
                    </ActionButton>
                </div>
            </div>
        </nav>}
    </div>;
}
