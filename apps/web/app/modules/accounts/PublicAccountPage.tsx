import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useI18n } from "~/lib/i18n";
import { LanguageControl } from "~/components/preferences/LanguageControl";
import { ThemeControl } from "~/components/preferences/ThemeControl";
import { formatAccountProblem, useAccountDocumentTitle, type AccountProblem } from "./accountPresentation";
import { registerRequestSchema, recoveryPasswordSchema, redeemAdminGrantSchema } from "@workflow/contracts";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { finishPasswordReset, recoverAccount, registerAccount } from "~/services/accountService";
import { OneTimeSecrets } from "./OneTimeSecrets";
type Mode = "register" | "recover" | "assisted";
interface IPublicAccountPageProps { mode: Mode; }
export function PublicAccountPage({ mode }: IPublicAccountPageProps)
{
    const { generation } = useSession();
    return <PublicAccountForm key={`${mode}:${generation}`} mode={mode} />;
}
function PublicAccountForm({ mode }: IPublicAccountPageProps)
{
    const { generation } = useSession();
    const navigate = useNavigate();
    const { t, locale } = useI18n();
    useAccountDocumentTitle(`account.${mode}.title`);
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    const owner = useRef(generation);
    owner.current = generation;
    const [email, setEmail] = useState("");
    const [name, setName] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [proof, setProof] = useState("");
    const [pending, setPending] = useState(false);
    const [problem, setProblem] = useState<AccountProblem | null>(null);
    const [codes, setCodes] = useState<string[] | null>(null);
    const error = formatAccountProblem(problem, locale, { registration: mode === "register" });
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (pending) return;
        setProblem(null);
        if (password !== confirm)
        {
            setProblem({ key: "account.passwordMismatch" });
            return;
        }
        const input = mode === "register" ? { email, displayName: name, password } : mode === "assisted" ? { email, oneTimeCode: proof, newPassword: password } : { email, recoveryCode: proof, newPassword: password };
        const parsed = (mode === "register" ? registerRequestSchema : mode === "assisted" ? redeemAdminGrantSchema : recoveryPasswordSchema).safeParse(input);
        if (!parsed.success)
        {
            setProblem({ failure: parsed.error });
            return;
        }
        setPending(true);
        try
        {
            if (mode === "register")
            {
                const result = await registerAccount(registerRequestSchema.parse(input), generation);
                if (!active.current || owner.current !== generation) return;
                setCodes(result.recoveryCodes); setPassword(""); setConfirm("");
            }
            else
            {
                await recoverAccount(input, mode === "assisted", generation);
                if (!active.current || owner.current !== generation) return;
                setPassword(""); setConfirm(""); setProof("");
                finishPasswordReset(); void navigate("/auth/login", { replace: true });
            }
        }
        catch (failure)
        {
            if (active.current && owner.current === generation) setProblem({ failure });
        }
        finally
        {
            if (active.current && owner.current === generation) setPending(false);
        }
    }
    return <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center gap-5 px-5 py-10">
        <div className="flex flex-wrap justify-end gap-2 print:hidden"><LanguageControl variant="compact" /><ThemeControl variant="compact" /></div>
        {codes ? <OneTimeSecrets values={codes} title={t("account.register.codesTitle")} description={t("account.register.codesDescription")} onDone={() =>
        {
            setCodes(null); finishPasswordReset(); void navigate("/auth/login", { replace: true });
        }} /> : <><h1 className="text-2xl font-semibold">{t(`account.${mode}.title`)}</h1><p className="text-sm text-muted-foreground">{t(`account.${mode}.description`)}</p>
            <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4"><fieldset disabled={pending} className="space-y-4">
                {mode === "register" && <label className="grid gap-1 text-sm">{t("account.displayName")}<Input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} /></label>}
                <label className="grid gap-1 text-sm">{t("auth.login.emailLabel")}<Input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} /></label>
                {mode !== "register" && <label className="grid gap-1 text-sm">{mode === "assisted" ? t("account.assisted.code") : t("account.recover.code")}<Input required autoComplete="off" value={proof} onChange={(event) => setProof(event.target.value)} maxLength={256} /></label>}
                <label className="grid gap-1 text-sm">{mode === "register" ? t("auth.login.passwordLabel") : t("account.newPassword")}<Input required type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
                <label className="grid gap-1 text-sm">{t("account.confirmPassword")}<Input required type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
            </fieldset><p className="text-sm text-muted-foreground">{t("account.passwordLength")}</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<ActionButton type="submit" variant="primary" disabled={pending}>{pending ? t("account.working") : mode === "register" ? t("auth.login.register") : t("account.resetPassword")}</ActionButton></form>
            <nav className="flex flex-wrap gap-4 text-sm underline"><Link to="/auth/login">{t("auth.login.title")}</Link>{mode !== "register" && <Link to="/auth/register">{t("auth.login.register")}</Link>}{mode !== "recover" && <Link to="/auth/recover">{t("account.recover.link")}</Link>}{mode !== "assisted" && <Link to="/auth/assisted-reset">{t("account.assisted.title")}</Link>}</nav></>}
    </main>;
}
