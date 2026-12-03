import { slaProcessRequestSchema } from "@workflow/contracts";
import { SlaService } from "../src/Applications/Sla/SlaService";
import { readDatabaseUrl } from "../src/Infrastructures/Configuration/environment";
import { Database } from "../src/Infrastructures/Database/Database";
import { SlaUnitOfWork } from "../src/Infrastructures/Database/Repositories/SlaRepository";

function readBatchSize(argv: string[], environment: Record<string, string | undefined>): number
{
    const flag = argv.find((arg) => arg.startsWith("--batch-size="));
    const raw = flag ? Number(flag.slice("--batch-size=".length)) : environment.SLA_BATCH_SIZE ? Number(environment.SLA_BATCH_SIZE) : undefined;
    return slaProcessRequestSchema.parse(raw === undefined ? {} : { batchSize: raw }).batchSize;
}

async function main(): Promise<void>
{
    const databaseUrl = readDatabaseUrl(process.env);
    const batchSize = readBatchSize(process.argv.slice(2), process.env);
    const database = new Database(databaseUrl);

    try
    {
        const service = new SlaService(new SlaUnitOfWork(database.connection));
        const summary = await service.ProcessDue(batchSize);
        console.info(JSON.stringify({ code: "SLA_PROCESS_COMPLETED", ...summary }));
    }
    finally
    {
        await database.Close();
    }
}

main().catch(() =>
{
    console.error(JSON.stringify({ code: "SLA_PROCESS_FAILED" }));
    process.exitCode = 1;
});
