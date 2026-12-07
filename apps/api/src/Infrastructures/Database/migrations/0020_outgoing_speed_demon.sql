CREATE TABLE "account_recovery_proofs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"secret_hash" text NOT NULL,
	"issuer_id" uuid,
	"key" uuid,
	"body_hash" text,
	"expires_at" timestamp with time zone,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_recovery_proofs_secret_hash_unique" UNIQUE("secret_hash"),
	CONSTRAINT "account_recovery_proofs_issuer_id_user_id_key_unique" UNIQUE("issuer_id","user_id","key"),
	CONSTRAINT "account_proof_kind" CHECK ("account_recovery_proofs"."kind" in ('code','grant')),
	CONSTRAINT "account_grant_identity" CHECK (("account_recovery_proofs"."kind" = 'code' and "account_recovery_proofs"."issuer_id" is null and "account_recovery_proofs"."key" is null and "account_recovery_proofs"."body_hash" is null and "account_recovery_proofs"."expires_at" is null) or ("account_recovery_proofs"."kind" = 'grant' and "account_recovery_proofs"."issuer_id" is not null and "account_recovery_proofs"."key" is not null and "account_recovery_proofs"."body_hash" is not null and "account_recovery_proofs"."expires_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "account_recovery_proofs" ADD CONSTRAINT "account_recovery_proofs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_recovery_proofs" ADD CONSTRAINT "account_recovery_proofs_issuer_id_users_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_proof_user_kind_idx" ON "account_recovery_proofs" USING btree ("user_id","kind");