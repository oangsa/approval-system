import type { MetaArgs } from "react-router";
import { accountMeta } from "~/modules/accounts/accountPresentation";
import { PublicAccountPage } from "~/modules/accounts/PublicAccountPage";

export function meta({ matches }: Pick<MetaArgs, "matches"> = { matches: [] })
{
    return accountMeta(matches, "account.register.title");
}

export default function AccountRoute()
{
    return <PublicAccountPage mode="register" />;
}
