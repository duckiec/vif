import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { isSeatable } from "../../features/host/model";
import type {
  HostBoardFloor,
  HostBoardReservation,
  HostBoardSnapshot,
  HostBoardTable,
  HostBoardWaitlistEntry,
} from "../../features/host/types";
import type { HostBoardError, MutationOutcome } from "../../features/host/use-host-board";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { FieldLabel, HostButton, HostSheet, InlineNotice } from "./primitives";

export type HostSheetState =
  | { kind: "seat"; tableId?: string; reservationId?: string; waitlistId?: string }
  | { kind: "transfer"; tableId: string }
  | { kind: "merge"; tableId: string }
  | { kind: "block"; tableId: string; blocked: boolean }
  | { kind: "move-reservation"; reservationId: string }
  | { kind: "cancel-reservation"; reservationId: string }
  | { kind: "no-show-reservation"; reservationId: string }
  | { kind: "call-waitlist"; waitlistId: string };

export type HostSheetResult =
  | { kind: "seat"; tableId: string }
  | { kind: "transfer"; targetTableId: string }
  | { kind: "merge"; targetTableId: string }
  | { kind: "block"; tableId: string }
  | { kind: "move-reservation"; reservationId: string }
  | { kind: "cancel-reservation"; reservationId: string }
  | { kind: "no-show-reservation"; reservationId: string }
  | { kind: "call-waitlist"; waitlistId: string };

export interface HostSheetsProps {
  board: HostBoardSnapshot;
  sheet: HostSheetState | null;
  onClose: () => void;
  onSeat: (input: {
    tableId: string;
    covers: number;
    serverId: string | null;
    reservationId: string | null;
    waitlistEntryId: string | null;
  }) => Promise<MutationOutcome>;
  onTransfer: (fromTableId: string, toTableId: string) => Promise<MutationOutcome>;
  onMerge: (sourceTableId: string, targetTableId: string) => Promise<MutationOutcome>;
  onBlock: (tableId: string, blocked: boolean, reason?: string) => Promise<MutationOutcome>;
  onMoveReservation: (reservationId: string, startAt: string) => Promise<MutationOutcome>;
  onCancelReservation: (reservationId: string, reason?: string) => Promise<MutationOutcome>;
  onNoShowReservation: (reservationId: string) => Promise<MutationOutcome>;
  onCallWaitlist: (waitlistId: string) => Promise<MutationOutcome>;
  onDone: (result: HostSheetResult) => void;
}

type Translate = ReturnType<typeof useI18n>["t"];

function mapHostError(error: HostBoardError, t: Translate): string {
  const code = error.fieldCode ?? error.code;
  switch (code) {
    case "table_dirty":
      return t("host.errorTableDirty");
    case "table_cleaning":
      return t("host.errorTableCleaning");
    case "table_blocked":
      return t("host.errorTableBlocked");
    case "session_already_open":
      return t("host.errorSessionAlreadyOpen");
    case "merge_payments_exist":
      return t("host.errorMergePayments");
    case "merge_check_split":
      return t("host.errorMergeSplit");
    case "merge_check_closed":
      return t("host.errorMergeClosed");
    case "grace_period":
      return t("host.errorGracePeriod");
    case "table_conflict":
    case "slot_unavailable":
    case "pacing_limit":
      return t("host.moveConflict");
    case "reservation_unavailable":
      return t("host.errorReservationUnavailable");
    case "reservation_not_found":
      return t("host.errorReservationNotFound");
    case "consent_required":
    case "phone_required":
      return t("host.waitlistCallUnavailable");
    case "offline_blocked":
      return t("sync.reservationsOffline");
    default:
      return error.code === "network" || error.status === 0
        ? t("host.errorNetwork")
        : t("host.errorGeneric");
  }
}

function findTable(board: HostBoardSnapshot, tableId: string): HostBoardTable | null {
  for (const floor of board.floors) {
    const table = floor.tables.find((candidate) => candidate.id === tableId);
    if (table) {
      return table;
    }
  }
  return null;
}

function findFloorForTable(board: HostBoardSnapshot, table: HostBoardTable): HostBoardFloor | null {
  return board.floors.find((floor) => floor.id === table.floorId) ?? null;
}

function suggestedServerId(board: HostBoardSnapshot, tableId: string | null): string | null {
  if (!tableId) {
    return null;
  }
  const table = findTable(board, tableId);
  if (!table) {
    return null;
  }
  const floor = findFloorForTable(board, table);
  const balance = floor?.sectionBalances.find((candidate) => candidate.id === table.sectionId);
  return balance?.servers[0]?.id ?? null;
}

function freeTables(board: HostBoardSnapshot): HostBoardTable[] {
  return board.floors.flatMap((floor) =>
    floor.tables.filter((table) => table.session === null && isSeatable(table.status)),
  );
}

function seatedTables(board: HostBoardSnapshot): HostBoardTable[] {
  return board.floors.flatMap((floor) => floor.tables.filter((table) => table.session !== null));
}

function OptionChip({
  label,
  selected,
  onPress,
  visual,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  visual?: string;
}) {
  const { colors } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionChip,
        {
          backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised,
          borderColor: selected ? colors.accent : colors.line,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
        {visual ?? label}
      </Text>
    </Pressable>
  );
}

function SeatSheet({
  board,
  sheet,
  onClose,
  onSeat,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "seat" }>;
  onClose: () => void;
  onSeat: HostSheetsProps["onSeat"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t, formatTime } = useI18n();
  const { colors } = usePreferences();
  const reservation: HostBoardReservation | null = sheet.reservationId
    ? (board.reservations.find((entry) => entry.id === sheet.reservationId) ?? null)
    : null;
  const waitlist: HostBoardWaitlistEntry | null = sheet.waitlistId
    ? (board.waitlist.find((entry) => entry.id === sheet.waitlistId) ?? null)
    : null;
  const availableTables = useMemo(() => freeTables(board), [board]);
  const initialParty = reservation?.partySize ?? waitlist?.partySize ?? 2;
  const [covers, setCovers] = useState(Math.min(20, Math.max(1, initialParty)));
  const [tableId, setTableId] = useState<string | null>(() => {
    if (sheet.tableId && availableTables.some((table) => table.id === sheet.tableId)) {
      return sheet.tableId;
    }
    if (reservation?.tableId && availableTables.some((table) => table.id === reservation.tableId)) {
      return reservation.tableId;
    }
    const suitable = availableTables.find((table) => table.seats >= initialParty);
    if (suitable) {
      return suitable.id;
    }
    return availableTables[0]?.id ?? null;
  });
  const [serverId, setServerId] = useState<string | null>(() => suggestedServerId(board, tableId));
  const [serverTouched, setServerTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!serverTouched) {
      setServerId(suggestedServerId(board, tableId));
    }
  }, [board, serverTouched, tableId]);

  const selectedTable = tableId ? findTable(board, tableId) : null;
  const guestName = reservation?.guestName ?? waitlist?.guestName ?? t("host.guestWalkIn");
  const summaryTime = reservation
    ? t("host.partySummary", {
        guest: reservation.guestName ?? t("host.guestWalkIn"),
        party: t("host.partyShort", { party: reservation.partySize }),
        time: formatTime(new Date(reservation.startAt)),
      })
    : waitlist
      ? t("host.partySummary", {
          guest: waitlist.guestName ?? t("host.guestWalkIn"),
          party: t("host.partyShort", { party: waitlist.partySize }),
          time: t("host.waitlistQuote", {
            min: waitlist.quotedMin,
            max: waitlist.quotedMax,
          }),
        })
      : t("host.seatWalkIn");

  const submit = async (): Promise<void> => {
    if (!tableId || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onSeat({
      tableId,
      covers,
      serverId,
      reservationId: reservation?.id ?? null,
      waitlistEntryId: waitlist?.id ?? null,
    });
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "seat", tableId });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.seatTitle")}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.seatSubmitting") : t("host.seatSubmit")}
            icon="people-outline"
            variant="primary"
            size="lg"
            disabled={submitting || !selectedTable}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
        ]}
      >
        <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
          {summaryTime}
        </Text>
        {reservation?.vip || waitlist?.vip ? (
          <View style={styles.inlineRow}>
            <Ionicons name="star" size={16} color={colors.amber} />
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {t("host.vip")}
            </Text>
          </View>
        ) : null}
        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
          {t("host.seatGuestLabel")}: {guestName}
        </Text>
      </View>

      {error ? <InlineNotice message={error} tone="error" /> : null}

      <View style={styles.fieldGroup}>
        <FieldLabel>{t("tablet.coversLabel")}</FieldLabel>
        <View style={styles.stepperRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("host.decreaseCovers")}
            accessibilityState={{ disabled: covers <= 1 || submitting }}
            disabled={covers <= 1 || submitting}
            onPress={() => setCovers((value) => Math.max(1, value - 1))}
            style={[
              styles.stepperButton,
              { backgroundColor: colors.surfaceRaised, borderColor: colors.lineStrong },
            ]}
          >
            <Ionicons name="remove-outline" size={20} color={colors.ink} />
          </Pressable>
          <Text
            accessibilityLabel={t("host.partyAria", { party: covers })}
            style={[typeStyle("2xl", { weight: "600", tabular: true }), { color: colors.ink }]}
          >
            {covers}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("host.increaseCovers")}
            accessibilityState={{ disabled: covers >= 20 || submitting }}
            disabled={covers >= 20 || submitting}
            onPress={() => setCovers((value) => Math.min(20, value + 1))}
            style={[
              styles.stepperButton,
              { backgroundColor: colors.surfaceRaised, borderColor: colors.lineStrong },
            ]}
          >
            <Ionicons name="add-outline" size={20} color={colors.ink} />
          </Pressable>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <FieldLabel>{t("host.seatChooseTable")}</FieldLabel>
        {availableTables.length === 0 ? (
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("host.seatNoTable")}</Text>
        ) : (
          <View style={styles.optionsWrap}>
            {availableTables.map((table) => (
              <OptionChip
                key={table.id}
                label={t("host.tableOptionAria", {
                  label: table.label,
                  seats: table.seats,
                })}
                visual={`${table.label} \u00b7 ${t("host.seatShort", { count: table.seats })}`}
                selected={table.id === tableId}
                onPress={() => setTableId(table.id)}
              />
            ))}
          </View>
        )}
      </View>

      <View style={styles.fieldGroup}>
        <FieldLabel>{t("host.seatServerLabel")}</FieldLabel>
        <View style={styles.optionsWrap}>
          <OptionChip
            label={t("host.seatNoServer")}
            visual={t("host.seatNoServer")}
            selected={serverId === null}
            onPress={() => {
              setServerTouched(true);
              setServerId(null);
            }}
          />
          {board.servers.map((server) => (
            <OptionChip
              key={server.id}
              label={server.name}
              selected={serverId === server.id}
              onPress={() => {
                setServerTouched(true);
                setServerId(server.id);
              }}
            />
          ))}
        </View>
      </View>

      {selectedTable ? (
        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
          {t("host.tableAt", { label: selectedTable.label })}
        </Text>
      ) : null}
    </HostSheet>
  );
}

function TransferSheet({
  board,
  sheet,
  onClose,
  onTransfer,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "transfer" }>;
  onClose: () => void;
  onTransfer: HostSheetsProps["onTransfer"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const source = findTable(board, sheet.tableId);
  const targets = useMemo(
    () => freeTables(board).filter((table) => table.id !== sheet.tableId),
    [board, sheet.tableId],
  );
  const [targetId, setTargetId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!source) {
    return null;
  }

  const submit = async (): Promise<void> => {
    if (!targetId || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onTransfer(source.id, targetId);
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "transfer", targetTableId: targetId });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.transferTitle", { label: source.label })}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.transferSubmitting") : t("host.transferSubmit")}
            icon="swap-horizontal-outline"
            variant="primary"
            size="lg"
            disabled={submitting || targetId === null}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{t("host.transferBody")}</Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
      <View style={styles.fieldGroup}>
        <FieldLabel>{t("host.transferTargetLabel")}</FieldLabel>
        {targets.length === 0 ? (
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
            {t("host.noTransferTargets")}
          </Text>
        ) : (
          <View style={styles.optionsWrap}>
            {targets.map((table) => (
              <OptionChip
                key={table.id}
                label={t("host.transferOptionAria", { label: table.label })}
                visual={`${table.label} \u00b7 ${t("host.seatShort", { count: table.seats })}`}
                selected={table.id === targetId}
                onPress={() => setTargetId(table.id)}
              />
            ))}
          </View>
        )}
      </View>
    </HostSheet>
  );
}

function MergeSheet({
  board,
  sheet,
  onClose,
  onMerge,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "merge" }>;
  onClose: () => void;
  onMerge: HostSheetsProps["onMerge"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const source = findTable(board, sheet.tableId);
  const targets = useMemo(
    () => seatedTables(board).filter((table) => table.id !== sheet.tableId),
    [board, sheet.tableId],
  );
  const [targetId, setTargetId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!source) {
    return null;
  }

  const submit = async (): Promise<void> => {
    if (!targetId || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onMerge(source.id, targetId);
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "merge", targetTableId: targetId });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.mergeTitle", { label: source.label })}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.mergeSubmitting") : t("host.mergeSubmit")}
            icon="git-merge-outline"
            variant="primary"
            size="lg"
            disabled={submitting || targetId === null}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{t("host.mergeBody")}</Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
      <View style={styles.fieldGroup}>
        <FieldLabel>{t("host.mergeTargetLabel")}</FieldLabel>
        {targets.length === 0 ? (
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("host.noMergeTargets")}</Text>
        ) : (
          <View style={styles.optionsWrap}>
            {targets.map((table) => (
              <OptionChip
                key={table.id}
                label={t("host.mergeOptionAria", {
                  source: source.label,
                  target: table.label,
                })}
                visual={`${table.label} \u00b7 ${table.session?.covers ?? 0}`}
                selected={table.id === targetId}
                onPress={() => setTargetId(table.id)}
              />
            ))}
          </View>
        )}
      </View>
    </HostSheet>
  );
}

function BlockSheet({
  board,
  sheet,
  onClose,
  onBlock,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "block" }>;
  onClose: () => void;
  onBlock: HostSheetsProps["onBlock"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const table = findTable(board, sheet.tableId);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!table) {
    return null;
  }

  const trimmed = reason.trim();
  const blocked = sheet.blocked;
  const title = blocked
    ? t("host.blockTitle", { label: table.label })
    : t("host.unblockTitle", { label: table.label });
  const body = blocked ? t("host.blockBody") : t("host.unblockBody");
  const valid = !blocked || trimmed.length >= 3;

  const submit = async (): Promise<void> => {
    if (submitting || !valid) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onBlock(table.id, blocked, blocked ? trimmed : undefined);
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "block", tableId: table.id });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={title}
      width={460}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={
              blocked
                ? submitting
                  ? t("host.blockSubmitting")
                  : t("host.blockSubmit")
                : submitting
                  ? t("host.unblockSubmitting")
                  : t("host.unblockSubmit")
            }
            icon={blocked ? "ban-outline" : "lock-open-outline"}
            variant="primary"
            size="lg"
            disabled={submitting || !valid}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{body}</Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
      {blocked ? (
        <View style={styles.fieldGroup}>
          <FieldLabel>{t("host.blockReasonLabel")}</FieldLabel>
          <TextInput
            accessibilityLabel={t("host.blockReasonLabel")}
            value={reason}
            onChangeText={setReason}
            placeholder={t("host.blockReasonPlaceholder")}
            placeholderTextColor={colors.ink2}
            multiline
            style={[
              styles.reasonInput,
              typeStyle("md"),
              {
                color: colors.ink,
                backgroundColor: colors.surfaceSunken,
                borderColor: trimmed.length >= 3 ? colors.lineStrong : colors.amber,
              },
            ]}
          />
          {trimmed.length < 3 ? (
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
              {t("host.blockReasonRequired")}
            </Text>
          ) : null}
        </View>
      ) : null}
    </HostSheet>
  );
}

function MoveReservationSheet({
  board,
  sheet,
  onClose,
  onMoveReservation,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "move-reservation" }>;
  onClose: () => void;
  onMoveReservation: HostSheetsProps["onMoveReservation"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t, formatTime } = useI18n();
  const { colors } = usePreferences();
  const reservation = board.reservations.find((entry) => entry.id === sheet.reservationId) ?? null;
  const [deltaMinutes, setDeltaMinutes] = useState(15);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!reservation) {
    return null;
  }
  const deltas = [-30, -15, 15, 30, 45, 60];
  const base = new Date(reservation.startAt);
  const target = new Date(base.getTime() + deltaMinutes * 60_000);
  const guest = reservation.guestName ?? t("host.guestWalkIn");

  const submit = async (): Promise<void> => {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onMoveReservation(reservation.id, target.toISOString());
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "move-reservation", reservationId: reservation.id });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.moveTitle")}
      width={460}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.moveSubmitting") : t("host.moveSubmit")}
            icon="time-outline"
            variant="primary"
            size="lg"
            disabled={submitting}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
        {t("host.moveBody", { guest })}
      </Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
      <View style={styles.fieldGroup}>
        <FieldLabel>{t("host.moveTimeLabel")}</FieldLabel>
        <View style={styles.inlineRow}>
          <Text style={[typeStyle("sm", { tabular: true }), { color: colors.ink2 }]}>
            {formatTime(base)}
          </Text>
          <Ionicons name="arrow-forward" size={16} color={colors.ink2} />
          <Text style={[typeStyle("lg", { weight: "600", tabular: true }), { color: colors.ink }]}>
            {formatTime(target)}
          </Text>
        </View>
        <View style={styles.optionsWrap}>
          {deltas.map((delta) => (
            <OptionChip
              key={delta}
              label={t("host.moveTimeOption", { minutes: delta })}
              visual={formatTime(new Date(base.getTime() + delta * 60_000))}
              selected={deltaMinutes === delta}
              onPress={() => setDeltaMinutes(delta)}
            />
          ))}
        </View>
      </View>
    </HostSheet>
  );
}

function CancelReservationSheet({
  board,
  sheet,
  onClose,
  onCancelReservation,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "cancel-reservation" }>;
  onClose: () => void;
  onCancelReservation: HostSheetsProps["onCancelReservation"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const reservation = board.reservations.find((entry) => entry.id === sheet.reservationId) ?? null;
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!reservation) {
    return null;
  }
  const guest = reservation.guestName ?? t("host.guestWalkIn");

  const submit = async (): Promise<void> => {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const trimmed = reason.trim();
    const outcome = await onCancelReservation(
      reservation.id,
      trimmed.length > 0 ? trimmed : undefined,
    );
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "cancel-reservation", reservationId: reservation.id });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.cancelTitle")}
      width={460}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.cancelSubmitting") : t("host.cancelSubmit")}
            icon="close-circle-outline"
            variant="danger"
            size="lg"
            disabled={submitting}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
        {t("host.cancelBody", { guest })}
      </Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
      <View style={styles.fieldGroup}>
        <FieldLabel>{t("host.cancelReasonLabel")}</FieldLabel>
        <TextInput
          accessibilityLabel={t("host.cancelReasonLabel")}
          value={reason}
          onChangeText={setReason}
          placeholderTextColor={colors.ink2}
          style={[
            styles.reasonInput,
            typeStyle("md"),
            {
              color: colors.ink,
              backgroundColor: colors.surfaceSunken,
              borderColor: colors.line,
            },
          ]}
        />
      </View>
    </HostSheet>
  );
}

function NoShowReservationSheet({
  board,
  sheet,
  onClose,
  onNoShowReservation,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "no-show-reservation" }>;
  onClose: () => void;
  onNoShowReservation: HostSheetsProps["onNoShowReservation"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const reservation = board.reservations.find((entry) => entry.id === sheet.reservationId) ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!reservation) {
    return null;
  }
  const guest = reservation.guestName ?? t("host.guestWalkIn");

  const submit = async (): Promise<void> => {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onNoShowReservation(reservation.id);
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "no-show-reservation", reservationId: reservation.id });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.noShowTitle")}
      width={460}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.noShowSubmitting") : t("host.noShowSubmit")}
            icon="person-remove-outline"
            variant="danger"
            size="lg"
            disabled={submitting}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
        {t("host.noShowBody", { guest })}
      </Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
    </HostSheet>
  );
}

function CallWaitlistSheet({
  board,
  sheet,
  onClose,
  onCallWaitlist,
  onDone,
}: {
  board: HostBoardSnapshot;
  sheet: Extract<HostSheetState, { kind: "call-waitlist" }>;
  onClose: () => void;
  onCallWaitlist: HostSheetsProps["onCallWaitlist"];
  onDone: HostSheetsProps["onDone"];
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const entry = board.waitlist.find((candidate) => candidate.id === sheet.waitlistId) ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!entry) {
    return null;
  }
  const guest = entry.guestName ?? t("host.guestWalkIn");

  const submit = async (): Promise<void> => {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const outcome = await onCallWaitlist(entry.id);
    setSubmitting(false);
    if (outcome.ok) {
      onDone({ kind: "call-waitlist", waitlistId: entry.id });
    } else if (outcome.error) {
      setError(mapHostError(outcome.error, t));
    }
  };

  return (
    <HostSheet
      title={t("host.callTitle")}
      width={420}
      footer={
        <>
          <HostButton label={t("host.cancel")} onPress={onClose} disabled={submitting} />
          <HostButton
            label={submitting ? t("host.callSubmitting") : t("host.callSubmit")}
            icon="chatbubble-ellipses-outline"
            variant="primary"
            size="lg"
            disabled={submitting}
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
        {t("host.callBody", { guest })}
      </Text>
      {error ? <InlineNotice message={error} tone="error" /> : null}
    </HostSheet>
  );
}

export function HostSheets({
  board,
  sheet,
  onClose,
  onSeat,
  onTransfer,
  onMerge,
  onBlock,
  onMoveReservation,
  onCancelReservation,
  onNoShowReservation,
  onCallWaitlist,
  onDone,
}: HostSheetsProps) {
  if (!sheet) {
    return null;
  }
  if (sheet.kind === "seat") {
    return (
      <SeatSheet board={board} sheet={sheet} onClose={onClose} onSeat={onSeat} onDone={onDone} />
    );
  }
  if (sheet.kind === "transfer") {
    return (
      <TransferSheet
        board={board}
        sheet={sheet}
        onClose={onClose}
        onTransfer={onTransfer}
        onDone={onDone}
      />
    );
  }
  if (sheet.kind === "merge") {
    return (
      <MergeSheet board={board} sheet={sheet} onClose={onClose} onMerge={onMerge} onDone={onDone} />
    );
  }
  if (sheet.kind === "move-reservation") {
    return (
      <MoveReservationSheet
        board={board}
        sheet={sheet}
        onClose={onClose}
        onMoveReservation={onMoveReservation}
        onDone={onDone}
      />
    );
  }
  if (sheet.kind === "cancel-reservation") {
    return (
      <CancelReservationSheet
        board={board}
        sheet={sheet}
        onClose={onClose}
        onCancelReservation={onCancelReservation}
        onDone={onDone}
      />
    );
  }
  if (sheet.kind === "no-show-reservation") {
    return (
      <NoShowReservationSheet
        board={board}
        sheet={sheet}
        onClose={onClose}
        onNoShowReservation={onNoShowReservation}
        onDone={onDone}
      />
    );
  }
  if (sheet.kind === "call-waitlist") {
    return (
      <CallWaitlistSheet
        board={board}
        sheet={sheet}
        onClose={onClose}
        onCallWaitlist={onCallWaitlist}
        onDone={onDone}
      />
    );
  }
  return (
    <BlockSheet board={board} sheet={sheet} onClose={onClose} onBlock={onBlock} onDone={onDone} />
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  inlineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  fieldGroup: {
    gap: spacing[3],
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[6],
  },
  stepperButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  optionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  optionChip: {
    minHeight: touch.minimum,
    paddingHorizontal: spacing[5],
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reasonInput: {
    minHeight: 88,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    textAlignVertical: "top",
  },
});
