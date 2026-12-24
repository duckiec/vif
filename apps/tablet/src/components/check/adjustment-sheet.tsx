import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  isManagerRoles,
  parseAmountInputCents,
  parsePercentInputBps,
} from "../../features/checks/model";
import type { AdjustmentKind, CheckItem } from "../../features/checks/types";
import { HostApiError, isNetworkError } from "../../features/host/api";
import { verifyManagerApproval } from "../../features/ordering/api";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { FieldLabel, HostButton, HostSheet, InlineNotice } from "../host/primitives";

export type AdjustmentSubmission =
  | { kind: "void"; itemId: string; reason: string; approvalId?: string }
  | {
      kind: "discount";
      mode: "percent";
      percentBps: number;
      reason: string;
      approvalId?: string;
    }
  | {
      kind: "discount";
      mode: "amount";
      amountCents: number;
      reason: string;
      approvalId?: string;
    }
  | { kind: "comp"; orderItemId?: string; reason: string; approvalId?: string };

type Translate = ReturnType<typeof useI18n>["t"];

export function adjustmentErrorText(error: unknown, t: Translate): string {
  if (error instanceof HostApiError) {
    const code = error.fieldCode ?? error.code;
    if (isNetworkError(error)) {
      return t("checks.errorGeneric");
    }
    if (code === "paid_split_locked") {
      return t("checks.paidSplitLocked");
    }
    if (code === "check_closed" || code === "check_already_closed") {
      return t("checks.checkClosed");
    }
    if (code === "balance_outstanding") {
      return t("checks.balanceOutstanding");
    }
    if (code === "discount_exceeds_subtotal" || code === "comp_exceeds_subtotal") {
      return t("checks.discountTooHigh");
    }
    if (code === "invalid_percent" || code === "invalid_amount") {
      return t("checks.discountInvalidAmount");
    }
    if (code === "invalid_pin") {
      return t("checks.pinInvalid");
    }
    if (code === "pin_locked" || error.code === "rate_limited") {
      return t("checks.pinLocked");
    }
    if (error.status === 403) {
      return t("checks.approvalRequired");
    }
  }
  return t("checks.errorGeneric");
}

export function AdjustmentSheet({
  kind,
  item,
  checkId,
  venueId,
  token,
  roles,
  pending,
  onCancel,
  onSubmit,
}: {
  kind: AdjustmentKind;
  item?: CheckItem | null;
  checkId: string;
  venueId: string;
  token: string;
  roles: ReadonlyArray<string>;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (submission: AdjustmentSubmission) => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const { colors } = usePreferences();
  const [reason, setReason] = useState("");
  const [discountMode, setDiscountMode] = useState<"percent" | "amount">("percent");
  const [discountInput, setDiscountInput] = useState("");
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const needsApproval = !isManagerRoles(roles);
  const title =
    kind === "void"
      ? t("checks.voidTitle")
      : kind === "discount"
        ? t("checks.discountTitle")
        : t("checks.compTitle");
  const bodyText =
    kind === "void"
      ? t("checks.bodyVoid")
      : kind === "discount"
        ? t("checks.bodyDiscount")
        : t("checks.bodyComp");
  const itemName = item ? (locale === "en-CA" ? item.nameEn : item.nameFr) : null;
  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= 3;

  let discountPayload:
    | { mode: "percent"; percentBps: number }
    | { mode: "amount"; amountCents: number }
    | null = null;
  if (kind === "discount") {
    if (discountMode === "percent") {
      const bps = parsePercentInputBps(discountInput);
      if (bps !== null) {
        discountPayload = { mode: "percent", percentBps: bps };
      }
    } else {
      const cents = parseAmountInputCents(discountInput);
      if (cents !== null && cents > 0) {
        discountPayload = { mode: "amount", amountCents: cents };
      }
    }
  }
  const discountValid = kind !== "discount" || discountPayload !== null;
  const pinValid = !needsApproval || pin.length === 6;
  const canSubmit = reasonValid && discountValid && pinValid && !submitting && !pending;

  const presets =
    kind === "void"
      ? [
          t("checks.reasonPresetBurnt"),
          t("checks.reasonPresetError"),
          t("checks.reasonPresetGuestChanged"),
        ]
      : kind === "discount"
        ? [t("checks.reasonPresetGoodwill"), t("checks.reasonPresetLate")]
        : [t("checks.reasonPresetGoodwill"), t("checks.reasonPresetError")];

  const submit = async (): Promise<void> => {
    if (!canSubmit) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      let approvalId: string | undefined;
      if (needsApproval) {
        const purpose =
          kind === "void"
            ? "void_after_fire"
            : kind === "discount"
              ? "apply_discount"
              : "apply_comp";
        const approval = await verifyManagerApproval(token, venueId, {
          purpose,
          pin,
          metadata: {
            checkId,
            ...(kind === "void" && item ? { orderItemId: item.id } : {}),
          },
        });
        approvalId = approval.approvalId;
      }
      if (kind === "void") {
        if (!item) {
          return;
        }
        await onSubmit({
          kind: "void",
          itemId: item.id,
          reason: trimmedReason,
          ...(approvalId ? { approvalId } : {}),
        });
      } else if (kind === "comp") {
        await onSubmit({
          kind: "comp",
          ...(item ? { orderItemId: item.id } : {}),
          reason: trimmedReason,
          ...(approvalId ? { approvalId } : {}),
        });
      } else if (discountPayload) {
        const submission: AdjustmentSubmission =
          discountPayload.mode === "percent"
            ? {
                kind: "discount",
                mode: "percent",
                percentBps: discountPayload.percentBps,
                reason: trimmedReason,
                ...(approvalId ? { approvalId } : {}),
              }
            : {
                kind: "discount",
                mode: "amount",
                amountCents: discountPayload.amountCents,
                reason: trimmedReason,
                ...(approvalId ? { approvalId } : {}),
              };
        await onSubmit(submission);
      }
    } catch (caught) {
      setErrorMessage(adjustmentErrorText(caught, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <HostSheet
      title={title}
      width={520}
      footer={
        <View style={styles.footer}>
          <HostButton
            label={t("checks.cancel")}
            variant="secondary"
            disabled={submitting}
            onPress={onCancel}
          />
          <HostButton
            label={submitting || pending ? t("checks.processing") : t("checks.confirm")}
            variant={kind === "discount" || kind === "comp" ? "primary" : "danger"}
            size="lg"
            disabled={!canSubmit}
            onPress={() => {
              void submit();
            }}
          />
        </View>
      }
    >
      {itemName ? (
        <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>{itemName}</Text>
      ) : null}
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{bodyText}</Text>

      {kind === "discount" ? (
        <View style={styles.section}>
          <FieldLabel>{t("checks.discountModeLabel")}</FieldLabel>
          <View style={styles.segmented}>
            {(["percent", "amount"] as const).map((mode) => {
              const selected = discountMode === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityLabel={
                    mode === "percent" ? t("checks.modePercent") : t("checks.modeAmount")
                  }
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setDiscountMode(mode);
                    setDiscountInput("");
                  }}
                  style={[
                    styles.segment,
                    {
                      backgroundColor: selected ? colors.accentSoft : colors.surfaceSunken,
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
                    {mode === "percent" ? t("checks.modePercent") : t("checks.modeAmount")}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FieldLabel>
            {discountMode === "percent" ? t("checks.percentLabel") : t("checks.amountLabel")}
          </FieldLabel>
          <TextInput
            accessibilityLabel={
              discountMode === "percent" ? t("checks.percentLabel") : t("checks.amountLabel")
            }
            value={discountInput}
            onChangeText={setDiscountInput}
            keyboardType="decimal-pad"
            placeholder={
              discountMode === "percent"
                ? t("checks.percentPlaceholder")
                : t("checks.amountPlaceholderShort")
            }
            placeholderTextColor={colors.ink2}
            style={[
              styles.input,
              typeStyle("lg", { weight: "600", tabular: true }),
              {
                color: colors.ink,
                backgroundColor: colors.surfaceSunken,
                borderColor: colors.lineStrong,
              },
            ]}
          />
          {discountInput.trim().length > 0 && !discountValid ? (
            <Text accessibilityRole="alert" style={[typeStyle("xs"), { color: colors.red }]}>
              {t("checks.discountInvalidAmount")}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.section}>
        <FieldLabel>{t("checks.reasonLabel")}</FieldLabel>
        <TextInput
          accessibilityLabel={t("checks.reasonLabel")}
          value={reason}
          onChangeText={setReason}
          placeholder={t("checks.reasonPlaceholder")}
          placeholderTextColor={colors.ink2}
          multiline
          numberOfLines={2}
          maxLength={240}
          style={[
            styles.reasonInput,
            typeStyle("md"),
            {
              color: colors.ink,
              backgroundColor: colors.surfaceSunken,
              borderColor: colors.lineStrong,
            },
          ]}
        />
        <View style={styles.presetRow}>
          {presets.map((preset) => (
            <Pressable
              key={preset}
              accessibilityRole="button"
              accessibilityLabel={preset}
              onPress={() => setReason(preset)}
              style={[
                styles.presetChip,
                { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
              ]}
            >
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
                {preset}
              </Text>
            </Pressable>
          ))}
        </View>
        {reason.length > 0 && !reasonValid ? (
          <Text accessibilityRole="alert" style={[typeStyle("xs"), { color: colors.red }]}>
            {t("checks.reasonInvalid")}
          </Text>
        ) : null}
      </View>

      {needsApproval ? (
        <View style={styles.section}>
          <View style={styles.hintRow}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.ink2} />
            <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
              {t("checks.managerApprovalHint")}
            </Text>
          </View>
          <FieldLabel>{t("checks.managerPinLabel")}</FieldLabel>
          <TextInput
            accessibilityLabel={t("checks.managerPinLabel")}
            value={pin}
            onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder={t("checks.managerPinPlaceholder")}
            placeholderTextColor={colors.ink2}
            style={[
              styles.input,
              typeStyle("xl", { weight: "600", tabular: true }),
              styles.pinInput,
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

const styles = StyleSheet.create({
  footer: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  section: {
    gap: spacing[3],
  },
  segmented: {
    flexDirection: "row",
    gap: spacing[3],
  },
  segment: {
    minHeight: touch.minimum,
    minWidth: touch.minimum,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[4],
  },
  input: {
    minHeight: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
  },
  pinInput: {
    textAlign: "center",
    letterSpacing: 6,
  },
  reasonInput: {
    minHeight: 64,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    textAlignVertical: "top",
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  presetChip: {
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
});
