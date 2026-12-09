import { Languages, Moon, Sun } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { useI18n } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { usePreferences } from "~/modules/preferences/preferencesContext";
import { ThemeControl } from "./ThemeControl";

interface IHeaderPreferencesProps
{
    variant?: "authenticated" | "public";
}

export function HeaderPreferences({ variant = "authenticated" }: IHeaderPreferencesProps)
{
    const { t } = useI18n();
    const { language, setLanguage, resolvedTheme, setTheme } = usePreferences();
    const nextLanguage = language === "en" ? "th" : "en";
    const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
    const languageLabel = t(`preferences.language.${nextLanguage}`);
    const themeLabel = t(`preferences.theme.${nextTheme}`);
    const ThemeIcon = nextTheme === "light" ? Sun : Moon;
    const isPublic = variant === "public";

    return <div className={cn("items-center gap-2", isPublic ? "flex print:hidden" : "hidden sm:flex")}>
        <ActionButton type="button" size="small" aria-label={languageLabel} title={languageLabel}
            className={cn("gap-1.5 bg-card/70 px-2.5 text-muted-foreground hover:text-foreground", isPublic && "min-h-11 md:min-h-9")}
            onClick={() => setLanguage(nextLanguage)}>
            <Languages aria-hidden="true" className="size-3.5" />
            <span>{language === "en" ? "EN / ไทย" : "ไทย / EN"}</span>
        </ActionButton>
        {isPublic ? <ThemeControl variant="select" /> : <ActionButton type="button" size="icon" aria-label={themeLabel} title={themeLabel}
            className="size-9 bg-card/70 text-muted-foreground hover:text-foreground"
            onClick={() => setTheme(nextTheme)}>
            <ThemeIcon aria-hidden="true" className="size-4" />
        </ActionButton>}
    </div>;
}
