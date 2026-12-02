import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { accountFailure, changeAccountPassword, finishPasswordReset, regenerateRecoveryCodes } from "~/services/accountService";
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
    const [error, setError] = useState("");
    const [codes, setCodes] = useState<string[] | null>(null);
    async function perform(action: "password" | "codes", event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending) return;
        setError("");
        if (action === "password" && replacement !== confirm)
        {
            setError("Passwords must match."); return;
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
            if (active.current) setError(accountFailure(failure));
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    if (codes) return <OneTimeSecrets values={codes} title="Save your new recovery codes" description="All previous recovery codes are invalid. Keep this new set privately." onDone={() => setCodes(null)} />;
    return <section className="space-y-6"><h2 className="text-xl font-semibold">Password and recovery</h2>
        <label className="grid gap-1 text-sm">Current password<Input id="account-current-password" type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} disabled={pending} /></label>
        <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void perform("password", event)}><h3 className="font-semibold">Change password</h3><p className="text-sm text-muted-foreground">Password changes revoke all existing sessions.</p><label className="grid gap-1 text-sm">New password<Input required type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={replacement} onChange={(event) => setReplacement(event.target.value)} disabled={pending} /></label><label className="grid gap-1 text-sm">Confirm new password<Input required type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} disabled={pending} /></label><ActionButton type="submit" disabled={pending || !current} variant="primary">Change password</ActionButton></form>
        <form className="space-y-3 rounded-lg border p-4" onSubmit={(event) => void perform("codes", event)}><h3 className="font-semibold">Replace recovery codes</h3><p className="text-sm text-muted-foreground">Verify your current password above. The old code set becomes invalid immediately.</p><ActionButton type="submit" disabled={pending || !current}>Generate new recovery codes</ActionButton></form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>;
}
