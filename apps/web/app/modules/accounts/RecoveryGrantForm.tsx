import { useEffect, useRef, useState } from "react";
import { issueAdminGrantSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { useI18n } from "~/lib/i18n";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { formatAccountProblem, type AccountProblem } from "./accountPresentation";
import { RecoveryGrantAttempt } from "~/services/adminAccountService";
import { OneTimeSecrets } from "./OneTimeSecrets";
interface IRecoveryGrantFormProps { id: string; version: number; onComplete(): void; }
export function RecoveryGrantForm({ id, version, onComplete }: IRecoveryGrantFormProps)
{
    const { generation } = useSession();
    const { t, locale } = useI18n();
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
    const [problem, setProblem] = useState<AccountProblem | null>(null);
    const [result, setResult] = useState<{ code: string | null; expiresAt: string } | null>(null);
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (pending || !verified) return;
        const input = issueAdminGrantSchema.safeParse({ verificationAttestation: attestation, reason, expectedVersion: version });
        if (!input.success)
        {
            setProblem({ failure: input.error });
            return;
        }
        setPending(true); setAttempted(true); setProblem(null);
        try
        {
            const response = await attempt.current.Issue(id, input.data, generation);
            if (active.current) setResult({ code: response.oneTimeCode, expiresAt: response.expiresAt });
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
    const error = formatAccountProblem(problem, locale);
    if (result?.code) return <OneTimeSecrets values={[result.code]} title={t("account.grant.codeTitle")} description={t("account.grant.codeDescription", { expiry: formatInstantBangkok(result.expiresAt, locale), timezone: t("timezone.bangkok") })} onDone={() =>
    {
        setResult(null); onComplete();
    }} />;
    if (result) return <section className="space-y-4 rounded-lg border p-4"><h2 className="font-semibold">{t("account.grant.alreadyIssued")}</h2><p>{t("account.grant.reissueDescription")}</p><ActionButton type="button" onClick={onComplete}>{t("account.grant.refreshForReissue")}</ActionButton></section>;
    return <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void submit(event)}><h2 className="text-lg font-semibold">{t("account.grant.title")}</h2><p className="text-sm text-muted-foreground">{t("account.grant.description")}</p>
        <fieldset disabled={pending || attempted} className="space-y-3"><label className="grid gap-1 text-sm">{t("account.grant.attestation")}<textarea required maxLength={2000} className="min-h-24 rounded-md border bg-background p-2" value={attestation} onChange={(event) => setAttestation(event.target.value)} /></label><label className="grid gap-1 text-sm">{t("account.grant.reason")}<textarea required maxLength={2000} className="min-h-24 rounded-md border bg-background p-2" value={reason} onChange={(event) => setReason(event.target.value)} /></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} className="mt-1 size-4" />{t("account.grant.confirm")}</label></fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error} {attempted && t("account.grant.retryHint")}</p>}<div className="flex flex-wrap gap-3"><ActionButton type="submit" disabled={pending || !verified || !attestation.trim() || !reason.trim()} variant="primary">{pending ? t("account.grant.issuing") : attempted ? t("account.grant.result") : t("account.grant.issue")}</ActionButton>{attempted && !pending && <ActionButton type="button" onClick={onComplete}>{t("account.grant.close")}</ActionButton>}</div>
    </form>;
}
