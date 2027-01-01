import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  groupCartLines,
  localizedName,
  menuItemById,
  modifiersForSelection,
  sortModifierGroups,
  substitutesForItem,
  toggleModifierOption,
  validateModifierSelectionForItem,
} from "../../features/ordering/model";
import type {
  AllergenAcknowledgement,
  OrderCourse,
  OrderingAllergenConflict,
  OrderingCartLine,
  OrderingLineIssue,
  OrderingMenuItem,
  OrderingQueuedSend,
  OrderingSnapshot,
  OrderingTable,
} from "../../features/ordering/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { FieldLabel, HostButton, HostSheet, InlineNotice } from "../host/primitives";
import {
  allergenLabel,
  allergenSummary,
  courseLabel,
  modifierGroupHint,
  severityLabel,
} from "./labels";

const COURSES: ReadonlyArray<OrderCourse> = ["starter", "main", "dessert", "drink"];

export interface PendingLineConfig {
  item: OrderingMenuItem;
  selectedOptionIds: string[];
  seat: number | null;
  course: OrderCourse;
  qty: number;
  notes: string;
  held: boolean;
  lineId?: string;
  allergenAcknowledgement: AllergenAcknowledgement | null;
}

export interface AllergenPendingState {
  config: PendingLineConfig;
  conflicts: OrderingAllergenConflict[];
  returnTo: "item" | "cart" | "none";
}

function pendingFailureReason(code: string, t: ReturnType<typeof useI18n>["t"]): string {
  if (code === "item_86" || code === "item_unavailable" || code === "item_missing") {
    return t("ordering.soldOutSendBlocked");
  }
  if (code === "allergen_confirmation_required") {
    return t("ordering.allergenSendBlocked");
  }
  if (code === "manager_approval_required" || code === "approval_invalid") {
    return t("ordering.approvalSendBlocked");
  }
  return t("ordering.sendError");
}

export function ModifierSheet({
  item,
  config,
  soldOut,
  onClose,
  onRequestAdd,
}: {
  item: OrderingMenuItem;
  config: PendingLineConfig;
  soldOut: boolean;
  onClose: () => void;
  onRequestAdd: (next: PendingLineConfig) => void;
}) {
  const { t, locale, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>(config.selectedOptionIds);
  const [qty, setQty] = useState(config.qty);
  const [notes, setNotes] = useState(config.notes);
  const [course, setCourse] = useState<OrderCourse>(config.course);

  const validation = validateModifierSelectionForItem(item, selectedOptionIds);
  const modifiers = modifiersForSelection(item, selectedOptionIds);
  const delta = modifiers.reduce((sum, modifier) => sum + modifier.priceDeltaCents, 0);
  const unitPriceCents = item.priceCents + delta;
  const totalCents = unitPriceCents * qty;
  const groups = sortModifierGroups(item.modifierGroups);
  const seatLabel =
    config.seat === null
      ? t("ordering.seatShared")
      : t("ordering.seatNumber", { seat: config.seat });
  const canAdd = validation.valid && !soldOut;
  const editing = Boolean(config.lineId);

  const appendNote = (chip: string): void => {
    setNotes((current) => {
      const trimmed = current.trim();
      if (!trimmed) {
        return chip.slice(0, 120);
      }
      if (trimmed.includes(chip)) {
        return current;
      }
      return `${trimmed}, ${chip}`.slice(0, 120);
    });
  };

  return (
    <HostSheet
      title={localizedName(item.nameFr, item.nameEn, locale)}
      width={560}
      footer={
        <View style={styles.footerRow}>
          <View style={styles.footerTotal}>
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
              {`${seatLabel} · ${formatCurrency(item.priceCents / 100)}`}
            </Text>
            <Text
              style={[typeStyle("xl", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(totalCents / 100)}
            </Text>
          </View>
          <HostButton label={t("ordering.close")} variant="secondary" onPress={onClose} />
          <View style={styles.footerActions}>
            <HostButton
              label={editing ? t("ordering.saveLine") : t("ordering.addToOrder")}
              icon="add-circle-outline"
              variant="primary"
              size="lg"
              disabled={!canAdd}
              onPress={() => {
                onRequestAdd({
                  item,
                  selectedOptionIds,
                  seat: config.seat,
                  course,
                  qty,
                  notes,
                  held: config.held,
                  ...(config.lineId ? { lineId: config.lineId } : {}),
                  allergenAcknowledgement: config.allergenAcknowledgement,
                });
              }}
            />
          </View>
        </View>
      }
    >
      <View style={styles.itemHeader}>
        <View style={styles.itemHeaderText}>
          <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
            {localizedName(item.descriptionFr, item.descriptionEn, locale)}
          </Text>
          <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink2 }]}>
            {`${seatLabel} · ${formatCurrency(item.priceCents / 100)}`}
          </Text>
          {item.allergens.length > 0 ? (
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
              {allergenSummary(item.allergens, t)}
            </Text>
          ) : null}
        </View>
        <View
          accessibilityLabel={t("ordering.quantity")}
          style={[
            styles.stepper,
            { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ordering.decreaseQty")}
            accessibilityState={{ disabled: qty <= 1 }}
            disabled={qty <= 1}
            onPress={() => setQty((current) => Math.max(1, current - 1))}
            style={styles.stepperButton}
          >
            <Ionicons name="remove-outline" size={20} color={colors.ink} />
          </Pressable>
          <Text
            style={[
              typeStyle("lg", { weight: "600", tabular: true }),
              styles.stepperValue,
              { color: colors.ink },
            ]}
          >
            {qty}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ordering.increaseQty")}
            accessibilityState={{ disabled: qty >= 20 }}
            disabled={qty >= 20}
            onPress={() => setQty((current) => Math.min(20, current + 1))}
            style={styles.stepperButton}
          >
            <Ionicons name="add-outline" size={20} color={colors.ink} />
          </Pressable>
        </View>
      </View>

      {soldOut ? <InlineNotice message={t("ordering.itemSheetSoldOut")} tone="warning" /> : null}

      <View style={styles.courseBlock}>
        <FieldLabel>{t("ordering.courseSelector")}</FieldLabel>
        <View style={styles.courseRow} accessibilityLabel={t("ordering.courseSelector")}>
          {COURSES.map((value) => {
            const selected = value === course;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={courseLabel(value, t)}
                accessibilityState={{ selected }}
                onPress={() => setCourse(value)}
                style={({ pressed }) => [
                  styles.courseChip,
                  {
                    backgroundColor: selected
                      ? pressed
                        ? colors.accentPress
                        : colors.accent
                      : pressed
                        ? colors.line
                        : colors.surfaceSunken,
                    borderColor: selected ? colors.accent : colors.line,
                  },
                ]}
              >
                <Text
                  style={[
                    typeStyle("sm", { weight: "600" }),
                    { color: selected ? colors.accentInk : colors.ink2 },
                  ]}
                >
                  {courseLabel(value, t)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {groups.length > 0 ? (
        <View style={styles.groups} accessibilityLabel={t("ordering.modifiersAria")}>
          {groups.map((group) => {
            const state = validation.groups[group.id];
            const groupName = localizedName(group.nameFr, group.nameEn, locale);
            const atMax = group.max !== null && state !== undefined && state.count >= group.max;
            return (
              <View key={group.id} style={styles.group}>
                <View style={styles.groupHeader}>
                  <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
                    {groupName}
                  </Text>
                  <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
                    {modifierGroupHint(group, t)}
                  </Text>
                </View>
                {group.options.map((option) => {
                  const optionName = localizedName(option.nameFr, option.nameEn, locale);
                  const selected = selectedOptionIds.includes(option.id);
                  const disabled = !selected && atMax;
                  const radio = group.max === 1;
                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole={radio ? "radio" : "checkbox"}
                      accessibilityLabel={optionName}
                      accessibilityState={{ checked: selected, disabled }}
                      disabled={disabled}
                      onPress={() =>
                        setSelectedOptionIds((current) =>
                          toggleModifierOption(item, current, group.id, option.id),
                        )
                      }
                      style={({ pressed }) => [
                        styles.optionRow,
                        {
                          backgroundColor: selected
                            ? colors.accentSoft
                            : pressed
                              ? colors.surfaceSunken
                              : colors.surfaceSunken,
                          borderColor: selected ? colors.accent : colors.line,
                          opacity: disabled ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          radio
                            ? selected
                              ? "radio-button-on"
                              : "radio-button-off"
                            : selected
                              ? "checkbox"
                              : "square-outline"
                        }
                        size={22}
                        color={selected ? colors.accent : colors.ink2}
                      />
                      <View style={styles.optionText}>
                        <Text style={[typeStyle("md"), { color: colors.ink }]}>{optionName}</Text>
                        {option.allergens.length > 0 ? (
                          <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                            {allergenSummary(option.allergens, t)}
                          </Text>
                        ) : null}
                      </View>
                      {option.priceDeltaCents > 0 ? (
                        <Text
                          style={[
                            typeStyle("sm", { weight: "600", tabular: true }),
                            { color: colors.ink2 },
                          ]}
                        >
                          {t("ordering.priceDelta", {
                            price: formatCurrency(option.priceDeltaCents / 100),
                          })}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
                {state?.issue ? (
                  <Text
                    accessibilityRole="alert"
                    style={[typeStyle("xs", { weight: "600" }), { color: colors.red }]}
                  >
                    {state.issue === "required"
                      ? t("ordering.modifierErrorRequired")
                      : state.issue === "max"
                        ? t("ordering.modifierErrorMax", { max: group.max ?? 0 })
                        : t("ordering.modifierErrorMin", { min: state.min })}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.notesBlock}>
        <FieldLabel>{t("ordering.notesLabel")}</FieldLabel>
        <TextInput
          accessibilityLabel={t("ordering.notesLabel")}
          value={notes}
          onChangeText={(value) => setNotes(value.slice(0, 120))}
          placeholder={t("ordering.notesPlaceholder")}
          placeholderTextColor={colors.ink2}
          multiline
          numberOfLines={2}
          maxLength={120}
          style={[
            styles.notesInput,
            typeStyle("md"),
            {
              color: colors.ink,
              backgroundColor: colors.surfaceSunken,
              borderColor: colors.lineStrong,
            },
          ]}
        />
        <View style={styles.noteChips}>
          {[t("ordering.noteNoOnion"), t("ordering.noteWellDone"), t("ordering.noteAllergy")].map(
            (chip) => (
              <Pressable
                key={chip}
                accessibilityRole="button"
                accessibilityLabel={chip}
                onPress={() => appendNote(chip)}
                style={[
                  styles.noteChip,
                  { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                ]}
              >
                <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
                  {chip}
                </Text>
              </Pressable>
            ),
          )}
        </View>
      </View>
    </HostSheet>
  );
}

export function AllergenWarningSheet({
  itemName,
  conflicts,
  verifying,
  errorMessage,
  onChooseElse,
  onConfirm,
}: {
  itemName: string;
  conflicts: ReadonlyArray<OrderingAllergenConflict>;
  verifying: boolean;
  errorMessage: string | null;
  onChooseElse: () => void;
  onConfirm: (pin: string | null) => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const [confirmed, setConfirmed] = useState(false);
  const [pin, setPin] = useState("");
  const needsManagerApproval = conflicts.some((conflict) => conflict.severity === "severe");
  const canConfirm = confirmed && (!needsManagerApproval || pin.length === 6) && !verifying;

  return (
    <HostSheet
      title={t("ordering.allergenTitle")}
      width={520}
      footer={
        <View style={styles.footerActions}>
          <HostButton
            label={t("ordering.chooseElse")}
            variant="secondary"
            onPress={onChooseElse}
            disabled={verifying}
          />
          <HostButton
            label={verifying ? t("ordering.verifyingPin") : t("ordering.addAnyway")}
            icon="alert-circle-outline"
            variant="primary"
            size="lg"
            disabled={!canConfirm}
            onPress={() => onConfirm(needsManagerApproval ? pin : null)}
          />
        </View>
      }
    >
      <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>{itemName}</Text>
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{t("ordering.allergenBody")}</Text>

      <View style={styles.conflictList}>
        {conflicts.map((conflict) => (
          <View
            key={`${conflict.allergen}:${conflict.guestId ?? ""}`}
            style={[
              styles.conflictRow,
              { backgroundColor: colors.amberSoft, borderColor: colors.amber },
            ]}
          >
            <Ionicons name="warning-outline" size={20} color={colors.amber} />
            <Text
              style={[
                typeStyle("sm", { weight: "600" }),
                styles.conflictText,
                { color: colors.ink },
              ]}
            >
              {t("ordering.allergenRow", {
                allergen: allergenLabel(conflict.allergen, t),
                severity: severityLabel(conflict.severity, t),
                guest: conflict.guestName ?? t("ordering.allergenGuestFallback"),
              })}
            </Text>
          </View>
        ))}
      </View>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={t("ordering.confirmWithGuest")}
        accessibilityState={{ checked: confirmed }}
        onPress={() => setConfirmed((current) => !current)}
        style={[
          styles.checkboxRow,
          { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
        ]}
      >
        <Ionicons
          name={confirmed ? "checkbox" : "square-outline"}
          size={24}
          color={confirmed ? colors.accent : colors.ink2}
        />
        <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
          {t("ordering.confirmWithGuest")}
        </Text>
      </Pressable>

      {needsManagerApproval ? (
        <View style={styles.pinBlock}>
          <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.red }]}>
            {t("ordering.pinRequiredForSevere")}
          </Text>
          <FieldLabel>{t("ordering.managerPinLabel")}</FieldLabel>
          <TextInput
            accessibilityLabel={t("ordering.managerPinLabel")}
            value={pin}
            onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder={t("ordering.managerPinPlaceholder")}
            placeholderTextColor={colors.ink2}
            style={[
              styles.pinInput,
              typeStyle("xl", { weight: "600", tabular: true }),
              {
                color: colors.ink,
                backgroundColor: colors.surfaceSunken,
                borderColor: colors.lineStrong,
              },
            ]}
          />
        </View>
      ) : null}

      {errorMessage ? <InlineNotice message={errorMessage} tone="error" /> : null}
    </HostSheet>
  );
}

export function SubstitutesSheet({
  item,
  snapshot,
  table,
  onClose,
  onSelectSubstitute,
}: {
  item: OrderingMenuItem;
  snapshot: OrderingSnapshot;
  table: OrderingTable;
  onClose: () => void;
  onSelectSubstitute: (substitute: OrderingMenuItem) => void;
}) {
  const { t, locale, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  const substitutes = substitutesForItem(item, snapshot, table);

  return (
    <HostSheet
      title={t("ordering.soldOutTitle")}
      width={480}
      footer={<HostButton label={t("ordering.close")} variant="secondary" onPress={onClose} />}
    >
      <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
        {localizedName(item.nameFr, item.nameEn, locale)}
      </Text>
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{t("ordering.soldOutBody")}</Text>
      {substitutes.length === 0 ? (
        <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("ordering.noSubstitutes")}</Text>
      ) : (
        <View style={styles.substituteList}>
          {substitutes.map((substitute) => {
            const name = localizedName(substitute.nameFr, substitute.nameEn, locale);
            return (
              <Pressable
                key={substitute.id}
                accessibilityRole="button"
                accessibilityLabel={t("ordering.substituteOffer", { name })}
                onPress={() => onSelectSubstitute(substitute)}
                style={({ pressed }) => [
                  styles.substituteRow,
                  {
                    backgroundColor: pressed ? colors.accentSoft : colors.surfaceSunken,
                    borderColor: colors.line,
                  },
                ]}
              >
                <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
                  {name}
                </Text>
                <Text
                  style={[
                    typeStyle("sm", { weight: "600", tabular: true }),
                    { color: colors.ink2 },
                  ]}
                >
                  {formatCurrency(substitute.priceCents / 100)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </HostSheet>
  );
}

function CartLineRow({
  line,
  issue,
  snapshot,
  table,
  onEdit,
  onToggleHeld,
  onRemove,
  onResolveAllergen,
  onOpenSubstitute,
}: {
  line: OrderingCartLine;
  issue: OrderingLineIssue | undefined;
  snapshot: OrderingSnapshot;
  table: OrderingTable;
  onEdit: () => void;
  onToggleHeld: () => void;
  onRemove: () => void;
  onResolveAllergen: (issue: OrderingLineIssue) => void;
  onOpenSubstitute: (substitute: OrderingMenuItem) => void;
}) {
  const { t, locale, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  const itemName = localizedName(line.nameFr, line.nameEn, locale);
  const item = menuItemById(snapshot, line.menuItemId);
  const substitutes =
    issue && (issue.code === "item_86" || issue.code === "item_unavailable") && item
      ? substitutesForItem(item, snapshot, table)
      : [];
  const modifierNames = line.modifiers.map(
    (modifier) =>
      `${localizedName(modifier.nameFr, modifier.nameEn, locale)}${
        modifier.priceDeltaCents > 0
          ? ` (${t("ordering.priceDelta", { price: formatCurrency(modifier.priceDeltaCents / 100) })})`
          : ""
      }`,
  );

  return (
    <View style={[styles.cartLine, { borderTopColor: colors.line }]}>
      <View style={styles.cartLineHeader}>
        <View style={[styles.qtyBadge, { backgroundColor: colors.surfaceSunken }]}>
          <Text style={[typeStyle("xs", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
            {t("ordering.qtyTimes", { qty: line.qty })}
          </Text>
        </View>
        <View style={styles.cartLineText}>
          <View style={styles.cartLineNameRow}>
            <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
              {itemName}
            </Text>
            {line.held ? (
              <View style={[styles.heldBadge, { backgroundColor: colors.amberSoft }]}>
                <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.amber }]}>
                  {t("ordering.heldBadge")}
                </Text>
              </View>
            ) : null}
          </View>
          {modifierNames.length > 0 ? (
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {modifierNames.join(", ")}
            </Text>
          ) : null}
          {line.notes.trim().length > 0 ? (
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("ordering.noteLine", { note: line.notes })}
            </Text>
          ) : null}
        </View>
        <Text style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}>
          {formatCurrency((line.unitPriceCents * line.qty) / 100)}
        </Text>
      </View>

      <View style={styles.cartLineActions}>
        <HostButton
          label={line.held ? t("ordering.fireLine") : t("ordering.holdLine")}
          icon={line.held ? "play-outline" : "pause-outline"}
          size="sm"
          variant="ghost"
          onPress={onToggleHeld}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ordering.editLine", { name: itemName })}
          onPress={onEdit}
          style={[
            styles.iconButton,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
          ]}
        >
          <Ionicons name="create-outline" size={18} color={colors.ink} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ordering.voidLine", { name: itemName })}
          onPress={onRemove}
          style={[
            styles.iconButton,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
          ]}
        >
          <Ionicons name="trash-outline" size={18} color={colors.red} />
        </Pressable>
      </View>

      {issue ? (
        <View style={styles.issueBlock}>
          <InlineNotice
            message={
              issue.code === "item_86"
                ? t("ordering.lineSoldOut")
                : issue.code === "item_unavailable"
                  ? t("ordering.lineUnavailable")
                  : issue.code === "item_missing"
                    ? t("ordering.lineMissing")
                    : issue.code === "manager_approval_required"
                      ? t("ordering.lineApproval")
                      : t("ordering.lineAllergen")
            }
            tone={issue.code === "item_missing" ? "error" : "warning"}
          />
          {issue.code === "allergen_confirmation_required" ||
          issue.code === "manager_approval_required" ? (
            <HostButton
              label={t("ordering.resolveAllergen")}
              icon="shield-checkmark-outline"
              size="sm"
              variant="secondary"
              onPress={() => onResolveAllergen(issue)}
            />
          ) : null}
          {substitutes.length > 0 ? (
            <View style={styles.substituteChips}>
              {substitutes.map((substitute) => {
                const name = localizedName(substitute.nameFr, substitute.nameEn, locale);
                return (
                  <Pressable
                    key={substitute.id}
                    accessibilityRole="button"
                    accessibilityLabel={t("ordering.substituteOffer", { name })}
                    onPress={() => onOpenSubstitute(substitute)}
                    style={[
                      styles.substituteChip,
                      { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                    ]}
                  >
                    <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                      {t("ordering.substituteOffer", { name })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function CartSheet({
  snapshot,
  table,
  lines,
  issues,
  queued,
  canSend,
  sending,
  sentFlash,
  onClose,
  onEditLine,
  onToggleHeld,
  onRemoveLine,
  onResolveAllergen,
  onOpenSubstitute,
  onSend,
  onCancelQueued,
  onRetryQueued,
}: {
  snapshot: OrderingSnapshot;
  table: OrderingTable;
  lines: ReadonlyArray<OrderingCartLine>;
  issues: ReadonlyMap<string, OrderingLineIssue>;
  queued: ReadonlyArray<OrderingQueuedSend>;
  canSend: boolean;
  sending: boolean;
  sentFlash: boolean;
  onClose: () => void;
  onEditLine: (line: OrderingCartLine) => void;
  onToggleHeld: (line: OrderingCartLine) => void;
  onRemoveLine: (line: OrderingCartLine) => void;
  onResolveAllergen: (line: OrderingCartLine, issue: OrderingLineIssue) => void;
  onOpenSubstitute: (item: OrderingMenuItem) => void;
  onSend: () => void;
  onCancelQueued: (entry: OrderingQueuedSend) => void;
  onRetryQueued: () => void;
}) {
  const { t, locale, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  const grouped = groupCartLines(lines);
  const hasFailedQueued = queued.some(
    (entry) => entry.lastError !== null && entry.lastError !== "network",
  );

  return (
    <HostSheet
      title={t("ordering.cartTitle")}
      width={600}
      footer={
        <View style={styles.footerActions}>
          <HostButton
            label={t("ordering.keep")}
            variant="secondary"
            disabled={sending}
            onPress={onClose}
          />
          <HostButton
            label={sentFlash ? t("ordering.sent") : t("ordering.sendToKitchen")}
            icon={sentFlash ? "checkmark-circle-outline" : "send-outline"}
            variant="primary"
            size="lg"
            disabled={!canSend || sending || sentFlash}
            onPress={onSend}
          />
        </View>
      }
    >
      <Text testID="ordering-allergen-disclaimer" style={[typeStyle("xs"), { color: colors.ink2 }]}>
        {t("ordering.allergenDisclaimer")}
      </Text>
      {lines.length === 0 && queued.length === 0 ? (
        <Text style={[typeStyle("md"), { color: colors.ink2 }]}>{t("ordering.cartEmpty")}</Text>
      ) : null}

      {queued.length > 0 ? (
        <View style={styles.queuedBlock}>
          <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
            {t("ordering.pendingTitle")}
          </Text>
          {queued.map((entry) => (
            <View
              key={entry.idempotencyKey}
              style={[
                styles.queuedCard,
                { backgroundColor: colors.amberSoft, borderColor: colors.amber },
              ]}
            >
              <View style={styles.queuedHeader}>
                <Ionicons name="time-outline" size={18} color={colors.amber} />
                <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                  {t("ordering.tableLabel", { label: entry.tableLabel })}
                </Text>
                <View style={styles.flexSpacer} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("ordering.pendingCancel")}
                  onPress={() => onCancelQueued(entry)}
                  style={[
                    styles.iconButton,
                    { backgroundColor: colors.surface, borderColor: colors.amber },
                  ]}
                >
                  <Ionicons name="close-outline" size={18} color={colors.ink} />
                </Pressable>
              </View>
              {entry.lines.map((line) => (
                <View key={line.id} style={styles.queuedLine}>
                  <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                    {`${t("ordering.qtyTimes", { qty: line.qty })} ${localizedName(line.nameFr, line.nameEn, locale)}`}
                  </Text>
                  <Text style={[typeStyle("sm", { tabular: true }), { color: colors.ink2 }]}>
                    {formatCurrency((line.unitPriceCents * line.qty) / 100)}
                  </Text>
                </View>
              ))}
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {entry.lastError && entry.lastError !== "network"
                  ? t("ordering.pendingFailed", {
                      reason: pendingFailureReason(entry.lastError, t),
                    })
                  : t("ordering.pendingStatus")}
              </Text>
            </View>
          ))}
          {hasFailedQueued ? (
            <HostButton
              label={t("ordering.pendingRetry")}
              icon="refresh-outline"
              size="sm"
              variant="secondary"
              onPress={onRetryQueued}
            />
          ) : null}
        </View>
      ) : null}

      {grouped.map((courseGroup) => (
        <View key={courseGroup.course} style={styles.courseGroup}>
          <Text
            accessibilityRole="header"
            style={[typeStyle("sm", { weight: "600" }), { color: colors.ink2 }]}
          >
            {courseLabel(courseGroup.course, t)}
          </Text>
          {courseGroup.seats.map((seatGroup) => (
            <View key={seatGroup.seat ?? "shared"} style={styles.seatGroup}>
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
                {seatGroup.seat === null
                  ? t("ordering.seatShared")
                  : t("ordering.seatNumber", { seat: seatGroup.seat })}
              </Text>
              {seatGroup.lines.map((line) => (
                <CartLineRow
                  key={line.id}
                  line={line}
                  issue={issues.get(line.id)}
                  snapshot={snapshot}
                  table={table}
                  onEdit={() => onEditLine(line)}
                  onToggleHeld={() => onToggleHeld(line)}
                  onRemove={() => onRemoveLine(line)}
                  onResolveAllergen={(issue) => onResolveAllergen(line, issue)}
                  onOpenSubstitute={onOpenSubstitute}
                />
              ))}
            </View>
          ))}
        </View>
      ))}
    </HostSheet>
  );
}

const styles = StyleSheet.create({
  footerRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  footerActions: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  footerTotal: {
    alignItems: "flex-start",
    gap: spacing[1],
  },
  itemHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  itemHeaderText: {
    flex: 1,
    gap: spacing[2],
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.md,
    borderWidth: 1,
  },
  stepperButton: {
    width: touch.minimum,
    height: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperValue: {
    minWidth: 32,
    textAlign: "center",
  },
  courseBlock: {
    gap: spacing[3],
  },
  courseRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  courseChip: {
    minHeight: touch.minimum,
    minWidth: touch.minimum,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  groups: {
    gap: spacing[5],
  },
  group: {
    gap: spacing[3],
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  optionRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  optionText: {
    flex: 1,
    gap: spacing[1],
  },
  notesBlock: {
    gap: spacing[3],
  },
  notesInput: {
    minHeight: 64,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    textAlignVertical: "top",
  },
  noteChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  noteChip: {
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  conflictList: {
    gap: spacing[3],
  },
  conflictRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  conflictText: {
    flex: 1,
  },
  checkboxRow: {
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  pinBlock: {
    gap: spacing[3],
  },
  pinInput: {
    minHeight: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
    textAlign: "center",
    letterSpacing: 6,
  },
  substituteList: {
    gap: spacing[3],
  },
  substituteRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  substituteChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  substituteChip: {
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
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
  cartLine: {
    paddingTop: spacing[4],
    gap: spacing[3],
  },
  cartLineHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing[3],
  },
  qtyBadge: {
    minWidth: 32,
    minHeight: 28,
    paddingHorizontal: spacing[2],
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  cartLineText: {
    flex: 1,
    gap: spacing[1],
  },
  cartLineNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[2],
  },
  heldBadge: {
    paddingHorizontal: spacing[3],
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  cartLineActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  iconButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  issueBlock: {
    gap: spacing[3],
  },
  queuedBlock: {
    gap: spacing[3],
  },
  queuedCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing[4],
    gap: spacing[2],
  },
  queuedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  queuedLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  flexSpacer: {
    flex: 1,
  },
  courseGroup: {
    gap: spacing[3],
  },
  seatGroup: {
    gap: spacing[2],
  },
});
