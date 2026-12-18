import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, presentLocalizedFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { RequestDetail, RequestSummary } from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { ActionButton, actionStyles } from "~/components/actions/ActionButton";
import { trapDialogTab } from "~/components/collections/CollectionDialog";
import { Input } from "~/components/ui/input";
import { useSession } from "~/modules/auth/sessionContext";
import { readRequestState, WithdrawalAttempt } from "~/services/requestService";
import { requestStatusLabel } from "./requestPresentation";

interface IRequestOwnerActionsProps
{
    detail: RequestSummary & { availableActions?: RequestDetail["availableActions"] };
    onChanged?: (detail: RequestDetail) => void;
    onUnavailable?: () => void;
    onFocusFallback?: () => void;
}
export function RequestOwnerActions({ detail, onChanged, onUnavailable, onFocusFallback }: IRequestOwnerActionsProps)
{
    const { locale, t } = useI18n();
    const { user, generation } = useSession();
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [errorState, setError] = useState<IMessageFailure | { status: RequestDetail["status"] } | null>(null);
    const error = errorState && "status" in errorState
        ? t("requests.serverStatus", { status: requestStatusLabel(errorState.status, locale), message: errorState.status === "PENDING" ? t("requests.reviewWithdraw") : t("requests.cannotWithdraw") })
        : formatMessageFailure(errorState, locale);
    const [conflict, setConflict] = useState(false);
    const [latest, setLatest] = useState<RequestDetail | null>(null);
    const [baseVersion, setBaseVersion] = useState(detail.version);
    if (baseVersion !== detail.version)
    {
        setBaseVersion(detail.version);
        if (!open)
        {
            setLatest(null);
            setError(null);
            setConflict(false);
            setReason("");
        }
    }
    const trigger = useRef<HTMLButtonElement>(null);
    const fallbackRef = useRef(onFocusFallback);
    useLayoutEffect(() =>
    {
        fallbackRef.current = onFocusFallback;
    });
    const dialog = useRef<HTMLDialogElement>(null);
    const attempt = useRef(new WithdrawalAttempt());
    const current = latest ?? detail;
    const canEdit = ["DRAFT", "RETURNED"].includes(current.status) && (current.availableActions === undefined || current.availableActions.includes("EDIT_DRAFT"));
    const canWithdraw = current.status === "PENDING" && (current.availableActions === undefined || current.availableActions.includes("WITHDRAW"));
    useEffect(() =>
    {
        if (!open) return;
        const panel = dialog.current;
        const target = trigger.current ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && !panel?.contains(document.activeElement) ? document.activeElement : null);
        panel?.showModal();
        return () =>
        {
            panel?.close();
            if (target && target.isConnected && !target.hasAttribute("disabled"))
            {
                target.focus();
                if (document.activeElement === target) return;
            }
            fallbackRef.current?.();
        };
    }, [open]);
    if (detail.requester.id !== user?.id || !user.roles.includes("REQUESTER")) return null;
    function close()
    {
        if (busy) return;
        setOpen(false);
        if (latest) onChanged?.(latest);
    }
    async function withdraw()
    {
        if (busy || conflict || !canWithdraw) return;
        setBusy(true);
        setError(null);
        try
        {
            const result = await attempt.current.Submit(detail.id, { expectedVersion: current.version, ...(reason ? { reason } : {}) }, generation);
            setLatest(result);
            setOpen(false);
            onChanged?.(result);
        }
        catch (failure)
        {
            setError({ key: "requests.withdrawError", cause: failure });
            setConflict(isApiFailure(failure) && failure.status === 409);
            if (isApiFailure(failure) && [401, 403, 404].includes(failure.status ?? 0)) onUnavailable?.();
        }
        finally
        {
            setBusy(false);
        }
    }
    async function reload()
    {
        if (busy) return;
        setBusy(true);
        try
        {
            const result = await readRequestState(detail.id, generation);
            setLatest(result);
            setConflict(false);
            setError({ status: result.status });
        }
        catch (failure)
        {
            const view = presentLocalizedFailure(failure, t("requests.reloadRequestError"), locale);
            setError({ key: "requests.reloadRequestError", cause: failure });
            if (view.terminal) onUnavailable?.();
        }
        finally
        {
            setBusy(false);
        }
    }
    return <div className="flex flex-wrap items-center gap-2">
        {canEdit && <Link className={actionStyles({ size: "small" })} to={`/requests/${detail.id}/edit`}>{current.status === "RETURNED" ? t("requests.wEditReturned") : t("requests.resumeDraft")}</Link>}
        {canWithdraw && <ActionButton ref={trigger} type="button" size="small" variant="danger" onClick={() => setOpen(true)}>{t("requests.withdraw")}</ActionButton>}
        {open && <dialog ref={dialog} aria-labelledby={`withdraw-title-${detail.id}`} onKeyDown={trapDialogTab} onCancel={(event) =>
        {
            event.preventDefault();
            close();
        }} className="m-auto w-[calc(100%-2rem)] max-w-lg space-y-4 rounded-xl border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-foreground/40">
            <form className="space-y-4" aria-busy={busy} onSubmit={(event) =>
            {
                event.preventDefault();
                void withdraw();
            }}>
                <h2 id={`withdraw-title-${detail.id}`} className="text-xl font-semibold">{t("requests.withdrawConfirm")}</h2>
                <p className="wrap-anywhere">{detail.requestNumber} · {detail.title}. {t("requests.withdrawNotice")}</p>
                <label className="block space-y-2"><span>{t("requests.reasonOptional")}</span><Input autoFocus value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} /></label>
                {error && <p role="alert" className="select-text wrap-anywhere">{error}</p>}
                {conflict && <ActionButton type="button" disabled={busy} onClick={() => void reload()}>{t("requests.reloadRequest")}</ActionButton>}
                <div className="flex flex-wrap justify-end gap-3"><ActionButton type="button" disabled={busy} onClick={close}>{t("requests.cancel")}</ActionButton><ActionButton type="submit" variant="danger" disabled={busy || conflict || !canWithdraw}>{busy ? t("requests.withdrawing") : t("requests.confirmWithdrawal")}</ActionButton></div>
            </form>
        </dialog>}
    </div>;
}
