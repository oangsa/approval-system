import { useEffect, useRef, useState } from "react";
import { issueAdminGrantSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { accountFailure } from "~/services/accountService";
import { RecoveryGrantAttempt } from "~/services/adminAccountService";
import { OneTimeSecrets } from "./OneTimeSecrets";
interface IRecoveryGrantFormProps { id: string; version: number; onComplete(): void; }
export function RecoveryGrantForm({ id, version, onComplete }: IRecoveryGrantFormProps)
{
    const { generation } = useSession();
    const attempt = useRef(new RecoveryGrantAttempt());
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    const [attestation, setAttestation] = useState("");
    const [reason, setReason] = useState("");
    const [verified, setVerified] = useState(false);
    const [pending, setPending] = useState(false);
    const [attempted, setAttempted] = useState(false);
    const [error, setError] = useState("");
    const [result, setResult] = useState<{ code: string | null; expiresAt: string } | null>(null);
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (pending || !verified) return;
        const input = issueAdminGrantSchema.safeParse({ verificationAttestation: attestation, reason, expectedVersion: version });
        if (!input.success) return;
        setPending(true); setAttempted(true); setError("");
        try
        {
            const response = await attempt.current.Issue(id, input.data, generation);
            if (active.current) setResult({ code: response.oneTimeCode, expiresAt: response.expiresAt });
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
    if (result?.code) return <OneTimeSecrets values={[result.code]} title="Deliver this one-time reset code" description={`Expires ${new Date(result.expiresAt).toLocaleString("en-GB", { timeZone: "Asia/Bangkok" })} (Bangkok). Deliver only to the independently verified claimant through a secure out-of-band channel. The code is not proof of real-world identity.`} onDone={() =>
    {
        setResult(null); onComplete();
    }} />;
    if (result) return <section className="space-y-4 rounded-lg border p-4"><h2 className="font-semibold">Grant already issued</h2><p>The accepted code cannot be displayed again. Independently verify the claimant again, then issue a replacement with the refreshed account version. A replacement invalidates outstanding grants.</p><ActionButton type="button" onClick={onComplete}>Refresh for verified reissue</ActionButton></section>;
    return <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void submit(event)}><h2 className="text-lg font-semibold">Administrator-assisted recovery</h2><p className="text-sm text-muted-foreground">Verify the claimant independently outside the application. Email alone does not establish identity. Verification notes are retained for audit; never include passwords or recovery codes. New verified issuance replaces outstanding grants and expires after 15 minutes.</p>
        <fieldset disabled={pending || attempted} className="space-y-3"><label className="grid gap-1 text-sm">Verification attestation<textarea required maxLength={2000} className="min-h-24 rounded-md border bg-background p-2" value={attestation} onChange={(event) => setAttestation(event.target.value)} /></label><label className="grid gap-1 text-sm">Recovery reason<textarea required maxLength={2000} className="min-h-24 rounded-md border bg-background p-2" value={reason} onChange={(event) => setReason(event.target.value)} /></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} className="mt-1 size-4" />I independently verified this claimant and will deliver the code securely.</label></fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error} Retry uses the original issuance request. A stale request requires refresh.</p>}<div className="flex flex-wrap gap-3"><ActionButton type="submit" disabled={pending || !verified || !attestation.trim() || !reason.trim()} variant="primary">{pending ? "Issuing…" : attempted ? "Recover issuance result" : "Issue reset grant"}</ActionButton>{attempted && !pending && <ActionButton type="button" onClick={onComplete}>Close and refresh</ActionButton>}</div>
    </form>;
}
