import { z } from "zod";

/** Check lifecycle, split, discount, comp, and void request contracts (STEP-016). */
const entityId = z.string().trim().min(1).max(64);

export const checkReasonSchema = z
  .string()
  .trim()
  .min(3, "Reason must be at least 3 characters.")
  .max(240, "Reason must be at most 240 characters.");

export const voidCheckItemSchema = z
  .object({
    reason: checkReasonSchema,
    approvalId: entityId.optional(),
  })
  .strict();

export const applyDiscountSchema = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("percent"),
      percentBps: z.number().int().min(1).max(10_000),
      reason: checkReasonSchema,
      approvalId: entityId.optional(),
    })
    .strict(),
  z
    .object({
      mode: z.literal("amount"),
      amountCents: z.number().int().min(1).max(10_000_000),
      reason: checkReasonSchema,
      approvalId: entityId.optional(),
    })
    .strict(),
]);

export const applyCompSchema = z
  .object({
    orderItemId: entityId.optional(),
    reason: checkReasonSchema,
    approvalId: entityId.optional(),
  })
  .strict();

export const splitConfigSchema = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("seat"),
      seats: z.array(z.number().int().min(1).max(99)).max(50).optional(),
      sharedWeights: z.record(z.string().regex(/^\d+$/), z.number().min(0).max(1000)).optional(),
      seatOverrides: z.record(entityId, z.number().int().min(1).max(99).nullable()).optional(),
    })
    .strict(),
  z
    .object({
      mode: z.literal("item"),
      itemGroups: z.array(z.array(entityId).min(1).max(50)).min(1).max(50).optional(),
    })
    .strict(),
  z
    .object({
      mode: z.literal("amount"),
      amountsCents: z.array(z.number().int().min(0).max(100_000_000)).min(1).max(50),
    })
    .strict(),
  z
    .object({
      mode: z.literal("equal"),
      ways: z.number().int().min(2).max(20),
    })
    .strict(),
]);

export const reopenCheckSchema = z
  .object({
    reason: checkReasonSchema,
  })
  .strict();

export type VoidCheckItemInput = z.infer<typeof voidCheckItemSchema>;
export type ApplyDiscountInput = z.infer<typeof applyDiscountSchema>;
export type ApplyCompInput = z.infer<typeof applyCompSchema>;
export type SplitConfigInput = z.infer<typeof splitConfigSchema>;
export type ReopenCheckInput = z.infer<typeof reopenCheckSchema>;
