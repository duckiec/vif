import { Ionicons } from "@expo/vector-icons";
import type { MessageKey } from "@vif/i18n";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  elapsedParts,
  formatElapsedCompact,
  isSeatable,
  isWaitlistOverdue,
  waitlistElapsedSeconds,
} from "../../features/host/model";
import type {
  HostBoardAllergy,
  HostBoardReservation,
  HostBoardSnapshot,
  HostBoardTable,
  HostBoardWaitlistEntry,
} from "../../features/host/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { HostButton, type IoniconName, stateMeta } from "./primitives";

export type HostSelection =
  | { kind: "table"; tableId: string }
  | { kind: "reservation"; reservationId: string }
  | { kind: "waitlist"; waitlistId: string }
  | null;

export type HostContextAction =
  | { type: "seat"; tableId?: string; reservationId?: string; waitlistId?: string }
  | { type: "transfer"; tableId: string }
  | { type: "merge"; tableId: string }
  | { type: "block"; tableId: string; blocked: boolean }
  | { type: "move-reservation"; reservationId: string }
  | { type: "cancel-reservation"; reservationId: string }
  | { type: "no-show-reservation"; reservationId: string }
  | { type: "call-waitlist"; waitlistId: string };

export interface HostContextPanelProps {
  board: HostBoardSnapshot;
  selection: HostSelection;
  nowMs: number;
  onAction: (action: HostContextAction) => void;
  onSelectTable: (tableId: string) => void;
  onClose: () => void;
}

function severityLabel(severity: string, t: ReturnType<typeof useI18n>["t"]): string {
  switch (severity) {
    case "mild":
      return t("host.severityMild");
    case "severe":
      return t("host.severitySevere");
    default:
      return t("host.severityModerate");
  }
}

function statusKey(status: string): MessageKey {
  switch (status) {
    case "pending":
      return "host.resStatusPending";
    case "seated":
      return "host.resStatusSeated";
    case "cancelled":
      return "host.resStatusCancelled";
    case "no_show":
      return "host.resStatusNoShow";
    default:
      return "host.resStatusConfirmed";
  }
}

function sourceKey(source: string): MessageKey | null {
  switch (source) {
    case "phone":
      return "host.sourcePhone";
    case "web":
      return "host.sourceWeb";
    case "google":
      return "host.sourceGoogle";
    case "walk_in":
      return "host.sourceWalkIn";
    default:
      return null;
  }
}

function DetailRow({ label, value, icon }: { label: string; value: string; icon?: IoniconName }) {
  const { colors } = usePreferences();
  return (
    <View style={styles.detailRow}>
      <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{label}</Text>
      <View style={styles.detailValue}>
        {icon ? <Ionicons name={icon} size={16} color={colors.ink2} /> : null}
        <Text
          style={[
            typeStyle("sm", { weight: "600" }),
            styles.detailValueText,
            { color: colors.ink },
          ]}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function AllergyList({ allergies }: { allergies: HostBoardAllergy[] }) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  if (allergies.length === 0) {
    return null;
  }
  return (
    <View style={styles.allergyList}>
      {allergies.map((allergy) => (
        <View
          key={`${allergy.allergen}-${allergy.severity}`}
          style={[
            styles.allergyBanner,
            { backgroundColor: colors.amberSoft, borderColor: colors.amber },
          ]}
        >
          <Ionicons name="warning-outline" size={16} color={colors.amber} />
          <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.amber }]}>
            {t("host.allergyLine", {
              allergen: allergy.allergen,
              severity: severityLabel(allergy.severity, t),
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}

function PanelHeader({
  title,
  onClose,
  badge,
}: {
  title: string;
  onClose: () => void;
  badge?: ReactNode;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  return (
    <View style={styles.panelHeader}>
      <View style={styles.titleGroup}>
        <Text
          accessibilityRole="header"
          style={[typeStyle("xl", { weight: "600" }), { color: colors.ink }]}
        >
          {title}
        </Text>
        {badge}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.close")}
        onPress={onClose}
        style={({ pressed }) => [
          styles.closeButton,
          {
            backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
            borderColor: colors.line,
          },
        ]}
      >
        <Ionicons name="close-outline" size={20} color={colors.ink} />
      </Pressable>
    </View>
  );
}

function TableContext({
  board,
  table,
  onAction,
}: {
  board: HostBoardSnapshot;
  table: HostBoardTable;
  onAction: (action: HostContextAction) => void;
}) {
  const { t, formatCurrency, formatTime } = useI18n();
  const { colors } = usePreferences();
  const floor = board.floors.find((candidate) => candidate.id === table.floorId) ?? null;
  const section = floor?.sections.find((candidate) => candidate.id === table.sectionId) ?? null;
  const balance =
    floor?.sectionBalances.find((candidate) => candidate.id === table.sectionId) ?? null;
  const meta = stateMeta(table.status, colors);
  const session = table.session;
  const effectiveServerName = session?.serverName ?? balance?.servers[0]?.name ?? null;
  const reservation = table.reservation;
  const timer = session && table.timer ? table.timer : null;
  const parts = timer ? elapsedParts(timer.elapsedSeconds) : null;
  const elapsedValue =
    timer && parts
      ? parts.hours > 0
        ? t("host.timerAriaHours", { hours: parts.hours, minutes: parts.minutes })
        : t("host.timerAriaMinutes", { minutes: parts.minutes })
      : t("host.pacingEmpty");
  const timerTone = timer?.tone ?? "normal";
  const timerSuffix =
    timerTone === "critical"
      ? ` · ${t("host.timerOver")}`
      : timerTone === "warning"
        ? ` · ${t("host.timerSoon")}`
        : "";
  const stateExplanation =
    table.status === "dirty"
      ? t("host.errorTableDirty")
      : table.status === "cleaning"
        ? t("host.errorTableCleaning")
        : table.status === "blocked"
          ? t("host.errorTableBlocked")
          : null;
  const tableStateLabel = t(meta.labelKey);

  return (
    <>
      <View style={styles.scrollContent}>
        <View style={styles.contextHeader}>
          <View style={[styles.statePill, { backgroundColor: meta.soft, borderColor: meta.color }]}>
            <Ionicons name={meta.icon} size={16} color={meta.color} />
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {tableStateLabel}
            </Text>
          </View>
        </View>

        <View style={styles.detailList}>
          {section ? (
            <DetailRow
              label={t("host.sectionFilterLabel")}
              value={t("host.sectionLine", { code: section.code, name: section.name })}
            />
          ) : null}
          <DetailRow
            label={t("tablet.seatStrip")}
            value={t("host.seatsLine", { count: table.seats })}
          />
          <DetailRow
            label={t("host.seatServerLabel")}
            value={
              effectiveServerName
                ? t("host.serverLine", { name: effectiveServerName })
                : t("host.serverUnassigned")
            }
          />
          {session ? (
            <>
              <DetailRow
                label={t("host.timerLabel")}
                value={`${elapsedValue}${timerSuffix}`}
                icon={
                  timerTone === "critical"
                    ? "alert-circle-outline"
                    : timerTone === "warning"
                      ? "warning-outline"
                      : "time-outline"
                }
              />
              <DetailRow
                label={t("host.partyLabel")}
                value={t("host.partyShort", { party: session.covers })}
                icon="people-outline"
              />
              <DetailRow
                label={t("host.seatGuestLabel")}
                value={session.guestName ?? t("host.guestWalkIn")}
              />
              <DetailRow
                label={t("host.checkLabel")}
                value={formatCurrency(session.checkTotalCents / 100)}
                icon="receipt-outline"
              />
            </>
          ) : null}
        </View>

        {session ? (
          <View style={styles.guestCard}>
            {reservation?.vip ? (
              <View style={styles.vipRow}>
                <Ionicons name="star" size={16} color={colors.amber} />
                <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
                  {t("host.vip")}
                </Text>
              </View>
            ) : null}
            {reservation ? (
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {t("host.partySummary", {
                  guest: reservation.guestName ?? t("host.guestWalkIn"),
                  party: t("host.partyShort", { party: reservation.partySize }),
                  time: formatTime(new Date(reservation.startAt)),
                })}
              </Text>
            ) : null}
            {reservation ? <AllergyList allergies={reservation.allergies} /> : null}
            {reservation?.notes ? (
              <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{reservation.notes}</Text>
            ) : null}
          </View>
        ) : table.reservation?.status === "confirmed" ? (
          <View
            style={[
              styles.infoCard,
              { backgroundColor: colors.indigoSoft, borderColor: colors.indigo },
            ]}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.indigo} />
            <Text style={[typeStyle("sm", { weight: "500" }), { color: colors.ink }]}>
              {t("host.partySummary", {
                guest: table.reservation.guestName ?? t("host.guestWalkIn"),
                party: t("host.partyShort", { party: table.reservation.partySize }),
                time: formatTime(new Date(table.reservation.startAt)),
              })}
            </Text>
            <AllergyList allergies={table.reservation.allergies} />
          </View>
        ) : (
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("host.freeTableBody")}</Text>
        )}

        {table.notes ? (
          <View style={styles.notesBlock}>
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("host.notesLabel")}</Text>
            <Text style={[typeStyle("sm"), { color: colors.ink }]}>{table.notes}</Text>
          </View>
        ) : null}

        {table.blockReason && table.status === "blocked" ? (
          <View
            style={[styles.infoCard, { backgroundColor: colors.redSoft, borderColor: colors.red }]}
          >
            <Ionicons name="ban-outline" size={18} color={colors.red} />
            <Text style={[typeStyle("sm", { weight: "500" }), { color: colors.red }]}>
              {t("host.blockedReason", { reason: table.blockReason })}
            </Text>
          </View>
        ) : null}

        {stateExplanation && table.status !== "blocked" ? (
          <View
            style={[
              styles.infoCard,
              { backgroundColor: colors.amberSoft, borderColor: colors.amber },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={18} color={colors.amber} />
            <Text style={[typeStyle("sm", { weight: "500" }), { color: colors.ink }]}>
              {stateExplanation}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.actionColumn, { borderTopColor: colors.line }]}>
        {isSeatable(table.status) ? (
          <HostButton
            label={t("host.actionSeat")}
            icon="people-outline"
            variant="primary"
            size="lg"
            fullWidth
            onPress={() =>
              onAction({
                type: "seat",
                tableId: table.id,
                ...(table.reservation?.status === "confirmed"
                  ? { reservationId: table.reservation.id }
                  : {}),
              })
            }
          />
        ) : null}
        {session ? (
          <>
            <HostButton
              label={t("host.actionTransfer")}
              icon="swap-horizontal-outline"
              fullWidth
              onPress={() => onAction({ type: "transfer", tableId: table.id })}
            />
            <HostButton
              label={t("host.actionMerge")}
              icon="git-merge-outline"
              fullWidth
              onPress={() => onAction({ type: "merge", tableId: table.id })}
            />
          </>
        ) : null}
        {table.status === "blocked" ? (
          <HostButton
            label={t("host.actionUnblock")}
            icon="lock-open-outline"
            fullWidth
            onPress={() => onAction({ type: "block", tableId: table.id, blocked: false })}
          />
        ) : !session ? (
          <HostButton
            label={t("host.actionBlock")}
            icon="ban-outline"
            variant="danger"
            fullWidth
            onPress={() => onAction({ type: "block", tableId: table.id, blocked: true })}
          />
        ) : null}
      </View>
    </>
  );
}

function ReservationContext({
  reservation,
  onAction,
  onSelectTable,
}: {
  reservation: HostBoardReservation;
  onAction: (action: HostContextAction) => void;
  onSelectTable: (tableId: string) => void;
}) {
  const { t, formatTime } = useI18n();
  const { colors } = usePreferences();
  const skipKey = sourceKey(reservation.source);
  const source = skipKey ? t(skipKey) : reservation.source;
  const canSeat = reservation.status === "confirmed";
  return (
    <>
      <View style={styles.scrollContent}>
        <View style={styles.contextHeader}>
          {reservation.vip ? (
            <View style={styles.vipRow}>
              <Ionicons name="star" size={16} color={colors.amber} />
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
                {t("host.vip")}
              </Text>
            </View>
          ) : (
            <View />
          )}
          <View
            style={[
              styles.statePill,
              { backgroundColor: colors.indigoSoft, borderColor: colors.indigo },
            ]}
          >
            <Ionicons name="calendar-outline" size={16} color={colors.indigo} />
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {t(statusKey(reservation.status))}
            </Text>
          </View>
        </View>
        <View style={styles.detailList}>
          <DetailRow
            label={t("host.timerLabel")}
            value={formatTime(new Date(reservation.startAt))}
            icon="time-outline"
          />
          <DetailRow
            label={t("host.partyLabel")}
            value={t("host.partyShort", { party: reservation.partySize })}
            icon="people-outline"
          />
          <DetailRow label={t("host.seatGuestLabel")} value={source} />
          <DetailRow
            label={t("host.seatTableLabel")}
            value={reservation.tableLabel ?? t("host.pacingEmpty")}
            icon="grid-outline"
          />
        </View>
        <AllergyList allergies={reservation.allergies} />
        {reservation.overbooked ? (
          <View
            style={[styles.infoCard, { backgroundColor: colors.redSoft, borderColor: colors.red }]}
          >
            <Ionicons name="warning-outline" size={18} color={colors.red} />
            <Text style={[typeStyle("sm", { weight: "500" }), { color: colors.ink }]}>
              {t("host.overbookedWarning", { reason: reservation.overrideReason ?? "" })}
            </Text>
          </View>
        ) : null}
        {reservation.notes ? (
          <View style={styles.notesBlock}>
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("host.notesLabel")}</Text>
            <Text style={[typeStyle("sm"), { color: colors.ink }]}>{reservation.notes}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.actionColumn, { borderTopColor: colors.line }]}>
        {canSeat ? (
          <HostButton
            label={t("host.actionSeat")}
            icon="people-outline"
            variant="primary"
            size="lg"
            fullWidth
            onPress={() => onAction({ type: "seat", reservationId: reservation.id })}
          />
        ) : null}
        {["confirmed", "pending"].includes(reservation.status) ? (
          <HostButton
            label={t("host.actionMove")}
            icon="time-outline"
            fullWidth
            onPress={() => onAction({ type: "move-reservation", reservationId: reservation.id })}
          />
        ) : null}
        {["confirmed", "pending"].includes(reservation.status) ? (
          <HostButton
            label={t("host.actionCancel")}
            icon="close-circle-outline"
            variant="danger"
            fullWidth
            onPress={() => onAction({ type: "cancel-reservation", reservationId: reservation.id })}
          />
        ) : null}
        {reservation.status === "confirmed" ? (
          <HostButton
            label={t("host.actionNoShow")}
            icon="person-remove-outline"
            variant="ghost"
            fullWidth
            onPress={() => onAction({ type: "no-show-reservation", reservationId: reservation.id })}
          />
        ) : null}
        {reservation.tableId ? (
          <HostButton
            label={t("host.viewTable", {
              label: reservation.tableLabel ?? t("host.pacingEmpty"),
            })}
            icon="grid-outline"
            fullWidth
            onPress={() => {
              if (reservation.tableId) {
                onSelectTable(reservation.tableId);
              }
            }}
          />
        ) : null}
      </View>
    </>
  );
}

function WaitlistContext({
  entry,
  nowMs,
  onAction,
}: {
  entry: HostBoardWaitlistEntry;
  nowMs: number;
  onAction: (action: HostContextAction) => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const overdue = isWaitlistOverdue(entry, nowMs);
  const elapsed = formatElapsedCompact(waitlistElapsedSeconds(entry.createdAt, nowMs));
  return (
    <>
      <View style={styles.scrollContent}>
        <View style={styles.contextHeader}>
          {entry.vip ? (
            <View style={styles.vipRow}>
              <Ionicons name="star" size={16} color={colors.amber} />
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
                {t("host.vip")}
              </Text>
            </View>
          ) : (
            <View />
          )}
          <View
            style={[
              styles.statePill,
              {
                backgroundColor: overdue ? colors.amberSoft : colors.surfaceSunken,
                borderColor: overdue ? colors.amber : colors.line,
              },
            ]}
          >
            <Ionicons
              name={overdue ? "alert-circle-outline" : "time-outline"}
              size={16}
              color={overdue ? colors.amber : colors.ink2}
            />
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {overdue ? t("host.waitlistOverdue") : t("host.waitlistStatusWaiting")}
            </Text>
          </View>
        </View>
        <View style={styles.detailList}>
          <DetailRow
            label={t("host.timerLabel")}
            value={t("host.waitlistElapsed", { elapsed })}
            icon="time-outline"
          />
          <DetailRow
            label={t("host.partyLabel")}
            value={t("host.partyShort", { party: entry.partySize })}
            icon="people-outline"
          />
          <DetailRow
            label={t("host.quoteLabel")}
            value={t("host.waitlistQuote", {
              min: entry.quotedMin,
              max: entry.quotedMax,
            })}
          />
        </View>
        <AllergyList allergies={entry.allergies} />
        {entry.notes ? (
          <View style={styles.notesBlock}>
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("host.notesLabel")}</Text>
            <Text style={[typeStyle("sm"), { color: colors.ink }]}>{entry.notes}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.actionColumn, { borderTopColor: colors.line }]}>
        <HostButton
          label={t("host.actionSeat")}
          icon="people-outline"
          variant="primary"
          size="lg"
          fullWidth
          onPress={() => onAction({ type: "seat", waitlistId: entry.id })}
        />
        <HostButton
          label={t("host.actionCall")}
          icon="chatbubble-ellipses-outline"
          fullWidth
          onPress={() => onAction({ type: "call-waitlist", waitlistId: entry.id })}
        />
      </View>
    </>
  );
}

/**
 * Right context rail (DESIGN.md 9.2/9.3/9.4): details and context actions for
 * the selected table, reservation, or waitlist party. Rendered as an overlay
 * rail at 1194 px so the published room stays visible behind it.
 */
export function HostContextPanel({
  board,
  selection,
  nowMs,
  onAction,
  onSelectTable,
  onClose,
}: HostContextPanelProps) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  if (!selection) {
    return null;
  }

  if (selection.kind === "table") {
    let table: HostBoardTable | null = null;
    for (const floor of board.floors) {
      const found = floor.tables.find((candidate) => candidate.id === selection.tableId);
      if (found) {
        table = found;
        break;
      }
    }
    if (!table) {
      return null;
    }
    return (
      <View
        style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.lineStrong }]}
      >
        <PanelHeader title={table.label} onClose={onClose} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollNoPadding}
          showsVerticalScrollIndicator={false}
        >
          <TableContext board={board} table={table} onAction={onAction} />
        </ScrollView>
      </View>
    );
  }

  if (selection.kind === "reservation") {
    const reservation =
      board.reservations.find((candidate) => candidate.id === selection.reservationId) ?? null;
    if (!reservation) {
      return null;
    }
    return (
      <View
        style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.lineStrong }]}
      >
        <PanelHeader title={reservation.guestName ?? t("host.guestWalkIn")} onClose={onClose} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollNoPadding}
          showsVerticalScrollIndicator={false}
        >
          <ReservationContext
            reservation={reservation}
            onAction={onAction}
            onSelectTable={onSelectTable}
          />
        </ScrollView>
      </View>
    );
  }

  const entry = board.waitlist.find((candidate) => candidate.id === selection.waitlistId) ?? null;
  if (!entry) {
    return null;
  }
  return (
    <View
      style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.lineStrong }]}
    >
      <PanelHeader title={entry.guestName ?? t("host.guestWalkIn")} onClose={onClose} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollNoPadding}
        showsVerticalScrollIndicator={false}
      >
        <WaitlistContext entry={entry} nowMs={nowMs} onAction={onAction} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  panelHeader: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
  },
  titleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    flex: 1,
  },
  closeButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  scrollNoPadding: {
    flexGrow: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[5],
    gap: spacing[5],
  },
  contextHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
    flexWrap: "wrap",
  },
  guestTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    flexShrink: 1,
  },
  statePill: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
  },
  detailList: {
    gap: spacing[4],
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  detailValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    flexShrink: 1,
    justifyContent: "flex-end",
  },
  detailValueText: {
    textAlign: "right",
    flexShrink: 1,
  },
  guestCard: {
    gap: spacing[4],
  },
  vipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  allergyList: {
    gap: spacing[3],
  },
  allergyBanner: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  infoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  notesBlock: {
    gap: spacing[2],
  },
  actionColumn: {
    gap: spacing[4],
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[5],
    borderTopWidth: 1,
  },
});
