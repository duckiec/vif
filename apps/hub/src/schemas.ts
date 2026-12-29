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
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();
