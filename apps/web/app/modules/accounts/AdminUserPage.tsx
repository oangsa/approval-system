import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { useI18n } from "~/lib/i18n";
import { formatAccountProblem, useAccountDocumentTitle, type AccountProblem } from "./accountPresentation";
import { finishPasswordReset } from "~/services/accountService";
import { readManagedUser } from "~/services/adminAccountService";
import { ManagedUserEditor } from "./AdminUserForms";
import { RecoveryGrantForm } from "./RecoveryGrantForm";
export function AdminUserPage()
{
    const { id = "" } = useParams(), { generation, user, reloadIdentity } = useSession();
    const { t, locale } = useI18n();
    useAccountDocumentTitle("account.user.title");
    const admin = !!user?.roles.includes("ADMINISTRATOR"), navigate = useNavigate();
    const [attempt, setAttempt] = useState(0);
    const key = `${id}:${generation}:${attempt}`;
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof readManagedUser>>; problem?: AccountProblem } | null>(null);
    useEffect(() =>
    {
        if (!admin) return;
        const controller = new AbortController();
        void readManagedUser(id, generation, controller.signal).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((failure) =>
        {
            if (!controller.signal.aborted) setState({ key, problem: { failure } });
        });
        return () => controller.abort();
    }, [admin, id, generation, key]);
    const current = state?.key === key ? state : null, record = current?.result;
    const error = formatAccountProblem(current?.problem, locale);
    return <div className="max-w-3xl space-y-6"><PageHeader title={record?.data.displayName ?? t("account.user.title")} /><Link className="text-sm underline" to="/admin/users">{t("account.user.back")}</Link>
        {!admin ? <p role="alert">{t("account.adminRequired")}</p> : !current ? <p role="status">{t("account.user.loading")}</p> : error ? <p role="alert">{error}</p> : record && <><p>{record.data.email}</p><ManagedUserEditor key={`${key}:${record.version}`} user={record.data} version={record.version} onSaved={(result, invalidatedSelf) =>
        {
            if (invalidatedSelf)
            {
                finishPasswordReset(); void navigate("/auth/login", { replace: true });
            }
            else
            {
                setState({ key, result });
                if (result.data.id === user?.id) void reloadIdentity();
            }
        }} /><RecoveryGrantForm key={`grant:${key}:${record.version}`} id={id} version={record.version} onComplete={() => setAttempt((value) => value + 1)} /></>}
        {admin && <ActionButton type="button" onClick={() => setAttempt((value) => value + 1)}>{t("account.user.refresh")}</ActionButton>}
    </div>;
}
