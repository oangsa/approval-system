import { useEffect, useRef, useState } from "react";
import type { UserRole, UserSummary } from "@workflow/contracts";
import { createUserSchema, userRoleSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { Input } from "~/components/ui/input";
import { useSession } from "~/modules/auth/sessionContext";
import { ConfigurationLookup } from "~/modules/admin/policies/ConfigurationLookup";
import { useI18n } from "~/lib/i18n";
import { formatAccountProblem, type AccountProblem } from "./accountPresentation";
import { createManagedUser, updateManagedMembership, updateManagedRoles, updateManagedUser } from "~/services/adminAccountService";
interface IRolesProps { values: UserRole[]; onChange(value: UserRole[]): void; ownRoles?: UserRole[]; }
export function RoleSelection({ values, onChange, ownRoles }: IRolesProps)
{
    const { t } = useI18n();
    return <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">{t("account.user.approvedRoles")}</legend>{userRoleSchema.options.map((role) => <label key={role} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={values.includes(role)} disabled={ownRoles !== undefined && !ownRoles.includes(role)} onChange={(event) => onChange(event.target.checked ? [...values, role] : values.filter((value) => value !== role))} />{t(`roles.${role}`)}</label>)}</fieldset>;
}
interface ICreateUserDialogProps { onClose(): void; onCreated(id: string): void; }
export function CreateUserDialog({ onClose, onCreated }: ICreateUserDialogProps)
{
    const { generation } = useSession();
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
    const [name, setName] = useState(""), [email, setEmail] = useState(""), [password, setPassword] = useState("");
    const [roles, setRoles] = useState<UserRole[]>(["REQUESTER"]);
    const [department, setDepartment] = useState<string | null>(null);
    const [pending, setPending] = useState(false), [problem, setProblem] = useState<AccountProblem | null>(null);
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending) return;
        const parsed = createUserSchema.safeParse({ displayName: name, email, initialPassword: password, roles, departmentId: department });
        if (!parsed.success)
        {
            setProblem({ failure: parsed.error }); return;
        }
        setPending(true); setProblem(null);
        try
        {
            const result = await createManagedUser(parsed.data, generation);
            if (active.current)
            {
                setPassword(""); onCreated(result.data.id);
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
    const error = formatAccountProblem(problem, locale);
    return <CollectionDialog title={t("account.user.create")} description={t("account.user.createDescription")} onClose={() =>
    {
        if (!pending) onClose();
    }}><form noValidate className="space-y-5 p-5" onSubmit={(event) => void submit(event)}><fieldset disabled={pending} className="space-y-4">
        <label className="grid gap-1 text-sm">{t("account.displayName")}<Input required value={name} onChange={(event) => setName(event.target.value)} maxLength={200} /></label>
        <label className="grid gap-1 text-sm">{t("auth.login.emailLabel")}<Input required type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} /></label>
        <label className="grid gap-1 text-sm">{t("account.user.initialPassword")}<Input required type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <RoleSelection values={roles} onChange={setRoles} />
        <ConfigurationLookup kind="departments" label={t("account.user.trustedDepartment")} optional emptyLabel={t("account.user.noDepartment")} values={department ? [department] : []} onChange={(ids) => setDepartment(ids[0] ?? null)} />
    </fieldset>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-3"><ActionButton type="button" disabled={pending} onClick={onClose}>{t("admin.cancel")}</ActionButton><ActionButton type="submit" variant="primary" disabled={pending || !roles.length}>{pending ? t("account.user.creating") : t("account.user.create")}</ActionButton></div></form></CollectionDialog>;
}
interface IUserEditorProps { user: UserSummary; version: number; onSaved(result: { data: UserSummary; version: number }, invalidatedSelf: boolean): void; }
export function ManagedUserEditor({ user, version, onSaved }: IUserEditorProps)
{
    const { generation, user: actor } = useSession();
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
    const [name, setName] = useState(user.displayName), [enabled, setEnabled] = useState(user.isActive);
    const [roles, setRoles] = useState(user.roles), [department, setDepartment] = useState<string | null>(user.department?.id ?? null);
    const [pending, setPending] = useState(false), [problem, setProblem] = useState<AccountProblem | null>(null);
    async function save(action: "profile" | "roles" | "department", event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending || !roles.length) return;
        setPending(true); setProblem(null);
        try
        {
            const result = action === "profile" ? await updateManagedUser(user.id, { displayName: name, isActive: enabled, expectedVersion: version }, generation)
                : action === "roles" ? await updateManagedRoles(user.id, { roles, expectedVersion: version }, generation)
                : await updateManagedMembership(user.id, { departmentId: department, expectedVersion: version }, generation);
            if (active.current) onSaved(result, user.id === actor?.id && (action !== "profile" || enabled !== user.isActive));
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
    return <section className="space-y-5"><p className="text-sm text-muted-foreground">{t("account.user.versionHint", { version })}</p><fieldset disabled={pending} className="space-y-5">
        <form noValidate className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void save("profile", event)}><h2 className="text-lg font-semibold">{t("account.user.profile")}</h2><label className="grid gap-1 text-sm">{t("account.displayName")}<Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />{t("account.user.active")}</label><ActionButton type="submit" variant="primary">{t("account.user.saveProfile")}</ActionButton></form>
        <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void save("roles", event)}><h2 className="text-lg font-semibold">{t("account.user.roleAssignments")}</h2><RoleSelection values={roles} onChange={setRoles} ownRoles={user.id === actor?.id ? user.roles : undefined} /><ActionButton type="submit" disabled={!roles.length} variant="primary">{t("account.user.saveRoles")}</ActionButton></form>
        <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void save("department", event)}><h2 className="text-lg font-semibold">{t("account.user.membership")}</h2><p className="text-sm text-muted-foreground">{t("account.user.membershipHint")}</p><ConfigurationLookup kind="departments" label={t("account.user.trustedDepartment")} optional emptyLabel={t("account.user.noDepartment")} values={department ? [department] : []} onChange={(ids) => setDepartment(ids[0] ?? null)} /><ActionButton type="submit" variant="primary">{t("account.department.save")}</ActionButton></form>
    </fieldset>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</section>;
}
