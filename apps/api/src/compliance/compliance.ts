import { z } from "zod";

export const retentionRunSchema = z
  .object({
    dryRun: z.boolean().optional(),
    asOf: z
      .string()
      .trim()
      .refine((value) => !Number.isNaN(Date.parse(value)), "Use an ISO-8601 datetime.")
      .optional(),
  })
  .strict();

export type RetentionRunInput = z.infer<typeof retentionRunSchema>;
