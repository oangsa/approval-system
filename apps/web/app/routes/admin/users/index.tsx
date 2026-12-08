import type { MetaArgs } from "react-router";
import { accountMeta } from "~/modules/accounts/accountPresentation";
export { AdminUsersPage as default } from "~/modules/accounts/AdminUsersPage";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return accountMeta(matches, "account.users.title");
}
