import { ChevronLeft, ChevronRight } from "lucide-react";
import type { z } from "zod";
import type { paginationSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { useI18n } from "~/lib/i18n";

export interface ICollectionPageSize
{
    value: number | string;
    options: readonly number[];
    onChange(value: string): void;
}

interface ICollectionPaginationProps
{
    pagination: z.infer<typeof paginationSchema>;
    itemCount: number;
    refreshing?: boolean;
    pageSize?: ICollectionPageSize;
    onPageChange(page: number): void;
}

export function CollectionPagination({ pagination, itemCount, refreshing, pageSize, onPageChange }: ICollectionPaginationProps)
{
    const { t } = useI18n();
    return <nav aria-label={t("collection.pagination")} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border bg-card px-3 py-2 text-sm">
        <div className="space-y-0.5 text-muted-foreground tabular-nums">
            <p aria-live="polite">{t("collection.results", { count: pagination.totalCount })}</p>
            {itemCount > 0 && <p className="text-xs">{t("collection.showing", { start: (pagination.currentPage - 1) * pagination.pageSize + 1, end: (pagination.currentPage - 1) * pagination.pageSize + itemCount })}</p>}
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
    </nav>;
}
