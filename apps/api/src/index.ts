import { AssignmentService } from "./Applications/Assignments/AssignmentService";
import { AssignmentUnitOfWork } from "./Infrastructures/Database/Repositories/AssignmentRepository";
import { ConfigurationService } from "./Applications/Policies/ConfigurationService";
import { ConfigurationUnitOfWork } from "./Infrastructures/Database/Repositories/ConfigurationRepository";
import { ReportingService } from "./Applications/Reporting/ReportingService";
import { ReportingUnitOfWork } from "./Infrastructures/Database/Repositories/ReportingRepository";
import { ReportPdfRenderer } from "./Infrastructures/Reporting/ReportPdfRenderer";
import { DecisionService } from "./Applications/Approvals/DecisionService";
import { DecisionUnitOfWork } from "./Infrastructures/Database/Repositories/DecisionRepository";
import { AttachmentService } from "./Applications/Requests/AttachmentService";
import { CommentService } from "./Applications/Requests/CommentService";
import { RequestService } from "./Applications/Requests/RequestService";
import { NotificationService } from "./Applications/Notifications/NotificationService";
import { NotificationUnitOfWork } from "./Infrastructures/Database/Repositories/NotificationRepository";
import { SlaService } from "./Applications/Sla/SlaService";
import { SlaUnitOfWork } from "./Infrastructures/Database/Repositories/SlaRepository";
import { SchedulerIdentityVerifier } from "./Infrastructures/Security/SchedulerIdentityVerifier";
import { RequestTypeService } from "./Applications/RequestTypes/RequestTypeService";
import { ApprovalTaskService } from "./Applications/Approvals/ApprovalTaskService";
import { ApprovalTaskUnitOfWork } from "./Infrastructures/Database/Repositories/ApprovalTaskRepository";
import { AttachmentUnitOfWork } from "./Infrastructures/Database/Repositories/AttachmentRepository";
import { CommentUnitOfWork } from "./Infrastructures/Database/Repositories/CommentRepository";
import { RequestUnitOfWork } from "./Infrastructures/Database/Repositories/RequestRepository";
import { RequestTypeUnitOfWork } from "./Infrastructures/Database/Repositories/RequestTypeRepository";
import { node } from "@elysia/node";
import { readEnvironment } from "./Infrastructures/Configuration/environment";
import { Database } from "./Infrastructures/Database/Database";
import { CreatePrivateObjectStorage } from "./Infrastructures/Storage";
import { Application } from "./Presentations/Application";
import { createIdentityComposition } from "./Presentations/composition";

async function main(): Promise<void>
{
    const environment = readEnvironment();
    const database = new Database(environment.DATABASE_URL);
    try
    {
        const identity = await createIdentityComposition(environment, database);
        const now = () => identity.clock.Now();
        const attachmentStorage = CreatePrivateObjectStorage(environment);
        const comments = new CommentService(new CommentUnitOfWork(database.connection));
        const attachments = new AttachmentService(new AttachmentUnitOfWork(database.connection), attachmentStorage);
        const application = new Application(
            node(),
            identity,
            () => database.Close(),
            new RequestService(new RequestUnitOfWork(database.connection, now)),
            new ApprovalTaskService(new ApprovalTaskUnitOfWork(database.connection, now)),
            new DecisionService(new DecisionUnitOfWork(database.connection, now)),
            () => database.Check(),
            new RequestTypeService(new RequestTypeUnitOfWork(database.connection)),
            new ReportingService(new ReportingUnitOfWork(database.connection), () => new Date(), new ReportPdfRenderer()),
            new ConfigurationService(new ConfigurationUnitOfWork(database.connection)),
            {
                assignments: new AssignmentService(new AssignmentUnitOfWork(database.connection, now)),
                comments,
                attachments,
                attachmentStorage,
                notifications: new NotificationService(new NotificationUnitOfWork(database.connection), now),
                slaService: new SlaService(new SlaUnitOfWork(database.connection), now),
                schedulerVerifier: new SchedulerIdentityVerifier({
                    audience: environment.SLA_JOB_OIDC_AUDIENCE,
                    serviceAccountEmail: environment.SLA_JOB_SERVICE_ACCOUNT_EMAIL,
                    now,
                }),
            },
        );
        application.Start(environment.PORT, environment.HOST);
        let shuttingDown = false;
        const shutdown = async () =>
        {
            if (shuttingDown) return;
            shuttingDown = true;
            try
            {
                await application.Stop();
            }
            catch
            {
                console.error({ code: "SHUTDOWN_FAILED" });
                process.exitCode = 1;
            }
        };
        process.once("SIGINT", shutdown);
        process.once("SIGTERM", shutdown);
    }
    catch (error)
    {
        await database.Close();
        throw error;
    }
}
main().catch(() =>
{
    console.error({ code: "STARTUP_FAILED" });
    process.exitCode = 1;
});
