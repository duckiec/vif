"use client";

import { Button, Card, Dialog, Input, SegmentedControl } from "@vif/ui";
import { Phone, Plus, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  BookReservation,
  BookTable,
  ReservationBook as ReservationBookData,
  WaitlistEntry,
  WaitlistResponse,
  WaitlistSuggestion,
} from "@/features/reservations/types";

const ROW_HEIGHT = 32;
const GUTTER_WIDTH = 72;
const COLUMN_WIDTH = 144;
const HEADER_HEIGHT = 40;

type ServiceFilter = "all" | "dinner" | "brunch";
type Notice = { tone: "success" | "error"; message: string };

interface ApiProblem {
  code?: string;
  errors?: Array<{ field?: string; code?: string; message?: string }>;
}

type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string | null; fieldCode: string | null };

async function requestJson<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
    if (!response.ok) {
      let problem: ApiProblem = {};
      try {
        problem = (await response.json()) as ApiProblem;
      } catch {
        problem = {};
      }
      const first = Array.isArray(problem.errors) ? problem.errors[0] : undefined;
      return {
        ok: false,
        status: response.status,
        code: typeof problem.code === "string" ? problem.code : null,
        fieldCode: first?.code ?? null,
      };
    }
    const data = (await response.json()) as T;
    return { ok: true, status: response.status, data };
  } catch {
    return { ok: false, status: 0, code: "network", fieldCode: null };
  }
}

function localMinutesOf(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

function localDateOf(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const read = (type: string): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function localTimeOf(iso: string, timeZone: string): string {
  const minutes = localMinutesOf(iso, timeZone);
  const hour = Math.floor(minutes / 60);
  return `${String(hour).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function minutesToHHMM(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${String(hour).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function formatTime(iso: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

function formatDateTime(iso: string, locale: string, timeZone: string): string {
  const date = new Date(iso);
  return `${new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date)} ${new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)}`;
}

export interface ReservationBookProps {
  venueId: string;
  venueName: string;
  timezone: string;
  initialDate: string;
  canManage: boolean;
}

export function ReservationBook({
  venueId,
  venueName,
  timezone,
  initialDate,
  canManage,
}: ReservationBookProps) {
  const t = useTranslations("reservations");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();

  const [date, setDate] = useState(initialDate);
  const [service, setService] = useState<ServiceFilter>("all");
  const [section, setSection] = useState("all");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"reservations" | "waitlist">("reservations");
  const [reloadKey, setReloadKey] = useState(0);
  const [waitlistKey, setWaitlistKey] = useState(0);

  const [book, setBook] = useState<ReservationBookData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [waitlist, setWaitlist] = useState<WaitlistResponse | null>(null);
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [waitlistBusy, setWaitlistBusy] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [newBusy, setNewBusy] = useState(false);
  const [newError, setNewError] = useState<string | null>(null);
  const [newForm, setNewForm] = useState({
    date: initialDate,
    time: "19:00",
    partySize: "2",
    guestName: "",
    phone: "",
    email: "",
    notes: "",
  });

  const [moveState, setMoveState] = useState<{
    reservation: BookReservation;
    date: string;
    time: string;
    tableId: string;
  } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<BookReservation | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [noShowTarget, setNoShowTarget] = useState<BookReservation | null>(null);
  const [noShowOverride, setNoShowOverride] = useState(false);
  const [noShowReason, setNoShowReason] = useState("");
  const [noShowError, setNoShowError] = useState<string | null>(null);
  const [noShowBusy, setNoShowBusy] = useState(false);

  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistBusyForm, setWaitlistBusyForm] = useState(false);
  const [waitlistFormError, setWaitlistFormError] = useState<string | null>(null);
  const [waitlistForm, setWaitlistForm] = useState({
    guestName: "",
    phone: "",
    partySize: "2",
    notes: "",
  });

  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    reservation: BookReservation;
    startX: number;
    startY: number;
    dragging: boolean;
  } | null>(null);

  const mapProblem = useCallback(
    (
      result: { status: number; code: string | null; fieldCode: string | null },
      variant: "generic" | "move" | "call" = "generic",
    ): string => {
      const fieldCode = result.fieldCode ?? "";
      if (variant === "move" && (fieldCode === "table_conflict" || fieldCode === "pacing_limit")) {
        return t("moveConflict");
      }
      if (
        fieldCode === "table_conflict" ||
        fieldCode === "slot_unavailable" ||
        fieldCode === "pacing_limit"
      ) {
        return t("errorConflict");
      }
      if (fieldCode === "grace_period") {
        return t("errorGracePeriod");
      }
      if (fieldCode === "undo_window_expired") {
        return t("noShowUndoExpired");
      }
      if (fieldCode === "no_table") {
        return t("errorNoTable");
      }
      if (fieldCode === "consent_required" || fieldCode === "phone_required") {
        return variant === "call" ? t("waitlistCallDenied") : t("errorGeneric");
      }
      if (fieldCode === "approval_required") {
        return t("detailApproval");
      }
      return t("errorGeneric");
    },
    [t],
  );

  useEffect(() => {
    if (reloadKey < 0) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    if (date) {
      params.set("date", date);
    }
    if (service !== "all") {
      params.set("service", service);
    }
    if (section !== "all") {
      params.set("section", section);
    }
    if (search.trim()) {
      params.set("search", search.trim());
    }
    const timer = setTimeout(
      () => {
        void requestJson<ReservationBookData>(
          `/api/venues/${encodeURIComponent(venueId)}/reservations?${params.toString()}`,
        ).then((result) => {
          if (cancelled) {
            return;
          }
          if (result.ok) {
            setBook(result.data);
          } else {
            setLoadError(tErrors("body"));
          }
          setLoading(false);
        });
      },
      search.trim() ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [venueId, date, service, section, search, reloadKey, tErrors]);

  useEffect(() => {
    if (activeTab !== "waitlist" || waitlistKey < 0) {
      return;
    }
    let cancelled = false;
    setWaitlistLoading(true);
    setWaitlistError(null);
    void requestJson<WaitlistResponse>(
      `/api/venues/${encodeURIComponent(venueId)}/waitlist?status=waiting`,
    ).then((result) => {
      if (cancelled) {
        return;
      }
      if (result.ok) {
        setWaitlist(result.data);
      } else {
        setWaitlistError(t("errorLoad"));
      }
      setWaitlistLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, venueId, waitlistKey, t]);

  const selected = useMemo(
    () => book?.reservations.find((reservation) => reservation.id === selectedId) ?? null,
    [book, selectedId],
  );

  const statusLabel = useCallback(
    (status: string): string => {
      switch (status) {
        case "pending":
          return t("statusPending");
        case "confirmed":
          return t("statusConfirmed");
        case "seated":
          return t("statusSeated");
        case "completed":
          return t("statusCompleted");
        case "no_show":
          return t("statusNoShow");
        case "cancelled":
          return t("statusCancelled");
        default:
          return status;
      }
    },
    [t],
  );

  const sourceLabel = useCallback(
    (source: string): string => {
      switch (source) {
        case "web":
          return t("sourceWeb");
        case "phone":
          return t("sourcePhone");
        case "walk_in":
          return t("sourceWalkIn");
        case "google":
          return t("sourceGoogle");
        case "partner":
          return t("sourcePartner");
        default:
          return source;
      }
    },
    [t],
  );

  const guestLabel = useCallback(
    (reservation: BookReservation): string => reservation.guest?.name ?? t("detailGuest"),
    [t],
  );

  const sections = useMemo(() => {
    if (!book) {
      return [] as Array<{ code: string; label: string }>;
    }
    const seen = new Map<string, string>();
    for (const table of book.tables) {
      if (!seen.has(table.sectionCode)) {
        seen.set(table.sectionCode, `${table.sectionCode} · ${table.sectionName}`);
      }
    }
    return [...seen.entries()].map(([code, label]) => ({ code, label }));
  }, [book]);

  const visibleTables = useMemo<BookTable[]>(() => {
    if (!book) {
      return [];
    }
    return book.tables.filter((table) => section === "all" || table.sectionCode === section);
  }, [book, section]);

  const timeline = useMemo(() => {
    const fallbackStart = service === "brunch" ? 10 * 60 : 17 * 60;
    const fallbackEnd = service === "brunch" ? 14 * 60 : 22 * 60;
    const window = book?.serviceWindow;
    const startMinute = window?.startMinute ?? fallbackStart;
    const endMinute = window?.endMinute ?? fallbackEnd;
    const rows: number[] = [];
    for (let minute = startMinute; minute < endMinute; minute += 15) {
      rows.push(minute);
    }
    return { startMinute, endMinute, rows };
  }, [book?.serviceWindow, service]);

  const columns = useMemo(
    () => `${GUTTER_WIDTH}px repeat(${Math.max(visibleTables.length, 1)}, ${COLUMN_WIDTH}px)`,
    [visibleTables.length],
  );

  const openNewDialog = () => {
    setNewError(null);
    setNewForm({
      date: book?.serviceDate ?? initialDate,
      time: service === "brunch" ? "11:00" : "19:00",
      partySize: "2",
      guestName: "",
      phone: "",
      email: "",
      notes: "",
    });
    setNewOpen(true);
  };

  const submitNewReservation = async () => {
    setNewBusy(true);
    setNewError(null);
    const partySize = Number(newForm.partySize);
    const payload: Record<string, unknown> = {
      date: newForm.date,
      time: newForm.time,
      partySize,
    };
    if (newForm.guestName.trim()) {
      payload.guestName = newForm.guestName.trim();
    }
    if (newForm.phone.trim()) {
      payload.phone = newForm.phone.trim();
    }
    if (newForm.email.trim()) {
      payload.email = newForm.email.trim();
    }
    if (newForm.notes.trim()) {
      payload.notes = newForm.notes.trim();
    }
    const result = await requestJson<{ reservation: BookReservation }>(
      `/api/venues/${encodeURIComponent(venueId)}/reservations`,
      { method: "POST", body: payload },
    );
    setNewBusy(false);
    if (!result.ok) {
      setNewError(mapProblem(result));
      return;
    }
    setNewOpen(false);
    setSelectedId(result.data.reservation.id);
    setNotice({ tone: "success", message: t("newSuccess") });
    setActiveTab("reservations");
    if (newForm.date !== date) {
      setDate(newForm.date);
    } else {
      setReloadKey((value) => value + 1);
    }
  };

  const runDetailAction = async (action: "seat" | "approve" | "undo") => {
    if (!selected) {
      return;
    }
    setActionBusy(action);
    setNotice(null);
    let result: ApiResult<unknown>;
    if (action === "seat") {
      result = await requestJson(
        `/api/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(selected.id)}/seat`,
        {
          method: "POST",
          body: selected.tableId ? { tableId: selected.tableId } : {},
        },
      );
    } else if (action === "approve") {
      result = await requestJson(
        `/api/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(selected.id)}`,
        { method: "PATCH", body: { status: "confirmed" } },
      );
    } else {
      result = await requestJson(
        `/api/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(selected.id)}`,
        { method: "PATCH", body: { status: "confirmed" } },
      );
    }
    setActionBusy(null);
    if (!result.ok) {
      setNotice({
        tone: "error",
        message:
          action === "undo"
            ? result.fieldCode === "undo_window_expired"
              ? t("noShowUndoExpired")
              : mapProblem(result)
            : mapProblem(result),
      });
      return;
    }
    setNotice({
      tone: "success",
      message:
        action === "seat"
          ? t("seatSuccess")
          : action === "approve"
            ? t("approveSuccess")
            : t("undoSuccess"),
    });
    setReloadKey((value) => value + 1);
  };

  const openMoveDialog = (reservation: BookReservation) => {
    setMoveError(null);
    setMoveState({
      reservation,
      date: localDateOf(reservation.startAt, timezone) || book?.serviceDate || initialDate,
      time: localTimeOf(reservation.startAt, timezone),
      tableId: reservation.tableId ?? "",
    });
  };

  const submitMove = async () => {
    if (!moveState) {
      return;
    }
    setMoving(true);
    setMoveError(null);
    const payload: Record<string, unknown> = {
      date: moveState.date,
      time: moveState.time,
    };
    if (moveState.tableId) {
      payload.tableId = moveState.tableId;
    }
    const result = await requestJson(
      `/api/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(moveState.reservation.id)}`,
      { method: "PATCH", body: payload },
    );
    setMoving(false);
    if (!result.ok) {
      setMoveError(mapProblem(result, "move"));
      return;
    }
    setMoveState(null);
    setNotice({ tone: "success", message: t("moveSuccess") });
    setReloadKey((value) => value + 1);
  };

  const submitCancel = async () => {
    if (!cancelTarget) {
      return;
    }
    setCancelling(true);
    setCancelError(null);
    const payload: Record<string, unknown> = { status: "cancelled" };
    if (cancelReason.trim()) {
      payload.cancelReason = cancelReason.trim();
    }
    const result = await requestJson(
      `/api/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(cancelTarget.id)}`,
      { method: "PATCH", body: payload },
    );
    setCancelling(false);
    if (!result.ok) {
      setCancelError(mapProblem(result));
      return;
    }
    setCancelTarget(null);
    setCancelReason("");
    setNotice({ tone: "success", message: t("cancelSuccess") });
    setReloadKey((value) => value + 1);
  };

  const submitNoShow = async () => {
    if (!noShowTarget) {
      return;
    }
    setNoShowBusy(true);
    setNoShowError(null);
    const payload: Record<string, unknown> = { confirm: true };
    if (noShowOverride) {
      payload.override = true;
      payload.reason = noShowReason.trim();
    }
    const result = await requestJson(
      `/api/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(noShowTarget.id)}/no-show`,
      { method: "POST", body: payload },
    );
    setNoShowBusy(false);
    if (!result.ok) {
      if (result.fieldCode === "grace_period") {
        setNoShowError(t("noShowGrace"));
      } else {
        setNoShowError(mapProblem(result));
      }
      return;
    }
    setNoShowTarget(null);
    setNoShowOverride(false);
    setNoShowReason("");
    setNotice({ tone: "success", message: t("noShowSuccess") });
    setReloadKey((value) => value + 1);
  };

  const submitWaitlistEntry = async () => {
    setWaitlistBusyForm(true);
    setWaitlistFormError(null);
    const payload: Record<string, unknown> = {
      guestName: waitlistForm.guestName.trim(),
      partySize: Number(waitlistForm.partySize),
    };
    if (waitlistForm.phone.trim()) {
      payload.phone = waitlistForm.phone.trim();
    }
    if (waitlistForm.notes.trim()) {
      payload.notes = waitlistForm.notes.trim();
    }
    const result = await requestJson(`/api/venues/${encodeURIComponent(venueId)}/waitlist`, {
      method: "POST",
      body: payload,
    });
    setWaitlistBusyForm(false);
    if (!result.ok) {
      setWaitlistFormError(mapProblem(result));
      return;
    }
    setWaitlistOpen(false);
    setNotice({ tone: "success", message: t("waitlistAdded") });
    setWaitlistKey((value) => value + 1);
    setReloadKey((value) => value + 1);
  };

  const callWaitlist = async (entry: WaitlistEntry) => {
    setWaitlistBusy(`call:${entry.id}`);
    setNotice(null);
    const result = await requestJson(
      `/api/venues/${encodeURIComponent(venueId)}/waitlist/${encodeURIComponent(entry.id)}/call`,
      { method: "POST" },
    );
    setWaitlistBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", message: mapProblem(result, "call") });
      return;
    }
    setNotice({ tone: "success", message: t("waitlistCallSuccess") });
    setWaitlistKey((value) => value + 1);
  };

  const seatWaitlistEntry = async (entryId: string, tableId?: string) => {
    setWaitlistBusy(`seat:${entryId}`);
    setNotice(null);
    const result = await requestJson<{
      entry: WaitlistEntry;
      seating?: { actualWaitMin?: number | null };
    }>(`/api/venues/${encodeURIComponent(venueId)}/waitlist/${encodeURIComponent(entryId)}/seat`, {
      method: "POST",
      body: tableId ? { tableId } : {},
    });
    setWaitlistBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", message: mapProblem(result) });
      return;
    }
    const minutes = result.data.seating?.actualWaitMin ?? result.data.entry.actualWaitMin ?? 0;
    setNotice({
      tone: "success",
      message: t("waitlistSeatSuccess", { minutes }),
    });
    setWaitlistKey((value) => value + 1);
    setReloadKey((value) => value + 1);
  };

  const openMoveAt = useCallback(
    (reservation: BookReservation, clientX: number, clientY: number): boolean => {
      if (!book || !timelineRef.current) {
        return false;
      }
      const rect = timelineRef.current.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top - HEADER_HEIGHT;
      const tableIndex = Math.floor((x - GUTTER_WIDTH) / COLUMN_WIDTH);
      const rowIndex = Math.floor(y / ROW_HEIGHT);
      if (
        tableIndex < 0 ||
        tableIndex >= visibleTables.length ||
        rowIndex < 0 ||
        rowIndex >= timeline.rows.length
      ) {
        return false;
      }
      const table = visibleTables[tableIndex];
      if (!table) {
        return false;
      }
      const targetTime = minutesToHHMM(timeline.startMinute + rowIndex * 15);
      if (
        targetTime === localTimeOf(reservation.startAt, timezone) &&
        table.id === reservation.tableId
      ) {
        return false;
      }
      setMoveError(null);
      setMoveState({
        reservation,
        date: book.serviceDate,
        time: targetTime,
        tableId: table.id,
      });
      return true;
    },
    [book, timeline.rows.length, timeline.startMinute, timezone, visibleTables],
  );

  const handleTimelineDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain") || draggingId;
    setDraggingId(null);
    if (!id || !book) {
      return;
    }
    const reservation = book.reservations.find((entry) => entry.id === id);
    if (reservation) {
      openMoveAt(reservation, event.clientX, event.clientY);
    }
  };

  const handleBlockPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    reservation: BookReservation,
  ) => {
    if (
      event.button !== 0 ||
      !canManage ||
      !["confirmed", "pending"].includes(reservation.status)
    ) {
      return;
    }
    dragRef.current = {
      reservation,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an enhancement; window coordinates still drop correctly.
    }
  };

  const handleBlockPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    if (
      !drag.dragging &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6
    ) {
      drag.dragging = true;
      setDraggingId(drag.reservation.id);
    }
    if (drag.dragging) {
      event.preventDefault();
    }
  };

  const handleBlockPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDraggingId(null);
    if (!drag?.dragging) {
      return;
    }
    if (openMoveAt(drag.reservation, event.clientX, event.clientY)) {
      setSelectedId(drag.reservation.id);
    }
  };

  const gridWidth = GUTTER_WIDTH + Math.max(visibleTables.length, 1) * COLUMN_WIDTH;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ink">{t("reservationsTab")}</h1>
          <p className="text-sm text-ink-2">{venueName}</p>
        </div>
        <Button
          type="button"
          size="lg"
          leadingIcon={<Plus className="size-4" aria-hidden="true" />}
          onClick={openNewDialog}
        >
          {t("newReservation")}
        </Button>
      </div>

      <Card padding="md" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-44">
            <Input
              label={t("toolbarDate")}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              inputSize="md"
            />
          </div>
          <div className="w-full sm:w-48">
            <p className="mb-1.5 text-sm font-medium text-ink">{t("toolbarService")}</p>
            <SegmentedControl
              label={t("toolbarService")}
              value={service}
              size="md"
              options={[
                { value: "all", label: t("serviceAll") },
                { value: "dinner", label: t("serviceDinner") },
                { value: "brunch", label: t("serviceBrunch") },
              ]}
              onValueChange={(value) => {
                if (value === "all" || value === "dinner" || value === "brunch") {
                  setService(value);
                }
              }}
            />
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-40">
            <label htmlFor="reservation-section-filter" className="text-sm font-medium text-ink">
              {t("toolbarSection")}
            </label>
            <select
              id="reservation-section-filter"
              value={section}
              onChange={(event) => setSection(event.target.value)}
              className="vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink"
            >
              <option value="all">{t("sectionAll")}</option>
              {sections.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[200px] flex-1">
            <Input
              label={t("searchLabel")}
              placeholder={t("searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              inputSize="md"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <SegmentedControl
            label={t("reservationsTab")}
            value={activeTab}
            size="md"
            fullWidth={false}
            className="w-64"
            options={[
              { value: "reservations", label: t("reservationsTab") },
              { value: "waitlist", label: t("waitlistTab") },
            ]}
            onValueChange={(value) => {
              if (value === "reservations" || value === "waitlist") {
                setActiveTab(value);
              }
            }}
          />
          {book ? (
            <dl
              aria-label={t("metricsLabel")}
              className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-2"
            >
              <div className="flex items-center gap-1.5">
                <dt>{t("metricsCovers")}</dt>
                <dd className="vif-tabular font-semibold text-ink">
                  {book.metrics.reservedCovers}
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt>{t("metricsNoShow")}</dt>
                <dd className="vif-tabular font-semibold text-ink">{book.metrics.noShowCount}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt>{t("metricsNoShowRate")}</dt>
                <dd className="vif-tabular font-semibold text-ink">
                  {new Intl.NumberFormat(locale, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  }).format(book.metrics.noShowRate)}
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt>{t("metricsWaitlistConversion")}</dt>
                <dd className="vif-tabular font-semibold text-ink">
                  {new Intl.NumberFormat(locale, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  }).format(book.metrics.waitlistConversionRate)}
                </dd>
              </div>
            </dl>
          ) : null}
        </div>
      </Card>

      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm font-medium text-ink ${
            notice.tone === "error" ? "border-red bg-red-soft" : "border-moss bg-moss-soft"
          }`}
        >
          {notice.message}
        </div>
      ) : null}

      {activeTab === "reservations" ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <Card padding="md" className="flex min-w-0 flex-col gap-3">
            {loading ? (
              <p role="status" className="text-sm text-ink-2">
                {tCommon("loading")}
              </p>
            ) : null}
            {loadError ? (
              <div role="alert" className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-red">{loadError}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setReloadKey((value) => value + 1)}
                >
                  {tErrors("retry")}
                </Button>
              </div>
            ) : null}
            {book && !loading ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-ink-2">
                    {canManage ? t("timelineHint") : t("timelineHintReadOnly")}
                  </p>
                  <p className="text-xs text-ink-2">{book.serviceDate}</p>
                </div>
                {book.reservations.length === 0 ? (
                  <p className="rounded-md border border-line bg-surface-sunken px-3 py-4 text-sm text-ink-2">
                    {t("timelineEmpty")}
                  </p>
                ) : null}
                <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                  <div
                    ref={timelineRef}
                    role="application"
                    aria-label={t("timelineLabel")}
                    className="relative select-none"
                    style={{ width: gridWidth }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleTimelineDrop}
                  >
                    <div
                      className="grid border-b border-line bg-surface"
                      style={{ gridTemplateColumns: columns, height: HEADER_HEIGHT }}
                    >
                      <div className="border-r border-line" />
                      {visibleTables.map((table) => (
                        <div
                          key={table.id}
                          className="flex flex-col justify-center border-r border-line px-2"
                        >
                          <span className="truncate text-xs font-semibold text-ink">
                            {table.label}
                          </span>
                          <span className="vif-tabular text-2xs text-ink-2">{table.seats}</span>
                        </div>
                      ))}
                    </div>
                    {timeline.rows.map((minute) => (
                      <div
                        key={minute}
                        className="grid"
                        style={{ gridTemplateColumns: columns, height: ROW_HEIGHT }}
                      >
                        <div className="border-r border-t border-line pr-2 text-right text-2xs text-ink-2 vif-tabular">
                          {minutesToHHMM(minute)}
                        </div>
                        {visibleTables.map((table) => (
                          <div
                            key={table.id}
                            data-table-id={table.id}
                            data-time={minutesToHHMM(minute)}
                            className="border-r border-t border-line"
                          />
                        ))}
                      </div>
                    ))}
                    {book.reservations.map((reservation) => {
                      const startMinutes = localMinutesOf(reservation.startAt, timezone);
                      if (
                        startMinutes < timeline.startMinute ||
                        startMinutes >= timeline.endMinute
                      ) {
                        return null;
                      }
                      const tableIndex = visibleTables.findIndex(
                        (table) =>
                          table.id === reservation.tableId ||
                          reservation.tableIds.includes(table.id),
                      );
                      if (tableIndex < 0) {
                        return null;
                      }
                      const rowIndex = Math.floor((startMinutes - timeline.startMinute) / 15);
                      const durationRows = Math.max(1, Math.ceil(reservation.durationMin / 15));
                      const remainingHeight =
                        timeline.rows.length * ROW_HEIGHT - rowIndex * ROW_HEIGHT;
                      const height = Math.max(
                        ROW_HEIGHT - 4,
                        Math.min(durationRows * ROW_HEIGHT - 4, remainingHeight - 4),
                      );
                      const top = HEADER_HEIGHT + rowIndex * ROW_HEIGHT + 2;
                      const left = GUTTER_WIDTH + tableIndex * COLUMN_WIDTH + 4;
                      const width = COLUMN_WIDTH - 8;
                      const selectedBlock = selectedId === reservation.id;
                      const statusClass =
                        reservation.status === "pending"
                          ? "border-amber bg-amber-soft"
                          : reservation.status === "seated"
                            ? "border-moss bg-moss-soft"
                            : reservation.status === "no_show" || reservation.status === "cancelled"
                              ? "border-red bg-red-soft"
                              : "border-indigo bg-indigo-soft";
                      return (
                        <button
                          key={reservation.id}
                          type="button"
                          data-reservation-id={reservation.id}
                          onPointerDown={(event) => handleBlockPointerDown(event, reservation)}
                          onPointerMove={handleBlockPointerMove}
                          onPointerUp={handleBlockPointerUp}
                          onPointerCancel={() => {
                            dragRef.current = null;
                            setDraggingId(null);
                          }}
                          onClick={() => setSelectedId(reservation.id)}
                          aria-label={`${guestLabel(reservation)} ${reservation.partySize} ${localTimeOf(
                            reservation.startAt,
                            timezone,
                          )} ${statusLabel(reservation.status)}`}
                          className={`vif-focus-ring absolute overflow-hidden rounded-md border px-1.5 py-1 text-left shadow-1 transition-shadow ${statusClass} ${
                            selectedBlock ? "ring-2 ring-accent" : ""
                          } ${reservation.overbooked ? "outline outline-1 outline-red" : ""} ${
                            draggingId === reservation.id ? "opacity-60" : ""
                          }`}
                          style={{
                            top,
                            left,
                            width,
                            height,
                            ...(canManage && ["confirmed", "pending"].includes(reservation.status)
                              ? { touchAction: "none" }
                              : {}),
                          }}
                        >
                          <span className="block truncate text-xs font-semibold text-ink">
                            {guestLabel(reservation)}
                          </span>
                          <span className="vif-tabular block truncate text-2xs text-ink-2">
                            {localTimeOf(reservation.startAt, timezone)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : null}
          </Card>

          <Card padding="md" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-ink">{t("detailTitle")}</h2>
            {!selected ? (
              <p className="text-sm text-ink-2">{t("detailEmpty")}</p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-ink">
                      {guestLabel(selected)}
                    </p>
                    <p className="text-xs text-ink-2">
                      {selected.guest?.phone ?? selected.guest?.email ?? ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-2xs font-semibold ${
                      selected.status === "pending"
                        ? "border-amber bg-amber-soft text-ink"
                        : selected.status === "seated"
                          ? "border-moss bg-moss-soft text-ink"
                          : selected.status === "no_show" || selected.status === "cancelled"
                            ? "border-red bg-red-soft text-ink"
                            : "border-indigo bg-indigo-soft text-ink"
                    }`}
                  >
                    {statusLabel(selected.status)}
                  </span>
                </div>
                {[
                  [t("detailTime"), formatDateTime(selected.startAt, locale, timezone)],
                  [t("detailParty"), String(selected.partySize)],
                  [t("detailDuration"), t("durationMinutes", { count: selected.durationMin })],
                  [t("detailSource"), sourceLabel(selected.source)],
                  [t("detailTable"), selected.tableLabel ?? ""],
                  [t("detailStatus"), statusLabel(selected.status)],
                  [t("detailCode"), selected.publicCode ?? ""],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm"
                  >
                    <span className="shrink-0 text-ink-2">{label}</span>
                    <span className="min-w-0 break-words text-right font-medium text-ink">
                      {value}
                    </span>
                  </div>
                ))}
                {selected.approvalRequired ? (
                  <p className="rounded-md border border-amber bg-amber-soft px-3 py-2 text-xs font-medium text-ink">
                    {t("detailApproval")}
                  </p>
                ) : null}
                {selected.depositRequired ? (
                  <p className="rounded-md border border-amber bg-amber-soft px-3 py-2 text-xs font-medium text-ink">
                    {t("detailDeposit")}
                  </p>
                ) : null}
                {selected.serviceChargeBps > 0 ? (
                  <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-xs font-medium text-ink">
                    {t("detailServiceCharge")}
                  </p>
                ) : null}
                {selected.overbooked ? (
                  <p className="rounded-md border border-red bg-red-soft px-3 py-2 text-xs font-medium text-ink">
                    {t("detailOverride", { reason: selected.overrideReason ?? "" })}
                  </p>
                ) : null}
                {selected.allergies.length > 0 ? (
                  <div className="border-t border-line pt-2">
                    <p className="text-xs font-semibold text-ink">{t("detailAllergies")}</p>
                    <p className="mt-1 text-sm text-ink">
                      {selected.allergies
                        .map((allergy) => `${allergy.allergen} (${allergy.severity})`)
                        .join(", ")}
                    </p>
                  </div>
                ) : null}
                {selected.notes ? (
                  <div className="border-t border-line pt-2">
                    <p className="text-xs font-semibold text-ink">{t("detailNotes")}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{selected.notes}</p>
                  </div>
                ) : null}
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  {selected.status === "confirmed" ? (
                    <Button
                      type="button"
                      size="lg"
                      fullWidth
                      loading={actionBusy === "seat"}
                      disabled={actionBusy !== null}
                      onClick={() => {
                        void runDetailAction("seat");
                      }}
                    >
                      {t("actionSeat")}
                    </Button>
                  ) : null}
                  {selected.status === "pending" && canManage ? (
                    <Button
                      type="button"
                      size="lg"
                      fullWidth
                      loading={actionBusy === "approve"}
                      disabled={actionBusy !== null}
                      onClick={() => {
                        void runDetailAction("approve");
                      }}
                    >
                      {t("actionApprove")}
                    </Button>
                  ) : null}
                  {["confirmed", "pending"].includes(selected.status) ? (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        fullWidth
                        onClick={() => openMoveDialog(selected)}
                      >
                        {t("actionMove")}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="lg"
                        fullWidth
                        onClick={() => {
                          setCancelError(null);
                          setCancelReason("");
                          setCancelTarget(selected);
                        }}
                      >
                        {t("actionCancel")}
                      </Button>
                    </>
                  ) : null}
                  {selected.status === "confirmed" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      fullWidth
                      onClick={() => {
                        setNoShowError(null);
                        setNoShowOverride(false);
                        setNoShowReason("");
                        setNoShowTarget(selected);
                      }}
                    >
                      {t("actionNoShow")}
                    </Button>
                  ) : null}
                  {selected.status === "no_show" && selected.canUndoNoShow ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      fullWidth
                      loading={actionBusy === "undo"}
                      disabled={actionBusy !== null}
                      onClick={() => {
                        void runDetailAction("undo");
                      }}
                    >
                      {t("actionUndoNoShow")}
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <Card padding="md" className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">{t("waitlistTitle")}</h2>
              <Button
                type="button"
                size="lg"
                leadingIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={() => {
                  setWaitlistForm({ guestName: "", phone: "", partySize: "2", notes: "" });
                  setWaitlistFormError(null);
                  setWaitlistOpen(true);
                }}
              >
                {t("waitlistAdd")}
              </Button>
            </div>
            {waitlistLoading ? (
              <p role="status" className="text-sm text-ink-2">
                {tCommon("loading")}
              </p>
            ) : null}
            {waitlistError ? (
              <p role="alert" className="text-sm font-medium text-red">
                {waitlistError}
              </p>
            ) : null}
            {waitlist && !waitlistLoading ? (
              <div className="flex flex-col gap-3">
                {waitlist.suggestions.length === 0 ? (
                  <p className="rounded-md border border-line bg-surface-sunken px-3 py-3 text-sm text-ink-2">
                    {t("waitlistSuggestEmpty")}
                  </p>
                ) : (
                  waitlist.suggestions.map((suggestion: WaitlistSuggestion) => (
                    <div
                      key={suggestion.entryId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-moss bg-moss-soft px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink">
                          {t("waitlistSuggestTitle")}
                        </p>
                        <p className="text-sm text-ink">
                          {t("waitlistSuggestBody", {
                            table: suggestion.tableLabel,
                            seats: suggestion.tableSeats,
                            party: suggestion.partySize,
                            minutes: suggestion.waitMin,
                          })}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="md"
                        loading={waitlistBusy === `seat:${suggestion.entryId}`}
                        disabled={waitlistBusy !== null}
                        onClick={() => {
                          void seatWaitlistEntry(suggestion.entryId, suggestion.tableId);
                        }}
                      >
                        {t("waitlistSuggestInstall")}
                      </Button>
                    </div>
                  ))
                )}
                {waitlist.entries.length === 0 ? (
                  <div className="rounded-md border border-line bg-surface-sunken px-4 py-6 text-center">
                    <p className="text-sm font-semibold text-ink">{t("waitlistEmptyTitle")}</p>
                    <p className="mt-1 text-sm text-ink-2">{t("waitlistEmptyBody")}</p>
                  </div>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {waitlist.entries.map((entry) => (
                      <li
                        key={entry.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2 ${
                          entry.overdue ? "border-amber bg-amber-soft" : "border-line bg-surface"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-base font-semibold text-ink">
                              {entry.guestName ?? t("detailGuest")}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-ink-2">
                              <Users className="size-3.5" aria-hidden="true" />
                              {entry.partySize}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-2xs font-semibold ${
                                entry.overdue
                                  ? "border-amber bg-surface text-ink"
                                  : "border-line bg-surface-sunken text-ink-2"
                              }`}
                            >
                              {entry.overdue
                                ? t("waitlistOverdue")
                                : entry.called
                                  ? t("waitlistCalled")
                                  : t("waitlistWaiting")}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                            <span className="vif-tabular">
                              {t("waitlistQuote", {
                                min: entry.quotedMin,
                                max: entry.quotedMax,
                              })}
                            </span>
                            <span className="vif-tabular">
                              {t("waitlistElapsed", { minutes: entry.elapsedMin })}
                            </span>
                            {entry.phone ? (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="size-3" aria-hidden="true" />
                                {entry.phone}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            loading={waitlistBusy === `call:${entry.id}`}
                            disabled={waitlistBusy !== null}
                            onClick={() => {
                              void callWaitlist(entry);
                            }}
                          >
                            {t("waitlistCall")}
                          </Button>
                          <Button
                            type="button"
                            size="md"
                            loading={waitlistBusy === `seat:${entry.id}`}
                            disabled={waitlistBusy !== null}
                            onClick={() => {
                              void seatWaitlistEntry(entry.id);
                            }}
                          >
                            {t("waitlistSeat")}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </Card>
          <Card padding="md" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-ink">{t("waitlistTitle")}</h2>
            <p className="text-sm text-ink-2">{t("waitlistEmptyBody")}</p>
            <div className="flex flex-col gap-1 border-t border-line pt-3 text-xs text-ink-2">
              <span>{t("pacingTitle")}</span>
              <span className="vif-tabular text-ink">
                {book?.serviceDate ?? date} ·{" "}
                {book?.serviceWindow
                  ? t(book.service === "brunch" ? "serviceBrunch" : "serviceDinner")
                  : t("serviceAll")}
              </span>
            </div>
          </Card>
        </div>
      )}

      <Dialog
        open={newOpen}
        onOpenChange={(open) => setNewOpen(open)}
        title={t("newTitle")}
        closeLabel={tCommon("close")}
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("newDate")}
              type="date"
              value={newForm.date}
              onChange={(event) => setNewForm({ ...newForm, date: event.target.value })}
              inputSize="lg"
            />
            <Input
              label={t("newTime")}
              type="time"
              step={900}
              placeholder={t("newTimePlaceholder")}
              value={newForm.time}
              onChange={(event) => setNewForm({ ...newForm, time: event.target.value })}
              inputSize="lg"
            />
            <Input
              label={t("newParty")}
              type="number"
              min={1}
              max={40}
              value={newForm.partySize}
              onChange={(event) => setNewForm({ ...newForm, partySize: event.target.value })}
              inputSize="lg"
            />
            <Input
              label={t("newName")}
              value={newForm.guestName}
              onChange={(event) => setNewForm({ ...newForm, guestName: event.target.value })}
              inputSize="lg"
            />
            <Input
              label={t("newPhone")}
              type="tel"
              value={newForm.phone}
              onChange={(event) => setNewForm({ ...newForm, phone: event.target.value })}
              inputSize="lg"
            />
            <Input
              label={t("newEmail")}
              type="email"
              value={newForm.email}
              onChange={(event) => setNewForm({ ...newForm, email: event.target.value })}
              inputSize="lg"
            />
          </div>
          <Input
            label={t("newNotes")}
            value={newForm.notes}
            onChange={(event) => setNewForm({ ...newForm, notes: event.target.value })}
            inputSize="lg"
          />
          {newError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {newError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="md" onClick={() => setNewOpen(false)}>
              {t("newCancel")}
            </Button>
            <Button
              type="button"
              size="md"
              loading={newBusy}
              disabled={newBusy}
              onClick={() => {
                void submitNewReservation();
              }}
            >
              {t("newSubmit")}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={moveState !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMoveState(null);
          }
        }}
        title={t("moveDialogTitle")}
        description={
          moveState
            ? t("moveDialogBody", {
                guest: guestLabel(moveState.reservation),
                time: moveState.time,
              })
            : undefined
        }
        closeLabel={tCommon("close")}
      >
        {moveState ? (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t("newDate")}
                type="date"
                value={moveState.date}
                onChange={(event) => setMoveState({ ...moveState, date: event.target.value })}
                inputSize="lg"
              />
              <Input
                label={t("newTime")}
                type="time"
                step={900}
                value={moveState.time}
                onChange={(event) => setMoveState({ ...moveState, time: event.target.value })}
                inputSize="lg"
              />
            </div>
            <div className="flex w-full flex-col gap-1.5">
              <label htmlFor="move-table-select" className="text-sm font-medium text-ink">
                {t("detailTable")}
              </label>
              <select
                id="move-table-select"
                value={moveState.tableId}
                onChange={(event) => setMoveState({ ...moveState, tableId: event.target.value })}
                className="vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink"
              >
                {moveState.tableId === "" ? <option value="">{t("detailEmpty")}</option> : null}
                {(book?.tables ?? []).map((table) => (
                  <option key={table.id} value={table.id}>
                    {`${table.label} (${table.seats})`}
                  </option>
                ))}
              </select>
            </div>
            {moveError ? (
              <p role="alert" className="text-sm font-medium text-red">
                {moveError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setMoveState(null)}
              >
                {t("newCancel")}
              </Button>
              <Button
                type="button"
                size="md"
                loading={moving}
                disabled={moving || !moveState.time}
                onClick={() => {
                  void submitMove();
                }}
              >
                {t("moveConfirm")}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null);
          }
        }}
        title={t("cancelDialogTitle")}
        description={
          cancelTarget
            ? t("cancelDialogBody", {
                guest: guestLabel(cancelTarget),
                time: formatTime(cancelTarget.startAt, locale, timezone),
              })
            : undefined
        }
        destructive
        closeLabel={tCommon("close")}
      >
        {cancelTarget ? (
          <div className="flex flex-col gap-4">
            <Input
              label={t("cancelReasonLabel")}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              inputSize="lg"
            />
            {cancelError ? (
              <p role="alert" className="text-sm font-medium text-red">
                {cancelError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setCancelTarget(null)}
              >
                {t("newCancel")}
              </Button>
              <Button
                type="button"
                variant="danger"
                size="md"
                loading={cancelling}
                disabled={cancelling}
                onClick={() => {
                  void submitCancel();
                }}
              >
                {t("cancelConfirm")}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={noShowTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setNoShowTarget(null);
          }
        }}
        title={t("noShowDialogTitle")}
        description={
          noShowTarget ? t("noShowDialogBody", { guest: guestLabel(noShowTarget) }) : undefined
        }
        destructive
        closeLabel={tCommon("close")}
      >
        {noShowTarget ? (
          <div className="flex flex-col gap-4">
            {canManage ? (
              <>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={noShowOverride}
                    onChange={(event) => setNoShowOverride(event.target.checked)}
                    className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
                  />
                  <span>{t("noShowOverrideLabel")}</span>
                </label>
                {noShowOverride ? (
                  <Input
                    label={t("noShowOverrideReason")}
                    value={noShowReason}
                    onChange={(event) => setNoShowReason(event.target.value)}
                    inputSize="lg"
                  />
                ) : null}
              </>
            ) : null}
            {noShowError ? (
              <p role="alert" className="text-sm font-medium text-red">
                {noShowError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setNoShowTarget(null)}
              >
                {t("newCancel")}
              </Button>
              <Button
                type="button"
                variant="danger"
                size="md"
                loading={noShowBusy}
                disabled={noShowBusy}
                onClick={() => {
                  void submitNoShow();
                }}
              >
                {t("noShowConfirm")}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={waitlistOpen}
        onOpenChange={(open) => setWaitlistOpen(open)}
        title={t("waitlistAddTitle")}
        closeLabel={tCommon("close")}
      >
        <div className="flex flex-col gap-4">
          <Input
            label={t("waitlistName")}
            value={waitlistForm.guestName}
            onChange={(event) =>
              setWaitlistForm({ ...waitlistForm, guestName: event.target.value })
            }
            inputSize="lg"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("waitlistPhone")}
              type="tel"
              value={waitlistForm.phone}
              onChange={(event) => setWaitlistForm({ ...waitlistForm, phone: event.target.value })}
              inputSize="lg"
            />
            <Input
              label={t("waitlistParty")}
              type="number"
              min={1}
              max={40}
              value={waitlistForm.partySize}
              onChange={(event) =>
                setWaitlistForm({ ...waitlistForm, partySize: event.target.value })
              }
              inputSize="lg"
            />
          </div>
          <Input
            label={t("newNotes")}
            value={waitlistForm.notes}
            onChange={(event) => setWaitlistForm({ ...waitlistForm, notes: event.target.value })}
            inputSize="lg"
          />
          {waitlistFormError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {waitlistFormError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setWaitlistOpen(false)}
            >
              {t("newCancel")}
            </Button>
            <Button
              type="button"
              size="md"
              loading={waitlistBusyForm}
              disabled={waitlistBusyForm}
              onClick={() => {
                void submitWaitlistEntry();
              }}
            >
              {t("waitlistSubmit")}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
