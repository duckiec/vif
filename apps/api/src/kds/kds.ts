import { orderCourseSchema } from "@vif/domain";
import { z } from "zod";

/** KDS API input contracts (STEP-017). */
export const kdsCourseReadySchema = z
  .object({
    orderId: z.string().trim().min(1).max(64),
    course: orderCourseSchema,
  })
  .strict();

export type KdsCourseReadyInput = z.infer<typeof kdsCourseReadySchema>;
