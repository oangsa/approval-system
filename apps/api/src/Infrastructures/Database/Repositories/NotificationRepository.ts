import { and, asc, count, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { notificationSchema, type MarkAllReadResult, type NotificationSearch } from "@workflow/contracts";
import type { IActor } from "../../../Domains/Identity/Identity";
import type { INotificationRepository, INotificationUnitOfWork } from "../../../Domains/Notifications/Ports";
import type { Database } from "../Database";
import { notifications } from "../schema";
import { RequestRepository } from "./RequestRepository";

type Connection = Database["connection"];
type Transaction = Parameters<Parameters<Connection["transaction"]>[0]>[0];
type NotificationRow = typeof notifications.$inferSelect;

export class NotificationRepository implements INotificationRepository
{
    constructor(private readonly db: Transaction)
    {}
    public CurrentActor(actor: IActor)
    {
        return new RequestRepository(this.db).CurrentActor(actor);
    }
    private Project(row: NotificationRow)
    {
        return notificationSchema.parse({
            id: row.id,
            kind: row.kind,
            title: row.title,
            message: row.message,
            ...(row.requestId ? { requestId: row.requestId } : {}),
            ...(row.taskId ? { taskId: row.taskId } : {}),
            createdAt: row.createdAt.toISOString(),
            readAt: row.readAt?.toISOString() ?? null,
        });
    }
    public async Search(recipientId: string, query: NotificationSearch)
    {
        const predicates: SQL[] = [eq(notifications.recipientId, recipientId)];
        for (const filter of query.search)
        {
            if (filter.name === "readAt") predicates.push(filter.condition === "ISNULL" ? isNull(notifications.readAt) : isNotNull(notifications.readAt));
            else if (filter.name === "kind") predicates.push(eq(notifications.kind, filter.value));
            else
            {
                // Bind the original UTC instant so PostgreSQL retains microsecond precision.
                const value = filter.value;
                const column = notifications.createdAt;
                switch (filter.condition)
                {
                    case "GREATER": predicates.push(sql`${column} > ${value}::timestamptz`); break;
                    case "LESSER": predicates.push(sql`${column} < ${value}::timestamptz`); break;
                    case "GREATEROREQUAL": predicates.push(sql`${column} >= ${value}::timestamptz`); break;
                    case "LESSEROREQUAL": predicates.push(sql`${column} <= ${value}::timestamptz`); break;
                }
            }
        }
        const where = and(...predicates);
        const order = query.orderBy === "createdAt asc" ? asc(notifications.createdAt) : desc(notifications.createdAt);
        const total = this.db.$with("total").as(this.db.select({ value: count().as("value") }).from(notifications).where(where));
        const page = this.db.$with("page").as(this.db.select().from(notifications).where(where).orderBy(order, asc(notifications.id)).limit(query.pageSize).offset((query.pageNumber - 1) * query.pageSize));
        const result = await this.db.with(total, page).select({ total: total.value, row: { id: page.id, recipientId: page.recipientId, logicalEventKey: page.logicalEventKey, kind: page.kind, title: page.title, message: page.message, requestId: page.requestId, taskId: page.taskId, createdAt: page.createdAt, readAt: page.readAt } }).from(total).leftJoin(page, sql`true`).orderBy(query.orderBy === "createdAt asc" ? asc(page.createdAt) : desc(page.createdAt), asc(page.id));
        const totalCount = result[0]?.total ?? 0;
        const rows = result.flatMap(({ row }) => row ? [row] : []);
        const totalPages = Math.ceil(totalCount / query.pageSize);
        return {
            items: rows.map((row) => this.Project(row)),
            pagination: { currentPage: query.pageNumber, pageSize: query.pageSize, totalPages, totalCount, hasPrevious: query.pageNumber > 1, hasNext: query.pageNumber < totalPages },
        };
    }
    public async MarkRead(recipientId: string, notificationId: string, now: Date)
    {
        // COALESCE keeps the original read timestamp on repeated requests.
        const [row] = await this.db.update(notifications)
            .set({ readAt: sql`coalesce(${notifications.readAt}, ${now.toISOString()}::timestamptz)` })
            .where(and(eq(notifications.id, notificationId), eq(notifications.recipientId, recipientId)))
            .returning();
        return row ? this.Project(row) : null;
    }
    public async MarkAllRead(recipientId: string, now: Date): Promise<MarkAllReadResult>
    {
        const rows = await this.db.update(notifications)
            .set({ readAt: sql`${now.toISOString()}::timestamptz` })
            .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)))
            .returning({ id: notifications.id });
        return { updatedCount: rows.length };
    }
}
export class NotificationUnitOfWork implements INotificationUnitOfWork
{
    constructor(private readonly db: Connection)
    {}
    public Run<T>(operation: (repository: INotificationRepository) => Promise<T>): Promise<T>
    {
        return this.db.transaction((tx) => operation(new NotificationRepository(tx)));
    }
}
