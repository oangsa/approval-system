CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_id" uuid NOT NULL,
	"logical_event_key" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"request_id" uuid,
	"task_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notifications_kind" CHECK ("notifications"."kind" IN ('TASK_ASSIGNED', 'TASK_REASSIGNED', 'REQUEST_APPROVED', 'REQUEST_REJECTED', 'REQUEST_RETURNED', 'REQUEST_WITHDRAWN', 'TASK_OVERDUE_REMINDER', 'TASK_ESCALATED')),
	CONSTRAINT "notifications_title_length" CHECK (char_length(btrim("notifications"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "notifications_message_length" CHECK (char_length(btrim("notifications"."message")) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE "scheduled_job_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"logical_event_key" text NOT NULL,
	"event_type" text NOT NULL,
	"task_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_job_events_logical_event_key_unique" UNIQUE("logical_event_key"),
	CONSTRAINT "scheduled_job_events_event_type" CHECK ("scheduled_job_events"."event_type" IN ('TASK_OVERDUE_REMINDER', 'TASK_ESCALATED'))
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_task_id_approval_slots_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."approval_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_job_events" ADD CONSTRAINT "scheduled_job_events_task_id_approval_slots_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."approval_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_job_events" ADD CONSTRAINT "scheduled_job_events_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_recipient_logical_event_uidx" ON "notifications" USING btree ("recipient_id","logical_event_key");--> statement-breakpoint
CREATE INDEX "notifications_recipient_created_id_idx" ON "notifications" USING btree ("recipient_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "notifications_recipient_unread_idx" ON "notifications" USING btree ("recipient_id","created_at" DESC NULLS LAST,"id") WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX "scheduled_job_events_task_type_idx" ON "scheduled_job_events" USING btree ("task_id","event_type");--> statement-breakpoint
CREATE INDEX "scheduled_job_events_processed_idx" ON "scheduled_job_events" USING btree ("processed_at");