CREATE TABLE "assignment_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slot_id" uuid NOT NULL,
	"old_reviewer_id" uuid NOT NULL,
	"new_reviewer_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"version" integer NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_events_slot_id_version_unique" UNIQUE("slot_id","version")
);
--> statement-breakpoint
CREATE TABLE "assignment_idempotency_records" (
	"actor_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"key" uuid NOT NULL,
	"body_hash" text NOT NULL,
	"response" jsonb NOT NULL,
	CONSTRAINT "assignment_idempotency_records_actor_id_scope_key_pk" PRIMARY KEY("actor_id","scope","key")
);
--> statement-breakpoint
CREATE TABLE "bulk_decision_batches" (
	"actor_id" uuid NOT NULL,
	"key" uuid NOT NULL,
	"body_hash" text NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bulk_decision_batches_actor_id_key_pk" PRIMARY KEY("actor_id","key")
);
--> statement-breakpoint
CREATE TABLE "reviewer_delegations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"original_reviewer_id" uuid NOT NULL,
	"delegate_user_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"task_ids" uuid[],
	"revoked_at" timestamp with time zone,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "delegation_interval" CHECK ("reviewer_delegations"."ends_at" > "reviewer_delegations"."starts_at"),
	CONSTRAINT "delegation_no_self" CHECK ("reviewer_delegations"."original_reviewer_id" <> "reviewer_delegations"."delegate_user_id"),
	CONSTRAINT "delegation_version" CHECK ("reviewer_delegations"."version" >= 0)
);
--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD COLUMN "acting_for_id" uuid;--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD COLUMN "delegation_id" uuid;--> statement-breakpoint
ALTER TABLE "approval_slots" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_slots" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "assignment_events" ADD CONSTRAINT "assignment_events_slot_id_approval_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."approval_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_events" ADD CONSTRAINT "assignment_events_old_reviewer_id_users_id_fk" FOREIGN KEY ("old_reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_events" ADD CONSTRAINT "assignment_events_new_reviewer_id_users_id_fk" FOREIGN KEY ("new_reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_events" ADD CONSTRAINT "assignment_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_idempotency_records" ADD CONSTRAINT "assignment_idempotency_records_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_decision_batches" ADD CONSTRAINT "bulk_decision_batches_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_delegations" ADD CONSTRAINT "reviewer_delegations_original_reviewer_id_users_id_fk" FOREIGN KEY ("original_reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_delegations" ADD CONSTRAINT "reviewer_delegations_delegate_user_id_users_id_fk" FOREIGN KEY ("delegate_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignment_slot_actor_idx" ON "assignment_events" USING btree ("slot_id","old_reviewer_id");--> statement-breakpoint
CREATE INDEX "delegation_actor_interval_idx" ON "reviewer_delegations" USING btree ("delegate_user_id","original_reviewer_id","ends_at");--> statement-breakpoint
CREATE INDEX "delegation_owner_idx" ON "reviewer_delegations" USING btree ("original_reviewer_id");--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD CONSTRAINT "approval_decisions_acting_for_id_users_id_fk" FOREIGN KEY ("acting_for_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD CONSTRAINT "approval_decisions_delegation_id_reviewer_delegations_id_fk" FOREIGN KEY ("delegation_id") REFERENCES "public"."reviewer_delegations"("id") ON DELETE no action ON UPDATE no action;