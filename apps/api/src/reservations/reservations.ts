import { isValidDateIso, isValidTimeHHMM, RESERVATION_STATUSES } from "@vif/domain";
import { z } from "zod";
import { ProblemException } from "../problem.js";

const entityId = z.string().trim().min(1).max(64);
const dateField = z.string().trim().refine(isValidDateIso, "Use a valid YYYY-MM-DD date.");
const timeField = z.string().trim().refine(isValidTimeHHMM, "Use a valid HH:MM time.");
const localeField = z.enum(["fr-CA", "en-CA"]);
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const hostAvailabilityQuerySchema = z
  .object({
    date: dateField.optional(),
    partySize: z.coerce.number().int().min(1).max(40),
    service: z.enum(["dinner", "brunch"]).optional(),
  })
  .strict();

export const publicAvailabilityQuerySchema = z
  .object({
    date: dateField.optional(),
    partySize: z.coerce.number().int().min(1).max(8),
    service: z.enum(["dinner", "brunch"]).optional(),
  })
  .strict();

export const reservationListQuerySchema = z
  .object({
    date: dateField.optional(),
    service: z.enum(["dinner", "brunch"]).optional(),
    status: z.enum(RESERVATION_STATUSES).optional(),
    section: z.string().trim().max(16).optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const metricsQuerySchema = z
  .object({
    date: dateField.optional(),
    from: dateField.optional(),
    to: dateField.optional(),
  })
  .strict();

export const createReservationSchema = z
  .object({
    guestId: entityId.optional(),
    firstName: optionalText(80),
    lastName: optionalText(80),
    guestName: optionalText(160),
    phone: optionalText(40),
    email: optionalText(200),
    locale: localeField.optional(),
    partySize: z.number().int().min(1).max(40),
    startAt: z.string().trim().min(1).optional(),
    date: dateField.optional(),
    time: timeField.optional(),
    durationMin: z.number().int().min(15).max(360).optional(),
    tableId: entityId.optional(),
    tableIds: z.array(entityId).min(1).max(2).optional(),
    source: z.string().trim().max(32).optional(),
    notes: z.string().trim().max(1000).optional(),
    status: z.enum(["pending", "confirmed"]).optional(),
    override: z.boolean().optional(),
    overrideReason: z.string().trim().max(280).optional(),
    approvalReason: z.string().trim().max(280).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.guestId && !input.guestName && !input.firstName && !input.lastName) {
      context.addIssue({
        code: "custom",
        path: ["guestName"],
        message: "A guest name or guestId is required.",
      });
    }
    if (!input.startAt && !(input.date && input.time)) {
      context.addIssue({
        code: "custom",
        path: ["startAt"],
        message: "Provide startAt or both date and time.",
      });
    }
    if (input.override && !input.overrideReason) {
      context.addIssue({
        code: "custom",
        path: ["overrideReason"],
        message: "An override reason is required.",
      });
    }
  });

export const publicCreateReservationSchema = z
  .object({
    date: dateField,
    time: timeField,
    partySize: z.number().int().min(1).max(8),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    phone: z.string().trim().min(7).max(40),
    email: z.string().trim().min(5).max(200),
    locale: localeField,
    notes: optionalText(1000),
    allergen: optionalText(80),
    reminderConsent: z.boolean().optional(),
    marketingConsent: z.boolean().optional(),
    policyAccepted: z.boolean(),
    website: optionalText(200),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.policyAccepted) {
      context.addIssue({
        code: "custom",
        path: ["policyAccepted"],
        message: "The cancellation policy must be accepted.",
      });
    }
  });

export const updateReservationSchema = z
  .object({
    partySize: z.number().int().min(1).max(40).optional(),
    startAt: z.string().trim().min(1).optional(),
    date: dateField.optional(),
    time: timeField.optional(),
    durationMin: z.number().int().min(15).max(360).optional(),
    tableId: entityId.nullable().optional(),
    tableIds: z.array(entityId).min(1).max(2).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    status: z.enum(["pending", "confirmed", "cancelled"]).optional(),
    cancelReason: optionalText(280),
    override: z.boolean().optional(),
    overrideReason: optionalText(280),
    approvalReason: optionalText(280),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.override && !input.overrideReason) {
      context.addIssue({
        code: "custom",
        path: ["overrideReason"],
        message: "An override reason is required.",
      });
    }
    if ((input.date && !input.time) || (!input.date && input.time)) {
      context.addIssue({
        code: "custom",
        path: ["time"],
        message: "Provide both date and time when moving a reservation.",
      });
    }
    if (Object.keys(input).length === 0) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message: "At least one field must be provided.",
      });
    }
  });

export const seatReservationSchema = z
  .object({
    tableId: entityId.optional(),
    covers: z.number().int().min(1).max(200).optional(),
    serverId: entityId.optional(),
  })
  .strict();

export const noShowReservationSchema = z
  .object({
    confirm: z.boolean(),
    override: z.boolean().optional(),
    reason: z.string().trim().max(280).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.confirm) {
      context.addIssue({
        code: "custom",
        path: ["confirm"],
        message: "No-show must be confirmed explicitly.",
      });
    }
    if (input.override && (!input.reason || input.reason.length < 3)) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "An override reason of at least 3 characters is required.",
      });
    }
  });

export const waitlistCreateSchema = z
  .object({
    guestId: entityId.optional(),
    firstName: optionalText(80),
    lastName: optionalText(80),
    guestName: optionalText(160),
    phone: optionalText(40),
    email: optionalText(200),
    locale: localeField.optional(),
    partySize: z.number().int().min(1).max(40),
    notes: z.string().trim().max(500).optional(),
    quotedMin: z.number().int().min(5).max(240).optional(),
    quotedMax: z.number().int().min(5).max(300).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.guestId && !input.guestName && !input.firstName && !input.lastName) {
      context.addIssue({
        code: "custom",
        path: ["guestName"],
        message: "A guest name or guestId is required.",
      });
    }
    if (
      input.quotedMin !== undefined &&
      input.quotedMax !== undefined &&
      input.quotedMax < input.quotedMin
    ) {
      context.addIssue({
        code: "custom",
        path: ["quotedMax"],
        message: "quotedMax must be greater than or equal to quotedMin.",
      });
    }
  });

export const waitlistSeatSchema = z
  .object({
    tableId: entityId.optional(),
    serverId: entityId.optional(),
    covers: z.number().int().min(1).max(200).optional(),
  })
  .strict();

export const waitlistListQuerySchema = z
  .object({
    status: z.enum(["waiting", "seated", "left", "called"]).optional(),
  })
  .strict();

export const publicManageQuerySchema = z
  .object({
    token: z.string().trim().min(16).max(200),
  })
  .strict();

export const publicCancelSchema = z
  .object({
    token: z.string().trim().min(16).max(200),
  })
  .strict();

export type HostAvailabilityQuery = z.infer<typeof hostAvailabilityQuerySchema>;
export type PublicAvailabilityQuery = z.infer<typeof publicAvailabilityQuerySchema>;
export type ReservationListQuery = z.infer<typeof reservationListQuerySchema>;
export type MetricsQuery = z.infer<typeof metricsQuerySchema>;
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
export type PublicCreateReservationInput = z.infer<typeof publicCreateReservationSchema>;
export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;
export type SeatReservationInput = z.infer<typeof seatReservationSchema>;
export type NoShowReservationInput = z.infer<typeof noShowReservationSchema>;
export type WaitlistCreateInput = z.infer<typeof waitlistCreateSchema>;
export type WaitlistListQuery = z.infer<typeof waitlistListQuerySchema>;

export function reservationFieldProblem(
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

export function validInstant(value: string): Date | null {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function normalizeOutputSource(source: string): string {
  return source;
}
