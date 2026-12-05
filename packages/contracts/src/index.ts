import { z } from "zod";

// Infrastructure-only contract used to verify workspace integration.
export const healthResponseSchema = z.object({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export * from "./auth";
export * from "./error";
export * from "./requestTypes";
export * from "./requests";
export * from "./requestSearch";
export * from "./approvalTasks";
export * from "./requestCollection";
export * from "./decisions";
export * from "./policies";
export * from "./reporting";
export * from "./dashboard";
export * from "./collaboration";
export * from "./reviewerManagement";
export * from "./accounts";
export * from "./notifications";
