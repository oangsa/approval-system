import { useI18n } from "~/lib/i18n";
import { useState } from "react";
import { requestStatusSchema, type DepartmentSummary } from "@workflow/contracts";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { ActionButton } from "~/components/actions/ActionButton";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { Input } from "~/components/ui/input";
import { RequestTypeFilter } from "~/modules/requests/RequestTypeFilter";
import { requestStatusLabel } from "~/modules/requests/requestPresentation";
import { buildReportQuery, emptyReportFilters, writeReportFilters, type ReportFilters } from "./reportQuery";

interface IReportFiltersProps { filters: ReportFilters; generation: number; department: DepartmentSummary | null; onApply(value: ReportFilters): void; onClose(): void; }
export function ReportFiltersDialog({ filters, generation, department, onApply, onClose }: IReportFiltersProps)
{
    const { t, locale } = useI18n();
    const [draft, setDraft] = useState(filters);
    const [error, setError] = useState("");
    function update(key: keyof ReportFilters, value: string)
{
 setDraft((current) => ({ ...current, [key]: value })); setError("");
}
    const unavailable = draft.departmentId && !["ISNULL", "ISNOTNULL", department?.id].includes(draft.departmentId);
    return <CollectionDialog title={t("reports.ReportFilters")} description={t("reports.MatchAllSelectedConditionsChangesApplyWhenYouChooseApplyFilters")} onClose={onClose}>
        <form onSubmit={(event) =>
{
 event.preventDefault(); const result = buildReportQuery(writeReportFilters(new URLSearchParams(), draft)); if (result.error) setError(result.error === "Enter valid calendar dates." ? t("reports.ValidDates") : result.error === "Start date must be on or before end date." ? t("reports.DateRange") : t("reports.InvalidCriteria")); else onApply(draft);
}}>
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
                <label className="grid gap-2 text-sm">{t("reports.StatusCondition")}<select className={fieldClassName} value={draft.statusCondition} onChange={(event) => update("statusCondition", event.target.value)}><option value="EQUAL">{t("reports.Is")}</option><option value="NOTEQUAL">{t("reports.IsNot")}</option></select></label>
                <label className="grid gap-2 text-sm">{t("reviews.Status")}<select className={fieldClassName} value={draft.status} onChange={(event) => update("status", event.target.value)}><option value="">{t("reports.AllStatuses")}</option>{requestStatusSchema.options.map((status) => <option key={status} value={status}>{requestStatusLabel(status, locale)}</option>)}</select></label>
                <RequestTypeFilter value={draft.typeId} generation={generation} onChange={(value) => update("typeId", value)} />
                <label className="grid gap-2 text-sm">{t("reports.Department")}<select className={fieldClassName} value={draft.departmentId} onChange={(event) => update("departmentId", event.target.value)}><option value="">{t("reports.AllDepartments")}</option><option value="ISNULL">{t("reports.NoDepartment")}</option><option value="ISNOTNULL">{t("reports.AnyAssignedDepartment")}</option>{department && <option value={department.id}>{department.name}</option>}{unavailable && <option value={draft.departmentId}>{t("reports.PreviouslySelectedDepartment")}</option>}</select></label>
                <label className="grid gap-2 text-sm">{t("reports.CreatedFromBangkok")}<Input type="date" value={draft.createdFrom} onChange={(event) => update("createdFrom", event.target.value)} /></label>
                <label className="grid gap-2 text-sm">{t("reports.CreatedThroughBangkok")}<Input type="date" value={draft.createdTo} onChange={(event) => update("createdTo", event.target.value)} /></label>
                {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t p-4"><ActionButton type="button" variant="ghost" className="mr-auto" onClick={() =>
{
 setDraft({ ...emptyReportFilters }); setError("");
}}>{t("reviews.ResetFilters")}</ActionButton><ActionButton type="button" onClick={onClose}>{t("reviews.Cancel")}</ActionButton><ActionButton variant="primary" type="submit">{t("reports.ApplyFilters")}</ActionButton></div>
        </form>
    </CollectionDialog>;
}
