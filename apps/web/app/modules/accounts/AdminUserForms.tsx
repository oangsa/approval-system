import { useEffect, useRef, useState } from "react";
import type { UserRole, UserSummary } from "@workflow/contracts";
import { createUserSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { Input } from "~/components/ui/input";
import { useSession } from "~/modules/auth/sessionContext";
import { ConfigurationLookup } from "~/modules/admin/policies/ConfigurationLookup";
import { accountFailure } from "~/services/accountService";
import { createManagedUser, updateManagedMembership, updateManagedRoles, updateManagedUser } from "~/services/adminAccountService";
const approvedRoles: UserRole[] = ["REQUESTER", "REVIEWER", "ADMINISTRATOR"];
interface IRolesProps { values: UserRole[]; onChange(value: UserRole[]): void; ownRoles?: UserRole[]; }
export function RoleSelection({ values, onChange, ownRoles }: IRolesProps)
{
    return <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">Approved roles</legend>{approvedRoles.map((role) => <label key={role} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={values.includes(role)} disabled={ownRoles !== undefined && !ownRoles.includes(role)} onChange={(event) => onChange(event.target.checked ? [...values, role] : values.filter((value) => value !== role))} />{role}</label>)}</fieldset>;
}
interface ICreateUserDialogProps { onClose(): void; onCreated(id: string): void; }
export function CreateUserDialog({ onClose, onCreated }: ICreateUserDialogProps)
{
    const { generation } = useSession();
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
    const [pending, setPending] = useState(false), [error, setError] = useState("");
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending) return;
        const parsed = createUserSchema.safeParse({ displayName: name, email, initialPassword: password, roles, departmentId: department });
        if (!parsed.success)
        {
            setError(parsed.error.issues[0]?.message ?? "Check the fields."); return;
        }
        setPending(true); setError("");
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
            if (active.current) setError(accountFailure(failure));
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    return <CollectionDialog title="Create user" description="Deliver the initial password securely outside the application. Ask the user to change it after signing in and save their recovery codes from Account settings." onClose={() =>
    {
        if (!pending) onClose();
    }}><form className="space-y-5 p-5" onSubmit={(event) => void submit(event)}><fieldset disabled={pending} className="space-y-4">
        <label className="grid gap-1 text-sm">Display name<Input required value={name} onChange={(event) => setName(event.target.value)} maxLength={200} /></label>
        <label className="grid gap-1 text-sm">Email<Input required type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} /></label>
        <label className="grid gap-1 text-sm">Initial password<Input required type="password" autoComplete="new-password" minLength={8} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <RoleSelection values={roles} onChange={setRoles} />
        <ConfigurationLookup kind="departments" label="Trusted department" optional emptyLabel="No trusted department" values={department ? [department] : []} onChange={(ids) => setDepartment(ids[0] ?? null)} />
    </fieldset>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-3"><ActionButton type="button" disabled={pending} onClick={onClose}>Cancel</ActionButton><ActionButton type="submit" variant="primary" disabled={pending || !roles.length}>{pending ? "Creating…" : "Create user"}</ActionButton></div></form></CollectionDialog>;
}
interface IUserEditorProps { user: UserSummary; version: number; onSaved(result: { data: UserSummary; version: number }, invalidatedSelf: boolean): void; }
export function ManagedUserEditor({ user, version, onSaved }: IUserEditorProps)
{
    const { generation, user: actor } = useSession();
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
    const [pending, setPending] = useState(false), [error, setError] = useState("");
    async function save(action: "profile" | "roles" | "department", event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending || !roles.length) return;
        setPending(true); setError("");
        try
        {
            const result = action === "profile" ? await updateManagedUser(user.id, { displayName: name, isActive: enabled, expectedVersion: version }, generation)
                : action === "roles" ? await updateManagedRoles(user.id, { roles, expectedVersion: version }, generation)
                : await updateManagedMembership(user.id, { departmentId: department, expectedVersion: version }, generation);
            if (active.current) onSaved(result, user.id === actor?.id && (action !== "profile" || enabled !== user.isActive));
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
    return <section className="space-y-5"><p className="text-sm text-muted-foreground">Version {version}. Role, activation and department updates revoke the account's current sessions. The last active Administrator is protected by the server.</p><fieldset disabled={pending} className="space-y-5">
        <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void save("profile", event)}><h2 className="text-lg font-semibold">Profile and activation</h2><label className="grid gap-1 text-sm">Display name<Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />Active account</label><ActionButton type="submit" variant="primary">Save profile</ActionButton></form>
        <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void save("roles", event)}><h2 className="text-lg font-semibold">Role assignments</h2><RoleSelection values={roles} onChange={setRoles} ownRoles={user.id === actor?.id ? user.roles : undefined} /><ActionButton type="submit" disabled={!roles.length} variant="primary">Save roles</ActionButton></form>
        <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => void save("department", event)}><h2 className="text-lg font-semibold">Trusted department membership</h2><p className="text-sm text-muted-foreground">Changes affect future submissions. Submitted department and reviewer snapshots remain historical.</p><ConfigurationLookup kind="departments" label="Trusted department" optional emptyLabel="No trusted department" values={department ? [department] : []} onChange={(ids) => setDepartment(ids[0] ?? null)} /><ActionButton type="submit" variant="primary">Save department</ActionButton></form>
    </fieldset>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</section>;
}
