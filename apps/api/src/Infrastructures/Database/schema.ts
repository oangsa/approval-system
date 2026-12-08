import type { IStageDefinition } from "../../Domains/Requests/RequestRules";
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, numeric, pgEnum, pgSequence, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

export const roleCode = pgEnum("role_code", ["REQUESTER", "REVIEWER", "ADMINISTRATOR"]);
export const users = pgTable("users", {
    id: uuid().primaryKey(), email: text().notNull().unique(), displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(), isActive: boolean("is_active").notNull().default(true),
    authVersion: integer("auth_version").notNull().default(0), version: integer().notNull().default(0), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check("users_email_normalized", sql`${table.email} = lower(btrim(${table.email}))`), check("users_auth_version_nonnegative", sql`${table.authVersion} >= 0`)]);
export const roles = pgTable("roles", { code: roleCode().primaryKey() });
export const userRoles = pgTable("user_roles", {
    userId: uuid("user_id").notNull().references(() => users.id), roleCode: roleCode("role_code").notNull().references(() => roles.code),
}, (table) => [primaryKey({ columns: [table.userId, table.roleCode] })]);
export const departments = pgTable("departments", {
    id: uuid().primaryKey(), code: text().notNull().unique(), name: text().notNull().unique(), isActive: boolean("is_active").notNull().default(true), version: integer().notNull().default(0),
});
export const departmentMemberships = pgTable("department_memberships", {
    userId: uuid("user_id").notNull().references(() => users.id), departmentId: uuid("department_id").notNull().references(() => departments.id),
    isPrimary: boolean("is_primary").notNull().default(false), isActive: boolean("is_active").notNull().default(true),
}, (table) => [primaryKey({ columns: [table.userId, table.departmentId] }), uniqueIndex("department_memberships_one_primary").on(table.userId).where(sql`${table.isPrimary}`)]);
export const sessionFamilies = pgTable("session_families", {
    id: uuid().primaryKey(), userId: uuid("user_id").notNull().references(() => users.id), authVersion: integer("auth_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [check("session_families_expiry", sql`${table.expiresAt} > ${table.createdAt}`), check("session_families_auth_version_nonnegative", sql`${table.authVersion} >= 0`), index("session_families_user_idx").on(table.userId), index("session_families_expiry_idx").on(table.expiresAt)]);
export const refreshTokens = pgTable("refresh_tokens", {
    id: uuid().primaryKey(), familyId: uuid("family_id").notNull().references(() => sessionFamilies.id), tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), consumedAt: timestamp("consumed_at", { withTimezone: true }),
}, (table) => [check("refresh_tokens_expiry", sql`${table.expiresAt} > ${table.createdAt}`), index("refresh_tokens_family_idx").on(table.familyId), index("refresh_tokens_expiry_idx").on(table.expiresAt)]);

// Immutable version JSON holds the published form graph; lifecycle rows remain relational.
export const requestTypes = pgTable("request_types", {
    id: uuid().primaryKey(), code: text().notNull().unique(), isEnabled: boolean("is_enabled").notNull().default(true),
    publishedVersionId: uuid("published_version_id").references((): AnyPgColumn => requestTypeVersions.id),
    version: integer("version").notNull().default(0),
    draft: jsonb("draft").$type<import("@workflow/contracts").RequestTypeDraftContent | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("request_type_version_nonnegative", sql`${t.version} >= 0`)]);
export const requestTypeVersions = pgTable("request_type_versions", {
    id: uuid().primaryKey(), typeId: uuid("type_id").notNull().references(() => requestTypes.id), versionNumber: integer("version_number").notNull(),
    definition: jsonb().$type<import("@workflow/contracts").PublishedRequestType>().notNull(),
}, (t) => [unique().on(t.typeId, t.versionNumber), unique().on(t.typeId, t.id), check("type_version_positive", sql`${t.versionNumber} > 0`)]);
export const approvalPolicyVersions = pgTable("approval_policy_versions", {
    id: uuid().primaryKey(), code: text().notNull(), versionNumber: integer("version_number").notNull(), typeId: uuid("type_id").notNull().references(() => requestTypes.id),
    departmentId: uuid("department_id").references(() => departments.id), priority: integer().notNull(), isActive: boolean("is_active").notNull().default(true),
    minAmount: numeric("min_amount", { precision: 24, scale: 2 }), maxAmount: numeric("max_amount", { precision: 24, scale: 2 }), stages: jsonb().$type<IStageDefinition[]>().notNull(),
}, (t) => [unique().on(t.code, t.versionNumber)]);
export const reviewerAssignmentRules = pgTable("reviewer_assignment_rules", {
    id: uuid().primaryKey(), assignmentKey: text("assignment_key").notNull(), departmentId: uuid("department_id").references(() => departments.id),
    reviewerUserIds: uuid("reviewer_user_ids").array(),
    reviewerId: uuid("reviewer_id").notNull().references(() => users.id), isActive: boolean("is_active").notNull().default(true), version: integer().notNull().default(0),
}, (t) => [unique().on(t.assignmentKey, t.departmentId), uniqueIndex("one_global_assignment").on(t.assignmentKey).where(sql`${t.departmentId} IS NULL`)]);
export const budgetPolicies = pgTable("budget_policies", {
    id: uuid().primaryKey(), typeId: uuid("type_id").notNull().references(() => requestTypes.id), departmentId: uuid("department_id").references(() => departments.id),
    version: integer().notNull().default(0),
    maxAmount: numeric("max_amount", { precision: 24, scale: 2 }).notNull(), isActive: boolean("is_active").notNull().default(true),
}, (t) => [check("budget_nonnegative", sql`${t.maxAmount} >= 0`), uniqueIndex("one_type_budget").on(t.typeId).where(sql`${t.isActive} AND ${t.departmentId} IS NULL`), uniqueIndex("one_department_budget").on(t.typeId, t.departmentId).where(sql`${t.isActive} AND ${t.departmentId} IS NOT NULL`)]);
export const requestNumberSequence = pgSequence("request_number_sequence");
export const requests = pgTable("requests", {
    id: uuid().primaryKey(), requesterId: uuid("requester_id").notNull().references(() => users.id), typeId: uuid("type_id").notNull().references(() => requestTypes.id),
    departmentId: uuid("department_id").references(() => departments.id), departmentSnapshot: jsonb("department_snapshot").$type<import("@workflow/contracts").DepartmentSummary>(),
    requestNumber: text("request_number").unique(), title: text().notNull(), justification: text().notNull(), priority: text().$type<import("@workflow/contracts").RequestDetail["priority"]>().notNull(),
    status: text().$type<import("@workflow/contracts").RequestDetail["status"]>().notNull().default("DRAFT"), version: integer().notNull().default(0),
    workingRevisionId: uuid("working_revision_id").references((): AnyPgColumn => requestRevisions.id), submittedRevisionId: uuid("submitted_revision_id").references((): AnyPgColumn => requestRevisions.id),
    currentCycleId: uuid("current_cycle_id").references((): AnyPgColumn => approvalCycles.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(), submittedAt: timestamp("submitted_at", { withTimezone: true }),
}, (t) => [check("request_status", sql`${t.status} in ('DRAFT','PENDING','RETURNED','APPROVED','REJECTED','WITHDRAWN')`), check("request_priority", sql`${t.priority} in ('LOW','MEDIUM','HIGH','URGENT')`), check("request_version_nonnegative", sql`${t.version} >= 0`), index("request_owner_idx").on(t.requesterId), index("request_owner_status_created_id_idx").on(t.requesterId, t.status, t.createdAt.desc(), t.id.asc()), index("request_owner_updated_id_idx").on(t.requesterId, t.updatedAt.desc(), t.id.asc())]);
export const requestRevisions = pgTable("request_revisions", {
    id: uuid().primaryKey(), requestId: uuid("request_id").notNull().references(() => requests.id), typeId: uuid("type_id").notNull(), formDefinitionVersionId: uuid("form_definition_version_id").notNull(),
    revisionNumber: integer("revision_number").notNull(), fields: jsonb().$type<Record<string, unknown>>().notNull(), amount: numeric({ precision: 24, scale: 2 }), currency: text(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }), submittedBy: uuid("submitted_by").references(() => users.id),
}, (t) => [unique().on(t.requestId, t.revisionNumber), unique("request_revisions_request_id_id_uq").on(t.requestId, t.id), foreignKey({ columns: [t.typeId, t.formDefinitionVersionId], foreignColumns: [requestTypeVersions.typeId, requestTypeVersions.id] }), check("revision_positive", sql`${t.revisionNumber} > 0`), check("revision_amount_nonnegative", sql`${t.amount} >= 0`)]);
export const requestItems = pgTable("request_items", {
    id: uuid().primaryKey(), revisionId: uuid("revision_id").notNull().references(() => requestRevisions.id), description: text().notNull(),
    quantity: numeric({ precision: 24, scale: 6 }).notNull(), unitAmount: numeric("unit_amount", { precision: 24, scale: 2 }).notNull(), totalAmount: numeric("total_amount", { precision: 24, scale: 2 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [check("item_quantity_positive", sql`${t.quantity} > 0`), check("item_amount_nonnegative", sql`${t.unitAmount} >= 0 AND ${t.totalAmount} >= 0`)]);
export const approvalCycles = pgTable("approval_cycles", {
    id: uuid().primaryKey(), requestId: uuid("request_id").notNull().references(() => requests.id), revisionId: uuid("revision_id").notNull().unique().references(() => requestRevisions.id),
    policyVersionId: uuid("policy_version_id").notNull().references(() => approvalPolicyVersions.id), snapshot: jsonb().$type<Record<string, unknown>>().notNull(),
    isActive: boolean("is_active").notNull().default(true), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("one_active_cycle").on(t.requestId).where(sql`${t.isActive}`)]);
export const approvalStages = pgTable("approval_stages", {
    id: uuid().primaryKey(), cycleId: uuid("cycle_id").notNull().references(() => approvalCycles.id), stageNumber: integer("stage_number").$type<1 | 2>().notNull(),
    status: text().notNull(), slaBusinessMinutes: integer("sla_business_minutes").notNull(), activatedAt: timestamp("activated_at", { withTimezone: true }),
}, (t) => [unique().on(t.cycleId, t.stageNumber), check("stage_number_range", sql`${t.stageNumber} in (1,2)`)]);
export const approvalSlots = pgTable("approval_slots", {
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    id: uuid().primaryKey(), stageId: uuid("stage_id").notNull().references(() => approvalStages.id), reviewerId: uuid("reviewer_id").notNull().references(() => users.id),
    assignmentKey: text("assignment_key").notNull(), status: text().$type<import("@workflow/contracts").RequestDetail["currentApprovers"][number]["status"]>().notNull(), version: integer().notNull().default(0), dueAt: timestamp("due_at", { withTimezone: true }),
}, (t) => [unique().on(t.stageId, t.assignmentKey, t.reviewerId), index("approval_slot_reviewer_status_idx").on(t.reviewerId, t.status), index("approval_slot_reviewer_status_due_id_idx").on(t.reviewerId, t.status, t.dueAt.asc().nullsLast(), t.id.asc())]);
export const requestAuditEvents = pgTable("audit_events", {
    note: text(),
    decisionId: uuid("decision_id").unique().references((): AnyPgColumn => approvalDecisions.id),
    id: uuid().primaryKey(), requestId: uuid("request_id").notNull().references(() => requests.id), actorId: uuid("actor_id").notNull().references(() => users.id),
    eventType: text("event_type").notNull(), revisionId: uuid("revision_id").references(() => requestRevisions.id), cycleId: uuid("cycle_id").references(() => approvalCycles.id), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_request_time_id_idx").on(t.requestId, t.occurredAt, t.id)]);
export const requestOutboxEvents = pgTable("outbox_events", {
    id: uuid().primaryKey(), eventKey: text("event_key").notNull().unique(), eventType: text("event_type").notNull(), payload: jsonb().$type<{ requestId: string; cycleId: string }>().notNull(), processedAt: timestamp("processed_at", { withTimezone: true }),
});
export const idempotencyRecords = pgTable("idempotency_records", {
    actorId: uuid("actor_id").notNull().references(() => users.id), scope: text().notNull(), key: uuid().notNull(), bodyHash: text("body_hash").notNull(),
    response: jsonb().$type<import("@workflow/contracts").RequestDetail>().notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.actorId, t.scope, t.key] })]);

export const approvalDecisions = pgTable("approval_decisions", {
    id: uuid().primaryKey(), slotId: uuid("slot_id").notNull().unique().references(() => approvalSlots.id),
    actingForId: uuid("acting_for_id").references(() => users.id), delegationId: uuid("delegation_id").references((): AnyPgColumn => reviewerDelegations.id),
    actorId: uuid("actor_id").notNull().references(() => users.id), decision: text().$type<import("@workflow/contracts").DecisionRequest["decision"]>().notNull(),
    reason: text(), decidedAt: timestamp("decided_at", { withTimezone: true }).notNull(),
}, (t) => [check("decision_type", sql`${t.decision} in ('APPROVE','REJECT','RETURN')`), check("rejection_reason", sql`${t.decision} not in ('REJECT','RETURN') OR length(btrim(${t.reason})) > 0 AND ${t.reason} IS NOT NULL`)]);
export const decisionIdempotencyRecords = pgTable("decision_idempotency_records", {
    actorId: uuid("actor_id").notNull().references(() => users.id), scope: text().notNull(), key: uuid().notNull(), bodyHash: text("body_hash").notNull(),
    response: jsonb().$type<import("@workflow/contracts").DecisionResult>().notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.actorId, t.scope, t.key] })]);
export const requestTypeIdempotencyRecords = pgTable("request_type_idempotency_records", {
    actorId: uuid("actor_id").notNull().references(() => users.id), scope: text().notNull(), key: uuid().notNull(), bodyHash: text("body_hash").notNull(),
    response: jsonb().$type<Record<string, unknown>>().notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.actorId, t.scope, t.key] })]);

// Stable lifecycle identity is separate from immutable published policy versions.
export const approvalPolicies = pgTable("approval_policies", {
    id: uuid().primaryKey(), code: text().notNull().unique(), version: integer().notNull().default(0),
    isEnabled: boolean("is_enabled").notNull().default(true),
    publishedVersionId: uuid("published_version_id").references(() => approvalPolicyVersions.id),
    draft: jsonb().$type<import("@workflow/contracts").PolicyContent | null>(),
}, (t) => [check("approval_policy_version_nonnegative", sql`${t.version} >= 0`)]);
export const configurationAuditEvents = pgTable("configuration_audit_events", {
    id: uuid().primaryKey(), actorId: uuid("actor_id").notNull().references(() => users.id),
    resourceId: uuid("resource_id").notNull(), action: text().notNull(),
    before: jsonb().$type<Record<string, unknown> | null>(), after: jsonb().$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});
export const policyIdempotencyRecords = pgTable("policy_idempotency_records", {
    actorId: uuid("actor_id").notNull().references(() => users.id), scope: text().notNull(), key: uuid().notNull(),
    bodyHash: text("body_hash").notNull(), response: jsonb().$type<import("@workflow/contracts").ApprovalPolicyDTO>().notNull(),
}, (t) => [primaryKey({ columns: [t.actorId, t.scope, t.key] })]);

export const requestComments = pgTable("request_comments", {
    id: uuid().primaryKey(), requestId: uuid("request_id").notNull().references(() => requests.id),
    authorId: uuid("author_id").notNull().references(() => users.id), body: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("request_comments_body_length", sql`char_length(btrim(${t.body})) BETWEEN 1 AND 4000`), index("request_comments_request_created_id_idx").on(t.requestId, t.createdAt, t.id)]);

export const attachments = pgTable("attachments", {
    id: uuid().primaryKey(), requestId: uuid("request_id").notNull().references(() => requests.id),
    revisionId: uuid("revision_id").notNull(), uploadedBy: uuid("uploaded_by").notNull().references(() => users.id),
    fileName: text("file_name").notNull(), mediaType: text("media_type").notNull(), sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(), sha256: text().notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    check("attachments_file_name_length", sql`char_length(btrim(${t.fileName})) BETWEEN 1 AND 255`),
    check("attachments_size_bytes_range", sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 10485760`),
    check("attachments_sha256_hex", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    foreignKey({ columns: [t.requestId, t.revisionId], foreignColumns: [requestRevisions.requestId, requestRevisions.id] }),
    index("attachments_request_revision_uploaded_idx").on(t.requestId, t.revisionId, t.uploadedAt, t.id),
    index("attachments_revision_idx").on(t.revisionId),
]);

export const attachmentUploadReservations = pgTable("attachment_upload_reservations", {
    id: uuid().primaryKey(), attachmentId: uuid("attachment_id").notNull().unique(),
    requestId: uuid("request_id").notNull().references(() => requests.id), revisionId: uuid("revision_id").notNull(),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id), storageKey: text("storage_key").notNull().unique(),
    fileName: text("file_name").notNull(), mediaType: text("media_type").notNull(), sizeBytes: integer("size_bytes").notNull(),
    sha256: text().notNull(), status: text().$type<"UPLOADING" | "FINALIZED" | "ABANDONED">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    abandonedAt: timestamp("abandoned_at", { withTimezone: true }),
}, (t) => [
    check("attachment_upload_reservations_size_bytes_range", sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 10485760`),
    check("attachment_upload_reservations_status", sql`${t.status} IN ('UPLOADING', 'FINALIZED', 'ABANDONED')`),
    foreignKey({ columns: [t.requestId, t.revisionId], foreignColumns: [requestRevisions.requestId, requestRevisions.id] }),
    index("attachment_upload_res_status_exp_idx").on(t.status, t.expiresAt),
]);

export const attachmentCleanupJobs = pgTable("attachment_cleanup_jobs", {
    id: uuid().primaryKey(), reservationId: uuid("reservation_id").references(() => attachmentUploadReservations.id),
    attachmentId: uuid("attachment_id").notNull(), storageKey: text("storage_key").notNull(),
    reason: text().$type<"UPLOAD_ABORTED" | "COMMIT_CONFLICT" | "WORKING_DELETED" | "STALE_RESERVATION">().notNull(),
    status: text().$type<"PENDING" | "PROCESSING" | "SUCCEEDED" | "FAILED">().notNull(),
    attemptCount: integer("attempt_count").notNull().default(0), maxAttempts: integer("max_attempts").notNull().default(10),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }), claimToken: uuid("claim_token"),
    lastError: text("last_error"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [
    check("attachment_cleanup_jobs_reason", sql`${t.reason} IN ('UPLOAD_ABORTED', 'COMMIT_CONFLICT', 'WORKING_DELETED', 'STALE_RESERVATION')`),
    check("attachment_cleanup_jobs_status", sql`${t.status} IN ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED')`),
    check("attachment_cleanup_jobs_attempt_count_nonnegative", sql`${t.attemptCount} >= 0`),
    check("attachment_cleanup_jobs_max_attempts_positive", sql`${t.maxAttempts} > 0`),
    index("attachment_cleanup_jobs_due_idx").on(t.status, t.nextAttemptAt),
    index("attachment_cleanup_jobs_lease_idx").on(t.status, t.leaseExpiresAt),
    uniqueIndex("attachment_cleanup_jobs_storage_key_pending_uq").on(t.storageKey).where(sql`${t.status} IN ('PENDING', 'PROCESSING')`),
]);

export const reviewerDelegations = pgTable("reviewer_delegations", {
    id: uuid().primaryKey(), originalReviewerId: uuid("original_reviewer_id").notNull().references(() => users.id),
    delegateUserId: uuid("delegate_user_id").notNull().references(() => users.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(), endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    taskIds: uuid("task_ids").array(), revokedAt: timestamp("revoked_at", { withTimezone: true }), version: integer().notNull().default(0),
}, (t) => [check("delegation_interval", sql`${t.endsAt} > ${t.startsAt}`), check("delegation_no_self", sql`${t.originalReviewerId} <> ${t.delegateUserId}`), check("delegation_version", sql`${t.version} >= 0`), index("delegation_actor_interval_idx").on(t.delegateUserId, t.originalReviewerId, t.endsAt), index("delegation_owner_idx").on(t.originalReviewerId)]);
export const assignmentEvents = pgTable("assignment_events", {
    id: uuid().primaryKey(), slotId: uuid("slot_id").notNull().references(() => approvalSlots.id),
    oldReviewerId: uuid("old_reviewer_id").notNull().references(() => users.id), newReviewerId: uuid("new_reviewer_id").notNull().references(() => users.id),
    actorId: uuid("actor_id").notNull().references(() => users.id), reason: text().notNull(), version: integer().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique().on(t.slotId, t.version), index("assignment_slot_actor_idx").on(t.slotId, t.oldReviewerId)]);
export const assignmentIdempotencyRecords = pgTable("assignment_idempotency_records", {
    actorId: uuid("actor_id").notNull().references(() => users.id), scope: text().notNull(), key: uuid().notNull(), bodyHash: text("body_hash").notNull(),
    response: jsonb().$type<import("@workflow/contracts").ApprovalTask | import("@workflow/contracts").DelegationDTO>().notNull(),
}, (t) => [primaryKey({ columns: [t.actorId, t.scope, t.key] })]);
export const bulkDecisionBatches = pgTable("bulk_decision_batches", {
    actorId: uuid("actor_id").notNull().references(() => users.id), key: uuid().notNull(), bodyHash: text("body_hash").notNull(),
    results: jsonb().$type<import("@workflow/contracts").BulkDecisionItem[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.actorId, t.key] })]);

export const accountRecoveryProofs = pgTable("account_recovery_proofs", {
    id: uuid().primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id),
    kind: text().$type<"code" | "grant">().notNull(),
    secretHash: text("secret_hash").notNull().unique(),
    issuerId: uuid("issuer_id").references(() => users.id),
    key: uuid(),
    bodyHash: text("body_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    unique().on(t.issuerId, t.userId, t.key),
    index("account_proof_user_kind_idx").on(t.userId, t.kind),
    check("account_proof_kind", sql`${t.kind} in ('code','grant')`),
    check("account_grant_identity", sql`(${t.kind} = 'code' and ${t.issuerId} is null and ${t.key} is null and ${t.bodyHash} is null and ${t.expiresAt} is null) or (${t.kind} = 'grant' and ${t.issuerId} is not null and ${t.key} is not null and ${t.bodyHash} is not null and ${t.expiresAt} is not null)`),
]);

export const notifications = pgTable("notifications", {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientId: uuid("recipient_id").notNull().references(() => users.id),
    logicalEventKey: text("logical_event_key").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    requestId: uuid("request_id").references(() => requests.id),
    taskId: uuid("task_id").references(() => approvalSlots.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
}, (t) => [
    check("notifications_kind", sql`${t.kind} IN ('TASK_ASSIGNED', 'TASK_REASSIGNED', 'REQUEST_APPROVED', 'REQUEST_REJECTED', 'REQUEST_RETURNED', 'REQUEST_WITHDRAWN', 'TASK_OVERDUE_REMINDER', 'TASK_ESCALATED')`),
    check("notifications_title_length", sql`char_length(btrim(${t.title})) BETWEEN 1 AND 200`),
    check("notifications_message_length", sql`char_length(btrim(${t.message})) BETWEEN 1 AND 1000`),
    uniqueIndex("notifications_recipient_logical_event_uidx").on(t.recipientId, t.logicalEventKey),
    index("notifications_recipient_created_id_idx").on(t.recipientId, t.createdAt.desc(), t.id.asc()),
    index("notifications_recipient_unread_idx").on(t.recipientId, t.createdAt.desc(), t.id.asc()).where(sql`${t.readAt} IS NULL`),
]);

export const scheduledJobEvents = pgTable("scheduled_job_events", {
    id: uuid("id").primaryKey().defaultRandom(),
    logicalEventKey: text("logical_event_key").notNull().unique(),
    eventType: text("event_type").notNull(),
    taskId: uuid("task_id").notNull().references(() => approvalSlots.id),
    recipientId: uuid("recipient_id").notNull().references(() => users.id),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    check("scheduled_job_events_event_type", sql`${t.eventType} IN ('TASK_OVERDUE_REMINDER', 'TASK_ESCALATED')`),
    index("scheduled_job_events_task_type_idx").on(t.taskId, t.eventType),
    index("scheduled_job_events_processed_idx").on(t.processedAt),
]);
