import { adminAccountApi } from "~/api/adminAccounts";
import type { IssueAdminGrant } from "@workflow/contracts";
export const searchManagedUsers = adminAccountApi.users;
export const readManagedUser = adminAccountApi.user;
export const createManagedUser = adminAccountApi.createUser;
export const updateManagedUser = adminAccountApi.patchUser;
export const updateManagedRoles = adminAccountApi.roles;
export const updateManagedMembership = adminAccountApi.membership;
export const readManagedDepartment = adminAccountApi.department;
export const createManagedDepartment = adminAccountApi.createDepartment;
export const updateManagedDepartment = adminAccountApi.patchDepartment;
export class RecoveryGrantAttempt
{
    private accepted: { input: IssueAdminGrant; key: string; id: string; generation: number } | null = null;
    public Issue(id: string, input: IssueAdminGrant, generation: number)
    {
        if (!this.accepted || this.accepted.id !== id || this.accepted.generation !== generation) this.accepted = { input, key: crypto.randomUUID(), id, generation };
        return adminAccountApi.grant(id, this.accepted.input, this.accepted.key, generation);
    }
}
