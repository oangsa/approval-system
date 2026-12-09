import { Languages } from "lucide-react";
import { useI18n, type TranslationKey } from "~/lib/i18n";
import { usePreferences } from "~/modules/preferences/preferencesContext";
import type { LanguagePreference } from "~/modules/preferences/preferences";
import { cn } from "~/lib/utils";

export interface ILanguageControlProps
{
    variant?: "compact" | "full";
    className?: string;
}

const LANGUAGE_OPTIONS: ReadonlyArray<{ value: LanguagePreference; shortLabel: string; labelKey: TranslationKey }> = [
    { value: "en", shortLabel: "EN", labelKey: "preferences.language.en" },
    { value: "th", shortLabel: "ไทย", labelKey: "preferences.language.th" },
];

export function LanguageControl({ variant = "full", className }: ILanguageControlProps)
{
    const { language, setLanguage } = usePreferences();
    const { t } = useI18n();
    const compact = variant === "compact";

    return (
        <div
            role="group"
            aria-label={t("preferences.language.label")}
            className={cn("inline-flex items-center gap-0.5 rounded-lg border bg-card/70 p-0.5", className)}
        >
            <span className="inline-flex items-center px-1.5 text-muted-foreground" aria-hidden="true">
                <Languages className="size-3.5" />
            </span>
            {LANGUAGE_OPTIONS.map(({ value, shortLabel, labelKey }) =>
            {
                const label = t(labelKey);
                const selected = language === value;
                return (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={selected}
                        aria-label={compact ? label : undefined}
                        title={label}
                        onClick={() => setLanguage(value)}
                        className={cn(
                            "inline-flex items-center justify-center rounded-sm font-medium motion-safe:transition-[color,background-color,scale] motion-safe:duration-150 motion-safe:active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                            compact ? "h-8 min-w-8 px-1.5 text-xs" : "min-h-10 px-3 py-1.5 text-sm",
                            selected
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                        )}
                    >
                        {compact ? shortLabel : label}
                    </button>
                );
            })}
        </div>
    );
}
