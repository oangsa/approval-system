import { useState } from "react";
import { useI18n, type TranslationKey } from "~/lib/i18n";
import { ActionButton } from "~/components/actions/ActionButton";
interface IOneTimeSecretsProps
{
    values: string[];
    title: string;
    description: string;
    onDone(): void;
}
export function OneTimeSecrets({ values, title, description, onDone }: IOneTimeSecretsProps)
{
    const { t } = useI18n();
    const [saved, setSaved] = useState(false);
    const [copyStatus, setCopyStatus] = useState<TranslationKey | null>(null);
    async function copy()
    {
        try
        {
            await navigator.clipboard.writeText(values.join("\n"));
            setCopyStatus("account.secrets.copied");
        }
        catch
        {
            setCopyStatus("account.secrets.copyUnavailable");
        }
    }
    return <section aria-label={t("account.secrets.label")} className="space-y-5 rounded-lg border bg-card p-5">
        <h1 className="text-2xl font-semibold">{title}</h1><p>{description}</p>
        <p className="text-sm font-medium">{t("account.secrets.warning")}</p>
        <ul className="grid gap-2">{values.map((value) => <li key={value} className="break-all rounded-md border p-2 font-mono text-sm">{value}</li>)}</ul>
        <div className="flex flex-wrap gap-3 print:hidden"><ActionButton type="button" onClick={() => void copy()}>{t("account.secrets.copy")}</ActionButton><ActionButton type="button" onClick={() => window.print()}>{t("account.secrets.print")}</ActionButton></div>
        {copyStatus && <p role="status" className="text-sm">{t(copyStatus)}</p>}
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-4" checked={saved} onChange={(event) => setSaved(event.target.checked)} /><span>{t("account.secrets.acknowledge")}</span></label>
        <ActionButton type="button" variant="primary" disabled={!saved} onClick={onDone}>{t("account.secrets.continue")}</ActionButton>
    </section>;
}
