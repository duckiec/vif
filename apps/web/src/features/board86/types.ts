import type {
  Item86PropagationChannel,
  Item86PropagationStatus,
  Item86Reason,
  Item86Scope,
} from "@vif/domain/board86";

export interface Board86Channel {
  channel: Item86PropagationChannel;
  status: Item86PropagationStatus;
  v1: boolean;
  attempts: number;
  lastError: string | null;
  externalRef: string | null;
  acknowledgedAt: string | null;
  updatedAt: string | null;
}

export interface Board86ActiveEntry {
  id: string;
  batchId: string;
  scope: Item86Scope;
  ingredientKey: string | null;
  ingredientNameFr: string | null;
  ingredientNameEn: string | null;
  menuItemIds: string[];
  items: Array<{
    id: string;
    nameFr: string;
    nameEn: string;
    categoryName: string;
    stationName: string | null;
    isBar: boolean;
  }>;
  reason: string;
  note: string | null;
  startedAt: string;
  actor: { id: string; name: string } | null;
  source: string;
  channels: Board86Channel[];
  /** Local optimistic entries (offline queue or hub bridge) are not cloud-confirmed yet. */
  pendingSync?: boolean;
}

export interface Board86Item {
  id: string;
  menuId: string;
  menuName: string;
  categoryId: string;
  categoryName: string;
  categoryNameEn: string | null;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  stationId: string | null;
  stationName: string | null;
  kind: string;
  isBar: boolean;
  menuAvailable: boolean;
  state: "available" | "sold_out";
  ingredientKeys: string[];
  active86: {
    batchId: string;
    scope: Item86Scope;
    ingredientKey: string | null;
    reason: string;
    note: string | null;
    startedAt: string;
  } | null;
}

export interface Board86Ingredient {
  id: string;
  key: string;
  nameFr: string;
  nameEn: string;
  itemIds: string[];
  barOnly: boolean;
  dependentItems: Array<{
    id: string;
    nameFr: string;
    nameEn: string;
    categoryName: string;
    menuName: string;
    stationName: string | null;
    priceCents: number;
  }>;
}

export interface Board86Snapshot {
  venue: {
    id: string;
    name: string;
    timezone: string;
    currency: string;
  };
  serverTime: string;
  generatedAt: string;
  channels: Item86PropagationChannel[];
  items: Board86Item[];
  ingredients: Board86Ingredient[];
  active: Board86ActiveEntry[];
  summary: {
    totalItems: number;
    availableItems: number;
    soldOutItems: number;
    activeBatches: number;
    failedChannels: number;
    pendingChannels: number;
  };
}

export type Board86AccessMode = "full" | "bar" | "none";

export type Board86Filter = "all" | "available" | "sold_out";

export interface Mark86PayloadItem {
  scope: "item";
  menuItemId: string;
  reason: Item86Reason;
  note?: string;
  clientRequestId?: string;
  source?: "cloud" | "offline" | "hub";
}

export interface Mark86PayloadIngredient {
  scope: "ingredient";
  ingredientKey: string;
  reason: Item86Reason;
  note?: string;
  clientRequestId?: string;
  source?: "cloud" | "offline" | "hub";
}

export type Mark86Payload = Mark86PayloadItem | Mark86PayloadIngredient;

export type Board86OfflineOp =
  | {
      id: string;
      kind: "mark";
      clientRequestId: string;
      scope: "item";
      menuItemId: string;
      reason: Item86Reason;
      note: string | null;
      createdAt: string;
    }
  | {
      id: string;
      kind: "mark";
      clientRequestId: string;
      scope: "ingredient";
      ingredientKey: string;
      reason: Item86Reason;
      note: string | null;
      createdAt: string;
    }
  | {
      id: string;
      kind: "restore";
      batchId: string;
      note: string | null;
      createdAt: string;
    };

export interface Board86HubMessage {
  type: "mark" | "restore";
  venueId: string;
  batchId: string;
  scope: Item86Scope;
  ingredientKey: string | null;
  menuItemIds: string[];
  ingredientNameFr?: string | null;
  ingredientNameEn?: string | null;
  items?: Array<{
    id: string;
    nameFr: string;
    nameEn: string;
    categoryName: string;
    stationName: string | null;
    isBar: boolean;
  }>;
  reason?: string;
  note?: string | null;
  startedAt?: string;
}
