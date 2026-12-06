import { z } from "zod";

// Preserve minute-precision UTC instants accepted before the Zod security update.
export const utcDateTimeSchema = z.union([z.iso.datetime(), z.iso.datetime({ precision: -1 })]);
