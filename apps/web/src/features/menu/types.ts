export type MenuStatus = "draft" | "published" | "archived";
export type MenuKind = "food" | "cocktail" | "wine" | "beer_na" | "other";
export type MenuTaxClass = "prepared_food" | "beverage" | "alcohol" | "retail";
export type MenuDaypart = "brunch" | "lunch" | "dinner" | "late_night";
export type MenuChannel = "dine_in" | "qr" | "takeout" | "delivery";

export interface MenuVenue {
  id: string;
  name: string;
  slug: string | null;
  address: string | null;
  timezone: string;
  currency: string;
}

export interface MenuSummary {
  id: string;
  venueId: string;
  name: string;
  locale: string;
  version: number;
  status: MenuStatus | string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  categories: number;
  items: number;
  archivedItems: number;
}

export interface MenuListResponse {
  venue: MenuVenue;
  menus: MenuSummary[];
}

export interface MenuImage {
  url: string;
  altFr?: string;
  altEn?: string;
  bytes?: number;
  width?: number;
  height?: number;
}

export interface MenuModifierOption {
  id: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
  allergens: string[];
  sortOrder: number;
}

export interface MenuModifierGroup {
  id: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  sortOrder: number;
  options: MenuModifierOption[];
}

export interface MenuItem {
  id: string;
  categoryId: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceCents: number;
  costCents: number;
  taxClass: string;
  allergens: string[];
  dietary: string[];
  available: boolean;
  stationId: string | null;
  stationName: string | null;
  dayparts: string[];
  channels: string[];
  channelPrices: Record<string, number>;
  image: MenuImage | null;
  kind: string;
  archived: boolean;
  deletedAt: string | null;
  sortOrder: number;
  metadata: Record<string, unknown>;
  marginCents: number;
  foodCostBps: number;
  modifierGroups: MenuModifierGroup[];
}

export interface MenuCategory {
  id: string;
  menuId: string;
  name: string;
  nameEn: string | null;
  sortOrder: number;
  items: MenuItem[];
}

export interface MenuValidationIssue {
  field: string;
  code: string;
  message: string;
  itemId?: string;
  categoryId?: string;
}

export interface MenuTree {
  id: string;
  venueId: string;
  name: string;
  locale: string;
  version: number;
  status: MenuStatus | string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  categories: MenuCategory[];
  stations: Array<{ id: string; name: string; sortOrder: number }>;
  summary: {
    categories: number;
    items: number;
    archivedItems: number;
    foodItems: number;
  };
  validation: {
    ready: boolean;
    issues: MenuValidationIssue[];
  };
}

export interface AllergenMatrixRow {
  itemId: string;
  nameFr: string;
  nameEn: string;
  categoryNameFr: string;
  categoryNameEn: string;
  marks: Record<string, boolean>;
  varies: boolean;
  custom: string[];
  hasAllergenData: boolean;
}

export interface AllergenMatrix {
  allergens: string[];
  rows: AllergenMatrixRow[];
  variesCount: number;
  missingDataIds: string[];
}

export interface PublicMenuModifierGroup {
  id: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  options: Array<{
    id: string;
    nameFr: string;
    nameEn: string;
    priceDeltaCents: number;
    allergens: string[];
  }>;
}

export interface PublicMenuItem {
  id: string;
  categoryId: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceCents: number;
  basePriceCents: number;
  available: boolean;
  soldOut: boolean;
  allergens: string[];
  dietary: string[];
  image: MenuImage | null;
  kind: string;
  metadata: Record<string, unknown>;
  modifierGroups: PublicMenuModifierGroup[];
}

export interface PublicMenuCategory {
  id: string;
  name: string;
  nameEn: string | null;
  sortOrder: number;
  items: PublicMenuItem[];
}

export interface PublicMenu {
  id: string;
  name: string;
  locale: string;
  version: number;
  publishedAt: string | null;
  categories: PublicMenuCategory[];
}

export interface PublicMenuResponse {
  venue: MenuVenue;
  generatedAt: string;
  locale: string;
  channel: string;
  menus: PublicMenu[];
  allergenMatrix: AllergenMatrix;
}
