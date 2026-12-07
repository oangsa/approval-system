import { createHash, randomBytes } from "node:crypto";
import type { IRecoverySecrets } from "../../Domains/Accounts/Ports";
export class RecoverySecrets implements IRecoverySecrets
{
    public Generate(bytes: number)
    {
        return randomBytes(bytes).toString("base64url");
    }
    public Hash(value: string)
    {
        return createHash("sha256").update("account-recovery:" + value).digest("hex");
    }
}
