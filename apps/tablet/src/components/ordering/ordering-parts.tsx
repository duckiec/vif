import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  categoryChipLabel,
  elapsedSecondsSince,
  formatElapsedCompact,
  isMenuItem86,
  isMenuItemSoldOut,
  localizedName,
} from "../../features/ordering/model";
import type {
  MenuFilter,
  OrderingCategory,
  OrderingMenuItem,
  OrderingTable,
} from "../../features/ordering/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { HostButton } from "../host/primitives";
import { allergenLabel, allergenSummary, severityLabel } from "./labels";

export interface OrderingToastState {
  id: string;
  tone: "success" | "warning" | "error" | "info";
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

const TOAST_ICON: Record<
  OrderingToastState["tone"],
  | "checkmark-circle-outline"
  | "warning-outline"
  | "alert-circle-outline"
  | "information-circle-outline"
> = {
  success: "checkmark-circle-outline",
  warning: "warning-outline",
  error: "alert-circle-outline",
  info: "information-circle-outline",
};

export function OrderingToast({
  toast,
  onClose,
}: {
  toast: OrderingToastState;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const toneColor =
    toast.tone === "success"
      ? colors.moss
      : toast.tone === "warning"
        ? colors.amber
        : toast.tone === "info"
          ? colors.indigo
          : colors.red;
  const toneSoft =
    toast.tone === "success"
      ? colors.mossSoft
      : toast.tone === "warning"
        ? colors.amberSoft
        : toast.tone === "info"
          ? colors.indigoSoft
          : colors.redSoft;

  return (
    <View pointerEvents="box-none" style={styles.toastWrap}>
      <View
        accessibilityRole="alert"
        style={[styles.toast, { backgroundColor: colors.surfaceRaised, borderColor: toneColor }]}
      >
        <View style={[styles.toastIcon, { backgroundColor: toneSoft }]}>
          <Ionicons name={TOAST_ICON[toast.tone]} size={20} color={toneColor} />
        </View>
        <Text style={[typeStyle("sm", { weight: "600" }), styles.toastText, { color: colors.ink }]}>
          {toast.message}
        </Text>
        {toast.actionLabel && toast.onAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toast.actionLabel}
            onPress={toast.onAction}
            style={[styles.toastAction, { borderColor: colors.lineStrong }]}
          >
            <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.accent }]}>
              {toast.actionLabel}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ordering.close")}
          onPress={onClose}
          style={styles.toastClose}
        >
          <Ionicons name="close-outline" size={20} color={colors.ink2} />
        </Pressable>
      </View>
    </View>
  );
}

export function TablesPanel({
  tables,
  nowMs,
  emptyTitle,
  emptyBody,
  onSelectTable,
}: {
  tables: ReadonlyArray<OrderingTable>;
  nowMs: number;
  emptyTitle: string;
  emptyBody: string;
  onSelectTable: (table: OrderingTable) => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();

  if (tables.length === 0) {
    return (
      <View style={styles.tablesContent}>
        <View style={styles.tablesHeader}>
          <Text
            accessibilityRole="header"
            style={[typeStyle("2xl", { weight: "600" }), { color: colors.ink }]}
          >
            {t("ordering.tablesTitle")}
          </Text>
          <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
            {t("ordering.tablesSubtitle")}
          </Text>
        </View>
        <View
          style={[styles.emptyPanel, { backgroundColor: colors.surface, borderColor: colors.line }]}
        >
          <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
            <Ionicons name="restaurant-outline" size={28} color={colors.accent} />
          </View>
          <Text
            accessibilityRole="header"
            style={[typeStyle("lg", { weight: "600" }), styles.centerText, { color: colors.ink }]}
          >
            {emptyTitle}
          </Text>
          <Text style={[typeStyle("base"), styles.centerText, { color: colors.ink2 }]}>
            {emptyBody}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.tablesContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.tablesHeader}>
        <Text
          accessibilityRole="header"
          style={[typeStyle("2xl", { weight: "600" }), { color: colors.ink }]}
        >
          {t("ordering.tablesTitle")}
        </Text>
        <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
          {t("ordering.tablesSubtitle")}
        </Text>
      </View>
      <View style={styles.tableGrid}>
        {tables.map((table) => {
          const elapsed = formatElapsedCompact(elapsedSecondsSince(table.openedAt, nowMs));
          const coversText = t("ordering.coversCount", { count: table.covers });
          const serverText = table.serverName
            ? t("ordering.serverLabel", { name: table.serverName })
            : t("ordering.noServer");
          const primaryAllergy = table.allergies[0];
          const allergyText = primaryAllergy
            ? table.allergies.length > 1
              ? t("ordering.allergyChipMore", {
                  allergen: allergenLabel(primaryAllergy.allergen, t),
                  severity: severityLabel(primaryAllergy.severity, t),
                  count: table.allergies.length - 1,
                })
              : t("ordering.allergyChip", {
                  allergen: allergenLabel(primaryAllergy.allergen, t),
                  severity: severityLabel(primaryAllergy.severity, t),
                })
            : null;
          return (
            <Pressable
              key={table.sessionId}
              accessibilityRole="button"
              accessibilityLabel={`${t("ordering.tableLabel", { label: table.tableLabel })}, ${coversText}, ${elapsed}${allergyText ? `, ${allergyText}` : ""}`}
              onPress={() => onSelectTable(table)}
              style={({ pressed }) => [
                styles.tableCard,
                {
                  backgroundColor: pressed ? colors.accentSoft : colors.surface,
                  borderColor: pressed ? colors.accent : colors.line,
                },
              ]}
            >
              <View style={styles.tableCardTop}>
                <Text style={[typeStyle("2xl", { weight: "600" }), { color: colors.ink }]}>
                  {table.tableLabel}
                </Text>
                <View style={[styles.timerChip, { backgroundColor: colors.surfaceSunken }]}>
                  <Ionicons name="time-outline" size={14} color={colors.ink2} />
                  <Text
                    style={[
                      typeStyle("xs", { weight: "600", tabular: true }),
                      { color: colors.ink2 },
                    ]}
                  >
                    {elapsed}
                  </Text>
                </View>
              </View>
              <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                {coversText}
              </Text>
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {`${serverText} · ${table.guestName ?? t("ordering.walkIn")}`}
              </Text>
              {allergyText ? (
                <View
                  style={[
                    styles.allergyChip,
                    { backgroundColor: colors.amberSoft, borderColor: colors.amber },
                  ]}
                >
                  <Ionicons name="warning-outline" size={14} color={colors.amber} />
                  <Text
                    numberOfLines={1}
                    style={[typeStyle("xs", { weight: "600" }), styles.flex, { color: colors.ink }]}
                  >
                    {allergyText}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function OrderingHeader({
  table,
  nowMs,
  checkId,
  onBack,
  onOpenCheck,
}: {
  table: OrderingTable;
  nowMs: number;
  checkId?: string | null;
  onBack: () => void;
  onOpenCheck?: () => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const elapsed = formatElapsedCompact(elapsedSecondsSince(table.openedAt, nowMs));
  const primaryAllergy = table.allergies[0];
  const allergyText = primaryAllergy
    ? table.allergies.length > 1
      ? t("ordering.allergyChipMore", {
          allergen: allergenLabel(primaryAllergy.allergen, t),
          severity: severityLabel(primaryAllergy.severity, t),
          count: table.allergies.length - 1,
        })
      : t("ordering.allergyChip", {
          allergen: allergenLabel(primaryAllergy.allergen, t),
          severity: severityLabel(primaryAllergy.severity, t),
        })
    : null;

  return (
    <View style={[styles.orderHeader, { borderBottomColor: colors.line }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("ordering.backToTables")}
        onPress={onBack}
        style={[styles.backButton, { backgroundColor: colors.surface, borderColor: colors.line }]}
      >
        <Ionicons name="arrow-back-outline" size={22} color={colors.ink} />
      </Pressable>
      <View style={styles.orderHeaderText}>
        <Text
          accessibilityRole="header"
          style={[typeStyle("xl", { weight: "600" }), { color: colors.ink }]}
        >
          {`${t("ordering.tableLabel", { label: table.tableLabel })} · ${t("ordering.coversCount", { count: table.covers })}`}
        </Text>
        <Text numberOfLines={1} style={[typeStyle("sm"), { color: colors.ink2 }]}>
          {table.guestName ?? t("ordering.walkIn")}
        </Text>
      </View>
      <View style={[styles.timerChip, { backgroundColor: colors.surfaceSunken }]}>
        <Ionicons name="time-outline" size={16} color={colors.ink2} />
        <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
          {elapsed}
        </Text>
      </View>
      {checkId && onOpenCheck ? (
        <HostButton
          label={t("checks.open")}
          icon="receipt-outline"
          variant="secondary"
          onPress={onOpenCheck}
        />
      ) : null}
      {allergyText ? (
        <View
          accessibilityLabel={allergyText}
          style={[
            styles.headerAllergyChip,
            { backgroundColor: colors.amberSoft, borderColor: colors.amber },
          ]}
        >
          <Ionicons name="warning-outline" size={16} color={colors.amber} />
          <Text
            numberOfLines={1}
            style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}
          >
            {allergyText}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function SeatStrip({
  covers,
  extraSeats,
  selectedSeat,
  label,
  onSelectSeat,
  onAddSeat,
}: {
  covers: number;
  extraSeats: number;
  selectedSeat: number | null;
  label: string;
  onSelectSeat: (seat: number | null) => void;
  onAddSeat: () => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const seatCount = Math.max(4, covers) + extraSeats;
  const seats = Array.from({ length: seatCount }, (_, index) => index + 1);

  const chipStyle = (selected: boolean, pressed: boolean) => ({
    backgroundColor: selected
      ? pressed
        ? colors.accentPress
        : colors.accent
      : pressed
        ? colors.line
        : colors.surfaceSunken,
    borderColor: selected ? colors.accent : colors.line,
  });

  return (
    <View style={[styles.seatStrip, { borderBottomColor: colors.line }]}>
      <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>{label}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.seatRow}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ordering.seatAll")}
          accessibilityState={{ selected: selectedSeat === null }}
          onPress={() => onSelectSeat(null)}
          style={({ pressed }) => [
            styles.seatChip,
            styles.seatWide,
            chipStyle(selectedSeat === null, pressed),
          ]}
        >
          <Text
            style={[
              typeStyle("sm", { weight: "600" }),
              { color: selectedSeat === null ? colors.accentInk : colors.ink2 },
            ]}
          >
            {t("ordering.seatAll")}
          </Text>
        </Pressable>
        {seats.map((seat) => {
          const selected = selectedSeat === seat;
          return (
            <Pressable
              key={seat}
              accessibilityRole="button"
              accessibilityLabel={t("ordering.seatNumber", { seat })}
              accessibilityState={{ selected }}
              onPress={() => onSelectSeat(seat)}
              style={({ pressed }) => [styles.seatChip, chipStyle(selected, pressed)]}
            >
              <Text
                style={[
                  typeStyle("md", { weight: "600", tabular: true }),
                  { color: selected ? colors.accentInk : colors.ink2 },
                ]}
              >
                {seat}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ordering.addSeat")}
          onPress={onAddSeat}
          style={({ pressed }) => [
            styles.seatChip,
            {
              backgroundColor: pressed ? colors.line : colors.surface,
              borderColor: colors.lineStrong,
              borderStyle: "dashed",
            },
          ]}
        >
          <Ionicons name="add-outline" size={20} color={colors.ink2} />
        </Pressable>
      </ScrollView>
    </View>
  );
}

export function MenuToolbar({
  query,
  filter,
  categories,
  onQueryChange,
  onFilterChange,
}: {
  query: string;
  filter: MenuFilter;
  categories: ReadonlyArray<OrderingCategory>;
  onQueryChange: (value: string) => void;
  onFilterChange: (filter: MenuFilter) => void;
}) {
  const { t, locale } = useI18n();
  const { colors } = usePreferences();

  const filterChips: Array<{ key: string; label: string; filter: MenuFilter }> = [
    { key: "all", label: t("ordering.filterAll"), filter: { kind: "all" } },
    { key: "favorites", label: t("ordering.filterFavorites"), filter: { kind: "favorites" } },
    { key: "recents", label: t("ordering.filterRecents"), filter: { kind: "recents" } },
    ...categories.map((category) => ({
      key: category.id,
      label: categoryChipLabel(category, locale),
      filter: { kind: "category", categoryId: category.id } as MenuFilter,
    })),
  ];
  const activeKey = filter.kind === "category" ? filter.categoryId : filter.kind;

  return (
    <View style={styles.toolbar}>
      <View
        style={[styles.search, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }]}
      >
        <Ionicons name="search-outline" size={20} color={colors.ink2} />
        <TextInput
          accessibilityLabel={t("ordering.searchPlaceholder")}
          value={query}
          onChangeText={onQueryChange}
          placeholder={t("ordering.searchPlaceholder")}
          placeholderTextColor={colors.ink2}
          returnKeyType="search"
          autoCorrect={false}
          style={[styles.searchInput, typeStyle("md"), { color: colors.ink }]}
        />
        {query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ordering.clearFilters")}
            onPress={() => onQueryChange("")}
            style={styles.clearSearch}
          >
            <Ionicons name="close-circle-outline" size={20} color={colors.ink2} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {filterChips.map((chip) => {
          const selected = activeKey === chip.key;
          return (
            <Pressable
              key={chip.key}
              accessibilityRole="button"
              accessibilityLabel={chip.label}
              accessibilityState={{ selected }}
              onPress={() => onFilterChange(chip.filter)}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: selected
                    ? colors.accentSoft
                    : pressed
                      ? colors.line
                      : colors.surfaceRaised,
                  borderColor: selected ? colors.accent : colors.line,
                },
              ]}
            >
              <Text
                style={[
                  typeStyle("sm", { weight: "600" }),
                  { color: selected ? colors.ink : colors.ink2 },
                ]}
              >
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function MenuItemRow({
  item,
  favorite,
  recent,
  items86,
  onPress,
  onQuickAdd,
  onToggleFavorite,
}: {
  item: OrderingMenuItem;
  favorite: boolean;
  recent: boolean;
  items86: ReadonlySet<string>;
  onPress: () => void;
  onQuickAdd: () => void;
  onToggleFavorite: () => void;
}) {
  const { t, locale, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  const name = localizedName(item.nameFr, item.nameEn, locale);
  const description = localizedName(item.descriptionFr, item.descriptionEn, locale);
  const soldOut86 = isMenuItem86(item, items86);
  const soldOut = isMenuItemSoldOut(item, items86);
  const price = formatCurrency(item.priceCents / 100);
  const allergensText = allergenSummary(item.allergens, t);
  const aria = `${t("ordering.itemAria", { name, price, allergens: allergensText })}${
    soldOut ? `, ${t("ordering.soldOut")}` : ""
  }`;

  return (
    <View
      style={[styles.menuRow, { borderBottomColor: colors.line, backgroundColor: colors.surface }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={aria}
        onPress={onPress}
        onLongPress={onPress}
        style={({ pressed }) => [
          styles.menuRowMain,
          { opacity: soldOut ? 0.55 : pressed ? 0.82 : 1 },
        ]}
      >
        <View style={styles.menuRowTitleLine}>
          <Text
            numberOfLines={1}
            style={[typeStyle("md", { weight: "600" }), styles.flex, { color: colors.ink }]}
          >
            {name}
          </Text>
          {recent ? (
            <Ionicons
              name="time-outline"
              size={16}
              color={colors.ink2}
              accessibilityLabel={t("ordering.recentBadge")}
            />
          ) : null}
          {soldOut ? (
            <View
              style={[
                styles.soldOutBadge,
                { backgroundColor: colors.surfaceSunken, borderColor: colors.lineStrong },
              ]}
            >
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
                {soldOut86 ? t("ordering.soldOut") : t("ordering.unavailableBadge")}
              </Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[typeStyle("sm"), { color: colors.ink2 }]}>
          {description}
        </Text>
        <View style={styles.menuRowMeta}>
          <Text style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}>
            {price}
          </Text>
          <View style={styles.dotRow} accessible={false}>
            {item.allergens.slice(0, 4).map((allergen) => (
              <View key={allergen} style={[styles.dot, { backgroundColor: colors.amber }]} />
            ))}
            {item.allergens.length > 4 ? (
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {`+${item.allergens.length - 4}`}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      <View style={styles.menuRowActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={favorite ? t("ordering.favoritesRemove") : t("ordering.favoritesAdd")}
          accessibilityState={{ selected: favorite }}
          onPress={onToggleFavorite}
          style={[
            styles.rowIconButton,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
          ]}
        >
          <Ionicons
            name={favorite ? "star" : "star-outline"}
            size={20}
            color={favorite ? colors.amber : colors.ink2}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ordering.quickAdd", { name })}
          accessibilityState={{ disabled: soldOut }}
          disabled={soldOut}
          onPress={onQuickAdd}
          style={({ pressed }) => [
            styles.addButton,
            {
              backgroundColor: soldOut
                ? colors.surfaceSunken
                : pressed
                  ? colors.accentPress
                  : colors.accent,
              borderColor: soldOut ? colors.line : colors.accent,
            },
          ]}
        >
          <Ionicons name="add-outline" size={22} color={soldOut ? colors.ink2 : colors.accentInk} />
        </Pressable>
      </View>
    </View>
  );
}

export function MenuEmptyState({ onClearFilters }: { onClearFilters: () => void }) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  return (
    <View style={styles.menuEmpty}>
      <Ionicons name="search-outline" size={28} color={colors.ink2} />
      <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
        {t("ordering.noResultsTitle")}
      </Text>
      <Text style={[typeStyle("sm"), styles.centerText, { color: colors.ink2 }]}>
        {t("ordering.noResultsBody")}
      </Text>
      <HostButton
        label={t("ordering.clearFilters")}
        icon="close-circle-outline"
        variant="secondary"
        onPress={onClearFilters}
      />
    </View>
  );
}

export function CartBar({
  itemCount,
  totalCents,
  canSend,
  sending,
  sentFlash,
  onOpenCart,
  onSend,
}: {
  itemCount: number;
  totalCents: number;
  canSend: boolean;
  sending: boolean;
  sentFlash: boolean;
  onOpenCart: () => void;
  onSend: () => void;
}) {
  const { t, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  if (itemCount <= 0 && !sentFlash) {
    return null;
  }
  return (
    <View
      style={[
        styles.cartBar,
        { backgroundColor: colors.surfaceRaised, borderTopColor: colors.line },
      ]}
    >
      <View style={styles.cartBarSummary}>
        <Ionicons
          name={sentFlash && itemCount <= 0 ? "checkmark-circle-outline" : "receipt-outline"}
          size={20}
          color={sentFlash && itemCount <= 0 ? colors.moss : colors.ink2}
        />
        <Text
          numberOfLines={1}
          style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
        >
          {sentFlash && itemCount <= 0
            ? t("ordering.sentToast")
            : t("ordering.cartBarSummary", {
                count: itemCount,
                total: formatCurrency(totalCents / 100),
              })}
        </Text>
      </View>
      <View style={styles.cartBarActions}>
        <HostButton label={t("ordering.viewCart")} variant="secondary" onPress={onOpenCart} />
        <HostButton
          label={sentFlash ? t("ordering.sent") : t("ordering.sendToKitchen")}
          icon={sentFlash ? "checkmark-circle-outline" : "send-outline"}
          variant="primary"
          size="lg"
          disabled={!canSend || sending || sentFlash}
          onPress={onSend}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  centerText: {
    textAlign: "center",
  },
  toastWrap: {
    position: "absolute",
    top: spacing[6],
    left: spacing[4],
    right: spacing[4],
    zIndex: 90,
    alignItems: "center",
  },
  toast: {
    width: "100%",
    maxWidth: 440,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingLeft: spacing[4],
    paddingRight: spacing[2],
    paddingVertical: spacing[3],
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  toastIcon: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  toastText: {
    flex: 1,
  },
  toastAction: {
    minHeight: touch.minimum,
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  toastClose: {
    width: touch.minimum,
    height: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  tablesContent: {
    padding: spacing[6],
    gap: spacing[5],
  },
  tablesHeader: {
    gap: spacing[2],
  },
  tableGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  tableCard: {
    minWidth: 260,
    flexGrow: 1,
    flexBasis: 260,
    maxWidth: 420,
    minHeight: 136,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[5],
    gap: spacing[2],
  },
  tableCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  timerChip: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radii.full,
  },
  allergyChip: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  emptyPanel: {
    flexGrow: 1,
    minHeight: 280,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    padding: spacing[8],
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  orderHeader: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[4],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
  },
  backButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  orderHeaderText: {
    flex: 1,
    minWidth: 150,
    gap: 2,
  },
  headerAllergyChip: {
    minHeight: 32,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  seatStrip: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[2],
    borderBottomWidth: 1,
  },
  seatRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingVertical: spacing[1],
  },
  seatChip: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  seatWide: {
    width: "auto",
    minWidth: 64,
    paddingHorizontal: spacing[4],
  },
  toolbar: {
    gap: spacing[3],
    paddingHorizontal: spacing[6],
    paddingTop: spacing[4],
  },
  search: {
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minHeight: touch.minimum,
    paddingVertical: spacing[2],
  },
  clearSearch: {
    width: touch.minimum,
    height: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingVertical: spacing[1],
  },
  filterChip: {
    minHeight: 40,
    minWidth: touch.minimum,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  menuRow: {
    minHeight: 88,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
  },
  menuRowMain: {
    flex: 1,
    gap: spacing[1],
    paddingVertical: spacing[2],
  },
  menuRowTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  menuRowMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
    marginTop: spacing[1],
  },
  soldOutBadge: {
    paddingHorizontal: spacing[3],
    paddingVertical: 2,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  dotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[1],
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radii.full,
  },
  menuRowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  rowIconButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  addButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  menuEmpty: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[3],
    padding: spacing[8],
  },
  cartBar: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[4],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[3],
    borderTopWidth: 1,
  },
  cartBarSummary: {
    flex: 1,
    minWidth: 160,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  cartBarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
});
