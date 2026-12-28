import {
  SERVER_AUTHORITATIVE_DOMAINS,
  type ServerAuthoritativeDomain,
  SYNC_CONFLICT_RESOLUTIONS,
  SYNC_OUTBOX_STATUSES,
} from "@vif/domain";
import { z } from "zod";

/** Offline-first sync API contracts (STEP-019). */

export const syncEntrySchema = z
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

export type SyncEntryInput = z.infer<typeof syncEntrySchema>;

export const syncPushSchema = z
  .object({
    deviceId: z.string().trim().min(1).max(128).optional(),
    entries: z.array(syncEntrySchema).min(1).max(100),
  })
  .strict();

export type SyncPushInput = z.infer<typeof syncPushSchema>;

export const syncConflictQuerySchema = z
  .object({
    status: z.enum(["open", "resolved", "all"]).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

export type SyncConflictQuery = z.infer<typeof syncConflictQuerySchema>;

export const syncOutboxQuerySchema = z
  .object({
    status: z.enum(SYNC_OUTBOX_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

export type SyncOutboxQuery = z.infer<typeof syncOutboxQuerySchema>;

export const resolveSyncConflictSchema = z
  .object({
    resolution: z.enum(SYNC_CONFLICT_RESOLUTIONS),
    note: z.string().trim().max(280).optional(),
  })
  .strict();

export type ResolveSyncConflictInput = z.infer<typeof resolveSyncConflictSchema>;

export const syncRetrySchema = z
  .object({
    outboxId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export type SyncRetryInput = z.infer<typeof syncRetrySchema>;

export const syncProcessSchema = z
  .object({
    limit: z.number().int().min(1).max(100).optional(),
    /** Deterministic clock for tests/chaos harnesses; defaults to server now. */
    now: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export type SyncProcessInput = z.infer<typeof syncProcessSchema>;

export type SyncPushItemStatus =
  "applied" | "duplicate" | "conflict" | "rejected" | "blocked" | "failed" | "dlq";

export interface SyncPushFieldError {
  field: string;
  code: string;
  message: string;
}

export interface SyncPushItemResult {
  idempotencyKey: string;
  status: SyncPushItemStatus;
  code: string | null;
  detail: string | null;
  domain: ServerAuthoritativeDomain | null;
  conflictId: string | null;
  duplicate: boolean;
  attempts: number | null;
  nextAttemptAt: string | null;
  retryable: boolean;
  result: Record<string, unknown> | null;
  errors: SyncPushFieldError[] | null;
}

export interface SyncStatusDto {
  venueId: string;
  serverTime: string;
  state: "online" | "syncing" | "offline" | "conflict";
  lastSyncAt: string | null;
  pendingCount: number;
  failedCount: number;
  dlqCount: number;
  openConflicts: number;
  counts: Record<string, number>;
  capabilities: {
    offlineQueue: ReadonlyArray<string>;
    serverAuthoritative: ReadonlyArray<ServerAuthoritativeDomain>;
    blockedOffline: ReadonlyArray<ServerAuthoritativeDomain>;
  };
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export interface SyncConflictDto {
  id: string;
  venueId: string;
  entity: string;
  entityId: string | null;
  aggregateType: string | null;
  idempotencyKey: string | null;
  localValue: Record<string, unknown>;
  remoteValue: Record<string, unknown>;
  details: Record<string, unknown>;
  resolution: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  open: boolean;
}

export interface SyncConflictListDto {
  venueId: string;
  conflicts: SyncConflictDto[];
  openCount: number;
}

export interface SyncOutboxDto {
  id: string;
  venueId: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  payloadHash: string;
  idempotencyKey: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  origin: string;
  deviceId: string | null;
  response: Record<string, unknown> | null;
  nextAttemptAt: string | null;
  syncedAt: string | null;
  deadLetteredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncPushResponseDto {
  venueId: string;
  serverTime: string;
  results: SyncPushItemResult[];
  pendingCount: number;
  openConflicts: number;
}

export interface SyncProcessItemResult {
  id: string;
  idempotencyKey: string;
  status: "synced" | "failed" | "dlq" | "skipped";
  attempts: number;
  nextAttemptAt: string | null;
  error: string | null;
}

export interface SyncProcessResponseDto {
  venueId: string;
  processed: number;
  results: SyncProcessItemResult[];
  status: SyncStatusDto;
}

export const SERVER_AUTHORITATIVE_LIST: ReadonlyArray<ServerAuthoritativeDomain> =
  SERVER_AUTHORITATIVE_DOMAINS;
