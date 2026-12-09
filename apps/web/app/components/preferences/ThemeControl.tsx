import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { actionStyles } from "~/components/actions/ActionButton";
import { useI18n, type TranslationKey } from "~/lib/i18n";
import { usePreferences } from "~/modules/preferences/preferencesContext";
import type { ThemePreference } from "~/modules/preferences/preferences";
import { cn } from "~/lib/utils";

export interface IThemeControlProps
{
    variant?: "compact" | "full" | "select";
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

    if (variant === "select")
    {
        const Icon = THEME_OPTIONS.find((option) => option.value === theme)?.icon ?? Monitor;
        const label = t("preferences.theme.label");

        return (
            <span className={cn(actionStyles({ size: "icon" }), "relative bg-card/70 text-muted-foreground hover:text-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background", className)}>
                <Icon aria-hidden="true" className="size-4" />
                <select
                    aria-label={label}
                    title={label}
                    value={theme}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    onChange={(event) =>
                    {
                        const option = THEME_OPTIONS.find(({ value }) => value === event.currentTarget.value);
                        if (option) setTheme(option.value);
                    }}
                >
                    {THEME_OPTIONS.map(({ value, labelKey }) => <option key={value} value={value}>{t(labelKey)}</option>)}
                </select>
            </span>
        );
    }

    return (
        <div
            role="group"
            aria-label={t("preferences.theme.label")}
            className={cn("inline-flex items-center gap-0.5 rounded-lg border bg-card/70 p-0.5", className)}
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
                            "inline-flex items-center justify-center gap-1.5 rounded-sm font-medium motion-safe:transition-[color,background-color,scale] motion-safe:duration-150 motion-safe:active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                            compact ? "h-8 min-w-8 px-1.5 text-xs" : "min-h-10 px-3 py-1.5 text-sm",
                            selected
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                        )}
                    >
                        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className={compact ? "sr-only" : undefined}>{label}</span>
                    </button>
                );
            })}
        </div>
    );
}
