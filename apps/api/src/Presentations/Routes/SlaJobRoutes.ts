import { slaProcessRequestSchema, slaProcessResultSchema } from "@workflow/contracts";
import type { SlaService } from "../../Applications/Sla/SlaService";
import type { ISchedulerIdentityVerifier } from "../../Domains/Sla/Ports";
import { HttpError } from "../errors";
import { requireMachineAuthentication } from "../Guards/machineAuthentication";

export function registerSlaJobRoutes(
    app: {
        route(
            method: "POST",
            path: string,
            handler: (context: { request: Request }) => Promise<Response>,
            hook: { parse: "none" },
        ): unknown;
    },
    verifier: ISchedulerIdentityVerifier,
    service: SlaService,
): void
{
    app.route("POST", "/internal/jobs/sla-process", async ({ request }) =>
    {
        await requireMachineAuthentication(request, verifier);

        const rawBody = await request.text();
        let body: unknown = {};
        if (rawBody.trim().length > 0)
        {
            try
            {
                body = JSON.parse(rawBody);
            }
            catch
            {
                throw new HttpError("BAD_REQUEST");
            }
        }

        const parsed = slaProcessRequestSchema.safeParse(body);
        if (!parsed.success)
        {
            throw new HttpError("VALIDATION_ERROR");
        }

        const result = await service.ProcessDue(parsed.data.batchSize);
        return Response.json(slaProcessResultSchema.parse(result), {
            headers: { "Cache-Control": "no-store" },
        });
    }, { parse: "none" });
}
