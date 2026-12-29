import { PRINT_LOCALES } from "@vif/domain/printing";
import { z } from "zod";
import { printJobStatuses } from "./db.js";

/** Request validation for Venue Hub LAN routes (STEP-020). */

export const hubSyncEntrySchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(200),
    aggregateType: z.string().trim().min(1).max(64),
    aggregateId: z.string().trim().min(1).max(128),
    eventType: z.string().trim().min(1).max(80),
    payload: z.record(z.string(), z.unknown()),
    payloadHash: z
      .string()
      .trim()
      .regex(/^[a-fA-F0-9]{64}$/, "payloadHash must be a SHA-256 hex digest.")
      .optional(),
    createdAt: z.string().trim().min(1).max(64).optional(),
    deviceId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export type HubSyncEntryInput = z.infer<typeof hubSyncEntrySchema>;

export const hubSyncPushSchema = z
  .object({
    deviceId: z.string().trim().min(1).max(128).optional(),
    entries: z.array(hubSyncEntrySchema).min(1).max(100),
  })
  .strict();

export type HubSyncPushInput = z.infer<typeof hubSyncPushSchema>;

export const hubSyncOutboxQuerySchema = z
  .object({
    status: z
      .enum(["pending", "sending", "synced", "failed", "rejected", "conflict", "blocked", "dlq"])
      .optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();

export const hubSyncRetrySchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
  })
  .strict();

export const hubSyncConflictQuerySchema = z
  .object({
    status: z.enum(["open", "resolved", "all"]).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();

export const hubResolveConflictSchema = z
  .object({
    resolution: z.enum(["keep_remote", "dismissed"]),
    note: z.string().trim().max(280).optional(),
  })
  .strict();

export const hubEventPublishSchema = z
  .object({
    channel: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9._:/-]+$/, "channel contains unsupported characters"),
    event: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9._-]+$/, "event contains unsupported characters"),
    data: z.record(z.string(), z.unknown()).optional(),
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
  })
  .strict();

export type HubEventPublishInput = z.infer<typeof hubEventPublishSchema>;

export const hubPrintJobSchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
    printerId: z.string().trim().min(1).max(64).optional(),
    station: z.string().trim().min(1).max(64).optional(),
    title: z.string().trim().min(1).max(120),
    lines: z.array(z.string().max(500)).min(1).max(200),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type HubPrintJobInput = z.infer<typeof hubPrintJobSchema>;

export const hubPrintJobQuerySchema = z
  .object({
    status: z.enum(printJobStatuses).optional(),
    printerId: z.string().trim().min(1).max(64).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();

const printModifierSchema = z
  .object({
    nameFr: z.string().trim().min(1).max(160),
    nameEn: z.string().trim().min(1).max(160),
  })
  .strict();

const kitchenTicketItemSchema = z
  .object({
    id: z.string().trim().min(1).max(64).optional(),
    qty: z.coerce.number().int().min(1).max(999),
    nameFr: z.string().trim().min(1).max(160),
    nameEn: z.string().trim().min(1).max(160),
    seat: z.number().int().min(1).max(99).nullable().optional(),
    course: z.string().trim().min(1).max(32).nullable().optional(),
    notes: z.string().trim().max(240).nullable().optional(),
    allergens: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    modifiers: z.array(printModifierSchema).max(30).optional(),
  })
  .strict();

export const hubKitchenTicketSchema = z
  .object({
    documentKind: z.literal("kitchen_ticket").optional(),
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
    printerId: z.string().trim().min(1).max(64).optional(),
    locale: z.enum(PRINT_LOCALES).optional(),
    ticketId: z.string().trim().min(1).max(64),
    orderId: z.string().trim().min(1).max(64),
    venueName: z.string().trim().min(1).max(120).optional(),
    station: z.string().trim().min(1).max(64),
    stationName: z.string().trim().min(1).max(80).optional(),
    stationPrinterId: z.string().trim().min(1).max(64).optional(),
    course: z.string().trim().min(1).max(32),
    tableLabel: z.string().trim().min(1).max(32),
    covers: z.coerce.number().int().min(1).max(99).optional(),
    guestName: z.string().trim().min(1).max(120).optional(),
    serverName: z.string().trim().min(1).max(120).optional(),
    firedAt: z.string().trim().min(1).max(64),
    timeZone: z.string().trim().min(1).max(64).optional(),
    guestAllergens: z
      .array(
        z
          .object({
            allergen: z.string().trim().min(1).max(80),
            severity: z.enum(["mild", "moderate", "severe"]),
          })
          .strict(),
      )
      .max(30)
      .optional(),
    items: z.array(kitchenTicketItemSchema).min(1).max(100),
    reprint: z.boolean().optional(),
  })
  .strict();

export type HubKitchenTicketInput = z.infer<typeof hubKitchenTicketSchema>;

export const hubNonFiscalReceiptSchema = z
  .object({
    documentKind: z.literal("non_fiscal_receipt").optional(),
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
    printerId: z.string().trim().min(1).max(64).optional(),
    locale: z.enum(PRINT_LOCALES).optional(),
    orderId: z.string().trim().min(1).max(64),
    receiptId: z.string().trim().min(1).max(64).optional(),
    venueName: z.string().trim().min(1).max(120).optional(),
    tableLabel: z.string().trim().min(1).max(32).optional(),
    serverName: z.string().trim().min(1).max(120).optional(),
    issuedAt: z.string().trim().min(1).max(64),
    timeZone: z.string().trim().min(1).max(64).optional(),
    items: z
      .array(
        z
          .object({
            qty: z.coerce.number().int().min(1).max(999),
            nameFr: z.string().trim().min(1).max(160),
            nameEn: z.string().trim().min(1).max(160),
            lineTotalCents: z.coerce.number().int().min(0).max(100_000_000),
            modifiers: z.array(printModifierSchema).max(30).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    subtotalCents: z.coerce.number().int().min(0).max(100_000_000),
    tipCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    totalCents: z.coerce.number().int().min(0).max(100_000_000),
    reprint: z.boolean().optional(),
  })
  .strict();

export type HubNonFiscalReceiptInput = z.infer<typeof hubNonFiscalReceiptSchema>;
