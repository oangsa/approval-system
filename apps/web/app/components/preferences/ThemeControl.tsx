import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { useI18n, type TranslationKey } from "~/lib/i18n";
import { usePreferences } from "~/modules/preferences/preferencesContext";
import type { ThemePreference } from "~/modules/preferences/preferences";
import { cn } from "~/lib/utils";

export interface IThemeControlProps
{
    variant?: "full" | "toggle";
    className?: string;
}

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; labelKey: TranslationKey; icon: LucideIcon }> = [
    { value: "system", labelKey: "preferences.theme.system", icon: Monitor },
    { value: "light", labelKey: "preferences.theme.light", icon: Sun },
    { value: "dark", labelKey: "preferences.theme.dark", icon: Moon },
];

export function ThemeControl({ variant = "full", className }: IThemeControlProps)
{
    const { theme, resolvedTheme, setTheme } = usePreferences();
    const { t } = useI18n();

    if (variant === "toggle")
    {
        const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
        const Icon = nextTheme === "light" ? Sun : Moon;
        const label = t(nextTheme === "light" ? "preferences.theme.switchToLight" : "preferences.theme.switchToDark");

        return (
            <ActionButton
                type="button"
                size="icon"
                aria-label={label}
                title={label}
                className={cn("bg-card/70 text-muted-foreground hover:text-foreground", className)}
                onClick={() => setTheme(nextTheme)}
            >
                <Icon aria-hidden="true" className="size-4" />
            </ActionButton>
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
                        title={label}
                        onClick={() => setTheme(value)}
                        className={cn(
                            "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-sm px-3 py-1.5 text-sm font-medium motion-safe:transition-[color,background-color,scale] motion-safe:duration-150 motion-safe:active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                            selected
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                        )}
                    >
                        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                        <span>{label}</span>
                    </button>
                );
            })}
        </div>
    );
}
