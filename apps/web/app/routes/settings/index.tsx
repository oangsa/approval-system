import type { MetaArgs } from "react-router";
import { accountMeta, useAccountDocumentTitle } from "~/modules/accounts/accountPresentation";
import { AccountSecurity } from "~/modules/accounts/AccountSecurity";
import { LogOut } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { LanguageControl } from "~/components/preferences/LanguageControl";
import { ThemeControl } from "~/components/preferences/ThemeControl";
import { useI18n } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return accountMeta(matches, "settings.title");
}

export default function SettingsRoute()
{
    const { user, signOut } = useSession();
    const { t } = useI18n();
    useAccountDocumentTitle("settings.title");
    if (!user) return null;
    return (
        <div className="max-w-lg space-y-8">
            <section className="space-y-4">
                <div className="space-y-1">
                    <h1 className="text-2xl font-semibold">{t("settings.accountHeading")}</h1>
                    <p className="text-sm text-muted-foreground">{t("settings.accountDescription")}</p>
                </div>
                <dl className="divide-y rounded-md border">
                    <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">{t("settings.name")}</dt>
                        <dd className="font-medium">{user.displayName}</dd>
                    </div>
                    <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">{t("settings.email")}</dt>
                        <dd className="font-medium">{user.email}</dd>
                    </div>
                    <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">{t("settings.roles")}</dt>
                        <dd className="font-medium">{user.roles.map((role) => t(`roles.${role}`)).join(", ")}</dd>
                    </div>
                    <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">{t("settings.department")}</dt>
                        <dd className="font-medium">{user.department ? user.department.name : t("settings.departmentNone")}</dd>
                    </div>
                    <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">{t("settings.status")}</dt>
                        <dd className="font-medium">{user.isActive ? t("settings.statusActive") : t("settings.statusDisabled")}</dd>
                    </div>
                </dl>
            </section>

            <section className="space-y-4" aria-labelledby="preferences-heading">
                <div className="space-y-1">
                    <h2 id="preferences-heading" className="text-lg font-semibold">{t("settings.preferencesHeading")}</h2>
                    <p className="text-sm text-muted-foreground">{t("settings.preferencesDescription")}</p>
                </div>
                <div className="space-y-4 rounded-md border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm font-medium">{t("preferences.theme.label")}</span>
                        <ThemeControl variant="full" />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                        <span className="text-sm font-medium">{t("preferences.language.label")}</span>
                        <LanguageControl variant="full" />
                    </div>
                </div>
            </section>

            <AccountSecurity />
            <ActionButton variant="danger"
                type="button"
                onClick={() => void signOut()}
                className="border border-destructive/30"
            >
                <LogOut aria-hidden="true" className="size-4" />{t("settings.signOut")}
            </ActionButton>
        </div>
    );
}