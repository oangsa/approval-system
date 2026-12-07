import { resolveLocalizedText, type RequestField } from "@workflow/contracts";
import { useI18n } from "~/lib/i18n";
import { Input } from "~/components/ui/input";

export const fieldClassName = "w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none";
export interface IFieldRendererProps
{
    field: RequestField;
    value: unknown;
    onChange(value: unknown): void;
    error?: string;
    locale?: "en" | "th";
    idPrefix?: string;
}
export function FieldRenderer({ field, value, onChange, error, locale: requestedLocale, idPrefix = "fields" }: IFieldRendererProps)
{
    const { t, locale: activeLocale } = useI18n();
    const locale = requestedLocale ?? activeLocale;
    const id = `${idPrefix}.${field.key}`;
    const labelText = resolveLocalizedText(field.label, locale);
    const descriptionText = resolveLocalizedText(field.description, locale);
    const props = { id, name: id, required: field.required, "aria-invalid": !!error, "aria-describedby": [descriptionText ? `${id}.help` : "", error ? `${id}.error` : ""].filter(Boolean).join(" ") || undefined, className: fieldClassName };
    return <div className="space-y-2">
        <label htmlFor={id} className="block text-sm font-medium">{labelText}{field.required && t("field.required")}</label>
        {field.kind === "SELECT" ? <select {...props} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)}><option value="">{t("field.choose")}</option>{field.constraints?.options?.map((option) => <option key={option.value} value={option.value}>{resolveLocalizedText(option.label, locale)}</option>)}</select>
            : field.kind === "TEXTAREA" ? <textarea {...props} rows={4} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} />
                : field.kind === "BOOLEAN" ? <select {...props} value={typeof value === "boolean" ? String(value) : ""} onChange={(event) => onChange(event.target.value === "" ? undefined : event.target.value === "true")}><option value="">{t("field.choose")}</option><option value="true">{t("field.yes")}</option><option value="false">{t("field.no")}</option></select>
                    : <Input {...props} type={field.kind === "DATE" ? "date" : "text"} inputMode={field.kind === "DECIMAL" ? "decimal" : undefined} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} />}
        {descriptionText && <p id={`${id}.help`} className="text-sm text-muted-foreground">{descriptionText}</p>}
        {error && <p id={`${id}.error`} className="text-sm text-destructive">{error}</p>}
    </div>;
}
