import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { registerRequestSchema, recoveryPasswordSchema, redeemAdminGrantSchema } from "@workflow/contracts";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { accountFailure, finishPasswordReset, recoverAccount, registerAccount } from "~/services/accountService";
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
    const [error, setError] = useState("");
    const [codes, setCodes] = useState<string[] | null>(null);
    const title = mode === "register" ? "Create account" : mode === "assisted" ? "Administrator-assisted reset" : "Recover your account";
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (pending) return;
        setError("");
        if (password !== confirm)
        {
            setError("Passwords must match.");
            return;
        }
        const input = mode === "register" ? { email, displayName: name, password } : mode === "assisted" ? { email, oneTimeCode: proof, newPassword: password } : { email, recoveryCode: proof, newPassword: password };
        const parsed = (mode === "register" ? registerRequestSchema : mode === "assisted" ? redeemAdminGrantSchema : recoveryPasswordSchema).safeParse(input);
        if (!parsed.success)
        {
            setError(parsed.error.issues[0]?.message ?? "Check the fields.");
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
            if (active.current && owner.current === generation) setError(accountFailure(failure));
        }
        finally
        {
            if (active.current && owner.current === generation) setPending(false);
        }
    }
    return <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center gap-5 px-5 py-10">
        {codes ? <OneTimeSecrets values={codes} title="Save your recovery codes" description="Your account has Requester access. An administrator must assign your department before departmental submission." onDone={() =>
        {
            setCodes(null); finishPasswordReset(); void navigate("/auth/login", { replace: true });
        }} /> : <><h1 className="text-2xl font-semibold">{title}</h1><p className="text-sm text-muted-foreground">{mode === "register" ? "Register as a Requester. An administrator assigns trusted department membership." : mode === "assisted" ? "Use a short-lived code delivered by an administrator after independent identity verification. The application does not verify real-world identity." : "Use an unused recovery code saved when your account was created or codes were regenerated."}</p>
            <form onSubmit={(event) => void submit(event)} className="space-y-4"><fieldset disabled={pending} className="space-y-4">
                {mode === "register" && <label className="grid gap-1 text-sm">Display name<Input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} /></label>}
                <label className="grid gap-1 text-sm">Email<Input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} /></label>
                {mode !== "register" && <label className="grid gap-1 text-sm">{mode === "assisted" ? "One-time administrator code" : "Recovery code"}<Input required autoComplete="off" value={proof} onChange={(event) => setProof(event.target.value)} maxLength={256} /></label>}
                <label className="grid gap-1 text-sm">{mode === "register" ? "Password" : "New password"}<Input required type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
                <label className="grid gap-1 text-sm">Confirm password<Input required type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
            </fieldset><p className="text-sm text-muted-foreground">Use 8-1024 characters.</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<ActionButton type="submit" variant="primary" disabled={pending}>{pending ? "Working…" : mode === "register" ? "Register" : "Reset password"}</ActionButton></form>
            <nav className="flex flex-wrap gap-4 text-sm underline"><Link to="/auth/login">Sign in</Link>{mode !== "register" && <Link to="/auth/register">Register</Link>}{mode !== "recover" && <Link to="/auth/recover">Use a recovery code</Link>}{mode !== "assisted" && <Link to="/auth/assisted-reset">Administrator-assisted reset</Link>}</nav></>}
    </main>;
}
