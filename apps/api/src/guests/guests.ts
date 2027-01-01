import { isValidDateIso } from "@vif/domain";
import { z } from "zod";
import { ProblemException } from "../problem.js";

const entityId = z.string().trim().min(1).max(64);
const localeField = z.enum(["fr-CA", "en-CA"]);
const dateField = z.string().trim().refine(isValidDateIso, "Use a valid YYYY-MM-DD date.");
const booleanQuery = z
  .enum(["true", "false", "1", "0"])
  .transform((value) => value === "true" || value === "1")
  .optional();

export const guestListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    vip: booleanQuery,
    allergy: z.string().trim().max(80).optional(),
    noShow: booleanQuery,
    lastVisitFrom: dateField.optional(),
    lastVisitTo: dateField.optional(),
    source: z.enum(["web", "phone", "walk_in", "google", "partner"]).optional(),
    tag: z.string().trim().max(40).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().trim().max(64).optional(),
  })
  .strict();

export const duplicateQuerySchema = z
  .object({
    phone: z.string().trim().max(40).optional(),
    email: z.string().trim().max(200).optional(),
  })
  .strict();

export const allergyInputSchema = z
  .object({
    allergen: z.string().trim().min(1).max(80),
    severity: z.enum(["mild", "moderate", "severe"]).default("moderate"),
    notes: z.string().trim().max(280).nullable().optional(),
  })
  .strict();

export const tagInputSchema = z.string().trim().min(1).max(40);

export const consentInputSchema = z
  .object({
    channel: z.enum(["email", "sms"]),
    purpose: z.enum(["transactional", "marketing"]),
    granted: z.boolean(),
    source: z.string().trim().min(1).max(40).optional(),
  })
  .strict();

export const createGuestSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().max(200).nullable().optional(),
    locale: localeField.optional(),
    vip: z.boolean().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    tags: z.array(tagInputSchema).max(30).optional(),
    allergies: z.array(allergyInputSchema).max(30).optional(),
    consents: z.array(consentInputSchema).max(20).optional(),
  })
  .strict();

export const updateGuestSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().max(200).nullable().optional(),
    locale: localeField.optional(),
    vip: z.boolean().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    tags: z.array(tagInputSchema).max(30).optional(),
    allergies: z.array(allergyInputSchema).max(30).optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one field must be provided.",
  });

export const setConsentSchema = z
  .object({
    channel: z.enum(["email", "sms"]),
    purpose: z.enum(["transactional", "marketing"]),
    granted: z.boolean(),
    source: z.string().trim().min(1).max(40).optional(),
  })
  .strict();

export const mergeGuestSchema = z
  .object({
    duplicateId: entityId,
    overrides: z
      .object({
        name: z.string().trim().min(1).max(160).optional(),
        phone: z.string().trim().max(40).nullable().optional(),
        email: z.string().trim().max(200).nullable().optional(),
        locale: localeField.optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
        vip: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const anonymizeGuestSchema = z
  .object({
    confirm: z.boolean(),
    reason: z.string().trim().max(280).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.confirm) {
      context.addIssue({
        code: "custom",
        path: ["confirm"],
        message: "Anonymization must be confirmed explicitly.",
      });
    }
  });

export const legalHoldSchema = z
  .object({
    held: z.boolean(),
    reason: z.string().trim().max(280).optional(),
  })
  .strict();

export type LegalHoldInput = z.infer<typeof legalHoldSchema>;

export const publicExportQuerySchema = z
  .object({
    format: z.enum(["json", "csv"]).default("json"),
  })
  .strict();

export type GuestListQuery = z.infer<typeof guestListQuerySchema>;
export type DuplicateQuery = z.infer<typeof duplicateQuerySchema>;
export type CreateGuestInput = z.infer<typeof createGuestSchema>;
export type UpdateGuestInput = z.infer<typeof updateGuestSchema>;
export type SetConsentInput = z.infer<typeof setConsentSchema>;
export type MergeGuestInput = z.infer<typeof mergeGuestSchema>;
export type AnonymizeGuestInput = z.infer<typeof anonymizeGuestSchema>;
export type PublicExportQuery = z.infer<typeof publicExportQuerySchema>;

export function guestFieldProblem(
  code: "conflict" | "validation" | "not_found" | "forbidden",
  field: string,
  fieldCode: string,
  detail: string,
): ProblemException {
  return new ProblemException(code, {
    detail,
    errors: [{ field, code: fieldCode, message: detail }],
  });
}
