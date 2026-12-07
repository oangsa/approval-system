import type { MetaArgs } from "react-router";
import { accountMeta } from "~/modules/accounts/accountPresentation";
export { AdminUserPage as default } from "~/modules/accounts/AdminUserPage";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return accountMeta(matches, "account.user.title");
}
