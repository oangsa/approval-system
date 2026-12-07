import type { MetaArgs } from "react-router";
import { accountMeta } from "~/modules/accounts/accountPresentation";
export { AdminDepartmentsPage as default } from "~/modules/accounts/AdminDepartmentsPage";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return accountMeta(matches, "account.departments.title");
}
