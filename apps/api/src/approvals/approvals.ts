import { z } from "zod";

/**
 * Manager approval contracts (DESIGN.md 8.3): a 6-digit PIN (or later TOTP)
 * authorises a sensitive action and yields a short-lived, single-use approval
 * row tied to the venue and purpose.
 */
export const APPROVAL_TTL_MS = 5 * 60_000;
export const APPROVAL_MAX_FAILURES = 5;
export const APPROVAL_FAILURE_WINDOW_MS = 5 * 60_000;

export const APPROVAL_PURPOSES = [
  "allergen_override",
  "void_after_fire",
  "apply_comp",
  "apply_discount",
  "reopen_service_day",
] as const;
export type ApprovalPurpose = (typeof APPROVAL_PURPOSES)[number];

export const createApprovalSchema = z
  .object({
    purpose: z.enum(APPROVAL_PURPOSES),
    pin: z.string().regex(/^\d{6}$/, "Manager PIN must be 6 digits."),
    reason: z.string().trim().min(3).max(240).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type CreateApprovalInput = z.infer<typeof createApprovalSchema>;

export interface CreateApprovalResult {
  approvalId: string;
  purpose: ApprovalPurpose;
  approverId: string;
  approverName: string;
  approverRole: string;
  expiresAt: string;
}

/** Removes the approval schema from the ordering module's exported surface. */
export const orderingApprovalPurposeSchema = z.enum(APPROVAL_PURPOSES);
