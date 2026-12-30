import { z } from "zod";

export const lightspeedConnectSchema = z
  .object({
    authorizationCode: z.string().trim().min(1).max(512).optional(),
    redirectUri: z.string().trim().url().max(512).optional(),
    scopes: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  })
  .strict();

export const lightspeedSyncSchema = z
  .object({
    scopes: z
      .array(z.enum(["menu", "tables", "sales", "jobs"]))
      .min(1)
      .max(4)
      .optional(),
    date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD.")
      .optional(),
    menuId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const lightspeedRetrySchema = z
  .object({
    jobId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const lightspeedWebhookSchema = z
  .object({
    id: z.string().trim().min(1).max(160),
    type: z.string().trim().min(1).max(120),
    venueId: z.string().trim().min(1).max(128),
    createdAt: z.string().trim().min(1).max(64).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type LightspeedConnectInput = z.infer<typeof lightspeedConnectSchema>;
export type LightspeedSyncInput = z.infer<typeof lightspeedSyncSchema>;
export type LightspeedRetryInput = z.infer<typeof lightspeedRetrySchema>;
export type LightspeedWebhookInput = z.infer<typeof lightspeedWebhookSchema>;

export type LightspeedSyncScope = "menu" | "tables" | "sales" | "jobs";
export type LightspeedJobType =
  "menu_sync" | "tables_sync" | "order_inject" | "check_sync" | "sales_readback";

export interface LightspeedUnmatchedItemDto {
  itemId: string;
  nameFr: string;
  nameEn: string;
  categoryId: string;
  categoryName: string;
  reason: string;
}

export interface LightspeedJobDto {
  id: string;
  jobType: string;
  status: string;
  aggregateType: string;
  aggregateId: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  externalRef: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface LightspeedReconciliationDto {
  id: string;
  businessDate: string;
  status: "matched" | "discrepancy";
  localNetCents: number;
  remoteNetCents: number;
  localTaxCents: number;
  remoteTaxCents: number;
  localTipsCents: number;
  remoteTipsCents: number;
  localTotalCents: number;
  remoteTotalCents: number;
  varianceBps: number;
  toleranceBps: number;
  discrepancies: Array<Record<string, unknown>>;
  readbackAt: string;
}

export interface LightspeedLastMenuSyncDto {
  jobId: string;
  status: string;
  syncedAt: string | null;
  menuId: string | null;
  version: number | null;
  totalCategories: number;
  mappedCategories: number;
  totalItems: number;
  mappedItems: number;
  totalModifierGroups: number;
  mappedModifierGroups: number;
  totalModifierOptions: number;
  mappedModifierOptions: number;
  unmatchedItems: LightspeedUnmatchedItemDto[];
}

export interface LightspeedStatusDto {
  venueId: string;
  provider: "lightspeed";
  mode: "sandbox";
  state: "disconnected" | "connected" | "warning" | "reauth_required";
  connected: boolean;
  reauthRequired: boolean;
  serverTime: string;
  connection: {
    id: string;
    status: string;
    lastSyncAt: string | null;
    updatedAt: string | null;
    credentialsConfigured: boolean;
  } | null;
  token: {
    expiresAt: string | null;
    refreshedAt: string | null;
    revokedAt: string | null;
    hasRefreshToken: boolean;
  } | null;
  lastSyncAt: string | null;
  lastError: string | null;
  counts: {
    pending: number;
    processing: number;
    succeeded: number;
    failed: number;
    dlq: number;
  };
  jobs: LightspeedJobDto[];
  errors: LightspeedJobDto[];
  mappings: Record<string, number>;
  tableMapping: {
    mappedTables: number;
    totalTables: number;
  };
  lastMenuSync: LightspeedLastMenuSyncDto | null;
  salesReconciliation: LightspeedReconciliationDto | null;
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}
