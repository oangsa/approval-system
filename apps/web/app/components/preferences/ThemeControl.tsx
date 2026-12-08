import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useI18n, type TranslationKey } from "~/lib/i18n";
import { usePreferences } from "~/modules/preferences/preferencesContext";
import type { ThemePreference } from "~/modules/preferences/preferences";
import { cn } from "~/lib/utils";

export interface IThemeControlProps
{
    variant?: "compact" | "full";
    className?: string;
}

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; labelKey: TranslationKey; icon: LucideIcon }> = [
    { value: "system", labelKey: "preferences.theme.system", icon: Monitor },
    { value: "light", labelKey: "preferences.theme.light", icon: Sun },
    { value: "dark", labelKey: "preferences.theme.dark", icon: Moon },
];

export function ThemeControl({ variant = "full", className }: IThemeControlProps)
{
    const { theme, setTheme } = usePreferences();
    const { t } = useI18n();
    const compact = variant === "compact";

    return (
        <div
            role="group"
            aria-label={t("preferences.theme.label")}
            className={cn("inline-flex items-center gap-0.5 rounded-md border bg-background p-0.5", className)}
        >
            {THEME_OPTIONS.map(({ value, labelKey, icon: Icon }) =>
            {
                const label = t(labelKey);
                const selected = theme === value;
                return (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={selected}
                        aria-label={compact ? label : undefined}
                        title={label}
                        onClick={() => setTheme(value)}
                        className={cn(
                            "inline-flex items-center justify-center gap-1.5 rounded-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                            compact ? "min-h-9 px-2 text-xs" : "min-h-10 px-3 py-1.5 text-sm",
                            selected
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                        )}
                    >
                        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className={compact ? "sr-only xl:not-sr-only" : undefined}>{label}</span>
                    </button>
                );
            })}
        </div>
    );
}
