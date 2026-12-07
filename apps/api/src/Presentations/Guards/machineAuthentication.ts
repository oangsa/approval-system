import type { ISchedulerIdentity, ISchedulerIdentityVerifier } from "../../Domains/Sla/Ports";

export function requireMachineAuthentication(
    request: Request,
    verifier: ISchedulerIdentityVerifier,
): Promise<ISchedulerIdentity>
{
    return verifier.Verify(request.headers.get("authorization"));
}
