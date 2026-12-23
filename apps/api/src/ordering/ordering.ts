import { orderCourseSchema } from "@vif/domain";
import { z } from "zod";

/** Ordering API input contracts (STEP-015). */
export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency-Key must be at least 8 characters.")
  .max(200, "Idempotency-Key must be at most 200 characters.");

const entityId = z.string().trim().min(1).max(64);

export const sendOrderItemSchema = z
  .object({
    menuItemId: entityId,
    seat: z.number().int().min(1).max(99).nullable().optional(),
    course: orderCourseSchema,
    qty: z.number().int().min(1).max(20),
    notes: z.string().trim().max(240).optional(),
    modifierOptionIds: z.array(entityId).max(30).default([]),
    allergenAcknowledged: z.boolean().optional().default(false),
    approvalId: entityId.optional(),
  })
  .strict();

export const sendOrderSchema = z
  .object({
    tableSessionId: entityId,
    items: z.array(sendOrderItemSchema).min(1).max(50),
  })
  .strict();

export type SendOrderInput = z.infer<typeof sendOrderSchema>;
export type SendOrderItemInput = z.infer<typeof sendOrderItemSchema>;

export const undoOrderSendSchema = z
  .object({
    reason: z.string().trim().min(3).max(240).optional(),
  })
  .strict()
  .optional()
  .default({});
