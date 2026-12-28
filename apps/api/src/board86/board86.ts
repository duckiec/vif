import { ITEM_86_REASONS } from "@vif/domain";
import { z } from "zod";

/** 86 board API contracts (STEP-018). */

const noteSchema = z.string().trim().max(240);
const clientRequestIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/, "Client request id may only contain letters, digits, _ and -.");

const markBase = {
  reason: z.enum(ITEM_86_REASONS),
  note: noteSchema.optional(),
  clientRequestId: clientRequestIdSchema.optional(),
  source: z.enum(["cloud", "offline", "hub"]).optional(),
};

export const mark86Schema = z.discriminatedUnion("scope", [
  z
    .object({
      scope: z.literal("item"),
      menuItemId: z.string().trim().min(1).max(64),
      ...markBase,
    })
    .strict(),
  z
    .object({
      scope: z.literal("ingredient"),
      ingredientKey: z.string().trim().min(1).max(80),
      ...markBase,
    })
    .strict(),
]);

export type Mark86Input = z.infer<typeof mark86Schema>;

export const restore86Schema = z
  .object({
    note: noteSchema.optional(),
  })
  .strict();

export type Restore86Input = z.infer<typeof restore86Schema>;
