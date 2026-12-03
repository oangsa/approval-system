import { useState } from "react";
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
    const [saved, setSaved] = useState(false);
    const [copyStatus, setCopyStatus] = useState("");
    async function copy()
    {
        try
        {
            await navigator.clipboard.writeText(values.join("\n"));
            setCopyStatus("Copied. Store the codes privately and clear shared clipboards.");
        }
        catch
        {
            setCopyStatus("Copy is unavailable. Save the displayed codes privately.");
        }
    }
    return <section aria-label="One-time secrets" className="space-y-5 rounded-lg border bg-card p-5">
        <h1 className="text-2xl font-semibold">{title}</h1><p>{description}</p>
        <p className="text-sm font-medium">Shown once. Store privately offline. These secrets cannot be viewed again.</p>
        <ul className="grid gap-2">{values.map((value) => <li key={value} className="break-all rounded-md border p-2 font-mono text-sm">{value}</li>)}</ul>
        <div className="flex flex-wrap gap-3 print:hidden"><ActionButton type="button" onClick={() => void copy()}>Copy codes</ActionButton><ActionButton type="button" onClick={() => window.print()}>Print codes</ActionButton></div>
        {copyStatus && <p role="status" className="text-sm">{copyStatus}</p>}
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-4" checked={saved} onChange={(event) => setSaved(event.target.checked)} /><span>I saved the codes securely.</span></label>
        <ActionButton type="button" variant="primary" disabled={!saved} onClick={onDone}>Continue</ActionButton>
    </section>;
}
