import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Input } from "~/components/ui/input";
import { useI18n } from "~/lib/i18n";
import { formatAccountProblem, type AccountProblem } from "./accountPresentation";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { changeAccountPassword, finishPasswordReset, regenerateRecoveryCodes } from "~/services/accountService";
import { OneTimeSecrets } from "./OneTimeSecrets";
export function AccountSecurity()
{
    const { generation } = useSession();
    return <SecurityForms key={generation} />;
}
function SecurityForms()
{
    const { generation } = useSession();
    const navigate = useNavigate();
    const { t, locale } = useI18n();
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    const [current, setCurrent] = useState("");
    const [replacement, setReplacement] = useState("");
    const [confirm, setConfirm] = useState("");
    const [pending, setPending] = useState(false);
    const [problem, setProblem] = useState<AccountProblem | null>(null);
    const [codes, setCodes] = useState<string[] | null>(null);
    async function perform(action: "password" | "codes", event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending) return;
        setProblem(null);
        if (action === "password" && replacement !== confirm)
        {
            setProblem({ key: "account.passwordMismatch" }); return;
        }
        setPending(true);
        try
        {
            if (action === "codes")
            {
                const result = await regenerateRecoveryCodes({ currentPassword: current }, generation);
                if (!active.current) return;
                setCurrent(""); setCodes(result.recoveryCodes);
            }
            else
            {
                await changeAccountPassword({ currentPassword: current, newPassword: replacement }, generation);
                if (!active.current) return;
                setCurrent(""); setReplacement(""); setConfirm("");
                finishPasswordReset(); void navigate("/auth/login", { replace: true });
            }
        }
        catch (failure)
        {
            if (active.current) setProblem({ failure });
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    const error = formatAccountProblem(problem, locale, { currentPassword: true });
    if (codes) return <OneTimeSecrets values={codes} title={t("account.security.codesTitle")} description={t("account.security.codesDescription")} onDone={() => setCodes(null)} />;
    return <section className="space-y-6"><h2 className="text-xl font-semibold">{t("account.security.title")}</h2>
        <label className="grid gap-1 text-sm">{t("account.security.currentPassword")}<Input id="account-current-password" type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} disabled={pending} /></label>
        <form noValidate className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void perform("password", event)}><h3 className="font-semibold">{t("account.security.changePassword")}</h3><p className="text-sm text-muted-foreground">{t("account.security.changeDescription")}</p><label className="grid gap-1 text-sm">{t("account.newPassword")}<Input required type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={replacement} onChange={(event) => setReplacement(event.target.value)} disabled={pending} /></label><label className="grid gap-1 text-sm">{t("account.confirmNewPassword")}<Input required type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} disabled={pending} /></label><ActionButton type="submit" disabled={pending || !current} variant="primary">{t("account.security.changePassword")}</ActionButton></form>
        <form className="space-y-3 rounded-lg border p-4" onSubmit={(event) => void perform("codes", event)}><h3 className="font-semibold">{t("account.security.replaceCodes")}</h3><p className="text-sm text-muted-foreground">{t("account.security.replaceDescription")}</p><ActionButton type="submit" disabled={pending || !current}>{t("account.security.generateCodes")}</ActionButton></form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>;
}
