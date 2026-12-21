import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  formatElapsedCompact,
  groupReservationSlots,
  isWaitlistOverdue,
  sortWaitlist,
  waitlistElapsedSeconds,
} from "../../features/host/model";
import type {
  HostBoardReservation,
  HostBoardWaitlistEntry,
  HostBoardWaitlistSuggestion,
} from "../../features/host/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function reservationStatusLabel(status: string, t: ReturnType<typeof useI18n>["t"]): string {
  switch (status) {
    case "pending":
      return t("host.resStatusPending");
    case "confirmed":
      return t("host.resStatusConfirmed");
    case "seated":
      return t("host.resStatusSeated");
    case "cancelled":
      return t("host.resStatusCancelled");
    case "no_show":
      return t("host.resStatusNoShow");
    default:
      return status;
  }
}

function sourceLabel(source: string, t: ReturnType<typeof useI18n>["t"]): string {
  switch (source) {
    case "phone":
      return t("host.sourcePhone");
    case "web":
      return t("host.sourceWeb");
    case "google":
      return t("host.sourceGoogle");
    case "walk_in":
      return t("host.sourceWalkIn");
    default:
      return source;
  }
}

function RailHeader({
  title,
  count,
  countLabel,
}: {
  title: string;
  count: number;
  countLabel: string;
}) {
  const { colors } = usePreferences();
  return (
    <View style={styles.railHeader}>
      <Text
        accessibilityRole="header"
        style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}
      >
        {title}
      </Text>
      <View
        accessible
        accessibilityLabel={countLabel}
        style={[styles.countBadge, { backgroundColor: colors.surfaceSunken }]}
      >
        <Text style={[typeStyle("xs", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
          {count}
        </Text>
      </View>
    </View>
  );
}

function RailEmpty({
  icon,
  title,
  body,
}: {
  icon: "calendar-outline" | "people-outline";
  title: string;
  body: string;
}) {
  const { colors } = usePreferences();
  return (
    <View style={styles.emptyBlock}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={icon} size={24} color={colors.accent} />
      </View>
      <Text
        accessibilityRole="header"
        style={[typeStyle("md", { weight: "600" }), styles.centerText, { color: colors.ink }]}
      >
        {title}
      </Text>
      <Text style={[typeStyle("sm"), styles.centerText, { color: colors.ink2 }]}>{body}</Text>
    </View>
  );
}

export interface ReservationsRailProps {
  reservations: HostBoardReservation[];
  timeZone: string;
  selectedReservationId?: string | null;
  onSelectReservation: (reservationId: string) => void;
}

/**
 * Reservation timeline rail (DESIGN.md 9.2): search, 30-minute sticky-style
 * groups, time / party / guest / source / table / allergy / status. Host can
 * scan the book and seat a party in two taps to the context panel action.
 */
export function ReservationsRail({
  reservations,
  timeZone,
  selectedReservationId,
  onSelectReservation,
}: ReservationsRailProps) {
  const { t, formatTime } = useI18n();
  const { colors } = usePreferences();
  const [query, setQuery] = useState("");
  const normalized = normalizeSearch(query);
  const filtered = useMemo(
    () =>
      normalized.length === 0
        ? reservations
        : reservations.filter((reservation) =>
            normalizeSearch(
              `${reservation.guestName ?? t("host.guestWalkIn")} ${reservation.tableLabel ?? ""} ${reservation.notes ?? ""}`,
            ).includes(normalized),
          ),
    [normalized, reservations, t],
  );
  const slots = useMemo(() => groupReservationSlots(filtered, timeZone), [filtered, timeZone]);

  return (
    <View style={[styles.rail, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <RailHeader
        title={t("tablet.hostRailReservations")}
        count={reservations.length}
        countLabel={t("host.reservationsCountAria", { count: reservations.length })}
      />
      <View
        style={[styles.search, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }]}
      >
        <Ionicons name="search-outline" size={16} color={colors.ink2} />
        <TextInput
          accessibilityLabel={t("common.search")}
          value={query}
          onChangeText={setQuery}
          placeholder={t("host.searchPlaceholder")}
          placeholderTextColor={colors.ink2}
          style={[styles.searchInput, typeStyle("sm"), { color: colors.ink }]}
          autoCorrect={false}
        />
      </View>

      {reservations.length === 0 ? (
        <RailEmpty
          icon="calendar-outline"
          title={t("tablet.hostRailReservationsEmpty")}
          body={t("tablet.hostRailReservationsBody")}
        />
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {slots.length === 0 ? (
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("tablet.hostRailReservationsEmpty")}
            </Text>
          ) : null}
          {slots.map((slot) => (
            <View key={slot.key} style={styles.slotGroup}>
              <Text
                accessibilityRole="header"
                style={[typeStyle("xs", { weight: "600", tabular: true }), { color: colors.ink2 }]}
              >
                {slot.label}
              </Text>
              {slot.items.map((reservation) => {
                const selected = reservation.id === selectedReservationId;
                const guest = reservation.guestName ?? t("host.guestWalkIn");
                const statusLabel = reservationStatusLabel(reservation.status, t);
                const source = sourceLabel(reservation.source, t);
                const tableLabel = reservation.tableLabel ?? t("host.pacingEmpty");
                const aria = t("host.reservationRowAria", {
                  guest,
                  party: t("host.partyAria", { party: reservation.partySize }),
                  time: formatTime(new Date(reservation.startAt)),
                  status: statusLabel,
                  source,
                  table: reservation.tableLabel ?? t("host.pacingEmpty"),
                });
                const allergy = reservation.allergies[0] ?? null;
                return (
                  <Pressable
                    key={reservation.id}
                    accessibilityRole="button"
                    accessibilityLabel={aria}
                    accessibilityState={{ selected }}
                    onPress={() => onSelectReservation(reservation.id)}
                    style={[
                      styles.partyRow,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised,
                        borderColor: selected ? colors.accent : colors.line,
                      },
                    ]}
                  >
                    <View style={styles.rowTop}>
                      <Text
                        style={[
                          typeStyle("md", { weight: "600", tabular: true }),
                          { color: colors.ink },
                        ]}
                      >
                        {formatTime(new Date(reservation.startAt))}
                      </Text>
                      <View style={styles.statusChip}>
                        <Ionicons
                          name={
                            reservation.status === "seated" ? "people-outline" : "calendar-outline"
                          }
                          size={14}
                          color={reservation.status === "seated" ? colors.accent : colors.indigo}
                        />
                        <Text
                          numberOfLines={1}
                          style={[typeStyle("2xs", { weight: "600" }), { color: colors.ink2 }]}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.guestLine}>
                      {reservation.vip ? (
                        <Ionicons name="star" size={14} color={colors.amber} />
                      ) : null}
                      <Text style={[typeStyle("base", { weight: "500" }), { color: colors.ink }]}>
                        {guest}
                      </Text>
                    </View>
                    <View style={styles.metaRow}>
                      <Ionicons name="people-outline" size={14} color={colors.ink2} />
                      <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                        {t("host.partyShort", { party: reservation.partySize })}
                      </Text>
                      <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{source}</Text>
                      {reservation.tableLabel ? (
                        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                          {t("host.tableAt", { label: tableLabel })}
                        </Text>
                      ) : null}
                    </View>
                    {allergy ? (
                      <View style={styles.allergyLine}>
                        <Ionicons name="warning-outline" size={14} color={colors.amber} />
                        <Text
                          style={[typeStyle("2xs", { weight: "600" }), { color: colors.amber }]}
                        >
                          {allergy.allergen}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export interface WaitlistRailProps {
  entries: HostBoardWaitlistEntry[];
  nowMs: number;
  selectedWaitlistId?: string | null;
  suggestions?: HostBoardWaitlistSuggestion[];
  onSelectWaitlist: (entryId: string) => void;
  onSuggestionPress?: (suggestion: HostBoardWaitlistSuggestion) => void;
}

/**
 * Waitlist rail (DESIGN.md 7.17 / 9.4): sorted by longest wait then party
 * size, quotes always shown as a range, elapsed refreshed from the server
 * clock, overdue parties tinted amber with an icon + En retard label.
 */
export function WaitlistRail({
  entries,
  nowMs,
  selectedWaitlistId,
  suggestions = [],
  onSelectWaitlist,
  onSuggestionPress,
}: WaitlistRailProps) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const sorted = useMemo(() => sortWaitlist(entries, nowMs), [entries, nowMs]);
  const suggestion = suggestions[0];

  return (
    <View style={[styles.rail, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <RailHeader
        title={t("tablet.hostRailWaitlist")}
        count={entries.length}
        countLabel={t("host.waitlistCountAria", { count: entries.length })}
      />
      {suggestion ? (
        <View
          style={[
            styles.suggestionCard,
            { backgroundColor: colors.mossSoft, borderColor: colors.moss },
          ]}
        >
          <Text style={[typeStyle("2xs", { weight: "600" }), { color: colors.ink }]}>
            {t("host.suggestionTitle")}
          </Text>
          <Text style={[typeStyle("xs"), { color: colors.ink }]}>
            {t("host.suggestionBody", {
              table: suggestion.tableLabel,
              seats: suggestion.tableSeats,
              party: suggestion.partySize,
              minutes: suggestion.waitMin,
            })}
          </Text>
          {onSuggestionPress ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("host.suggestionTitle")}
              onPress={() => onSuggestionPress(suggestion)}
              style={[
                styles.suggestionButton,
                { backgroundColor: colors.moss, borderColor: colors.moss },
              ]}
            >
              <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.inkInverse }]}>
                {t("host.actionSeat")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {entries.length === 0 ? (
        <RailEmpty
          icon="people-outline"
          title={t("tablet.hostRailWaitlistEmpty")}
          body={t("tablet.hostRailWaitlistBody")}
        />
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {sorted.map((entry) => {
            const selected = entry.id === selectedWaitlistId;
            const overdue = isWaitlistOverdue(entry, nowMs);
            const guest = entry.guestName ?? t("host.guestWalkIn");
            const elapsedCompact = formatElapsedCompact(
              waitlistElapsedSeconds(entry.createdAt, nowMs),
            );
            const statusLabel = overdue
              ? t("host.waitlistOverdue")
              : t("host.waitlistStatusWaiting");
            const aria = t("host.waitlistRowAria", {
              guest,
              party: t("host.partyAria", { party: entry.partySize }),
              elapsed: elapsedCompact,
              min: entry.quotedMin,
              max: entry.quotedMax,
              status: statusLabel,
            });
            return (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                accessibilityLabel={aria}
                accessibilityState={{ selected }}
                onPress={() => onSelectWaitlist(entry.id)}
                style={[
                  styles.partyRow,
                  {
                    backgroundColor: selected
                      ? colors.accentSoft
                      : overdue
                        ? colors.amberSoft
                        : colors.surfaceRaised,
                    borderColor: selected ? colors.accent : overdue ? colors.amber : colors.line,
                  },
                ]}
              >
                <View style={styles.rowTop}>
                  <View style={styles.metaRow}>
                    <Ionicons name="time-outline" size={14} color={colors.ink2} />
                    <Text
                      style={[
                        typeStyle("sm", { weight: "600", tabular: true }),
                        { color: colors.ink },
                      ]}
                    >
                      {elapsedCompact}
                    </Text>
                  </View>
                  <Text
                    style={[
                      typeStyle("sm", { weight: "600", tabular: true }),
                      { color: colors.ink },
                    ]}
                  >
                    {t("host.waitlistQuote", {
                      min: entry.quotedMin,
                      max: entry.quotedMax,
                    })}
                  </Text>
                </View>
                <View style={styles.guestLine}>
                  {entry.vip ? <Ionicons name="star" size={14} color={colors.amber} /> : null}
                  <Text style={[typeStyle("base", { weight: "500" }), { color: colors.ink }]}>
                    {guest}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Ionicons name="people-outline" size={14} color={colors.ink2} />
                  <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                    {t("host.partyShort", { party: entry.partySize })}
                  </Text>
                  {overdue ? (
                    <>
                      <Ionicons name="alert-circle-outline" size={14} color={colors.amber} />
                      <Text style={[typeStyle("2xs", { weight: "600" }), { color: colors.amber }]}>
                        {t("host.waitlistOverdue")}
                      </Text>
                    </>
                  ) : null}
                </View>
                {entry.allergies.length > 0 ? (
                  <View style={styles.allergyLine}>
                    <Ionicons name="warning-outline" size={14} color={colors.amber} />
                    <Text style={[typeStyle("2xs", { weight: "600" }), { color: colors.amber }]}>
                      {entry.allergies[0]?.allergen}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  suggestionCard: {
    gap: spacing[2],
    padding: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  suggestionButton: {
    minHeight: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[4],
  },
  rail: {
    flex: 1,
    minHeight: 0,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
    paddingTop: spacing[5],
    paddingBottom: spacing[4],
    gap: spacing[4],
  },
  railHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    minHeight: spacing[8],
  },
  countBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[3],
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
  list: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    gap: spacing[4],
    paddingBottom: spacing[4],
  },
  slotGroup: {
    gap: spacing[3],
  },
  partyRow: {
    minHeight: 72,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    gap: spacing[2],
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    flexShrink: 1,
  },
  guestLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  allergyLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  emptyBlock: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    padding: spacing[5],
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centerText: {
    textAlign: "center",
  },
});
