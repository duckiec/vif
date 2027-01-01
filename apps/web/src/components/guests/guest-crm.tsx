"use client";

import { Badge, Button, Card, Checkbox, Dialog, Input, Switch, Textarea } from "@vif/ui";
import {
  Ban,
  Check,
  Download,
  GitMerge,
  History,
  Pencil,
  Plus,
  Search,
  ShieldOff,
  Star,
  TriangleAlert,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AnonymizeResponse,
  ConsentChannel,
  ConsentPurpose,
  ConsentState,
  DuplicateMatch,
  GuestDetail,
  GuestExportInfo,
  GuestListResponse,
  GuestReservation,
  GuestSearchRow,
  GuestSession,
} from "@/features/guests/types";
import { GuestCard, useGuestLabels } from "./guest-card";
import { GuestHud } from "./guest-hud";

type Notice = { tone: "success" | "error"; message: string };

interface ApiProblem {
  code?: string;
  detail?: string;
  errors?: Array<{ field?: string; code?: string; message?: string }>;
}

type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      code: string | null;
      fieldCode: string | null;
      detail: string | null;
    };

type ApiFailure = Extract<ApiResult<unknown>, { ok: false }>;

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
        detail: typeof problem.detail === "string" ? problem.detail : null,
      };
    }
    const data = (await response.json()) as T;
    return { ok: true, status: response.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      code: "network",
      fieldCode: null,
      detail: null,
    };
  }
}

const PRIORITY_ALLERGENS = [
  "peanut",
  "tree_nuts",
  "milk",
  "eggs",
  "fish",
  "crustaceans",
  "molluscs",
  "soy",
  "wheat",
  "sesame",
  "mustard",
  "sulphites",
  "celery",
  "lupin",
] as const;

const SEVERITIES = ["mild", "moderate", "severe"] as const;
const RESERVATION_SOURCES = ["web", "phone", "walk_in", "google", "partner"] as const;

type MergeField = "name" | "phone" | "email" | "locale" | "notes";
const MERGE_FIELDS: ReadonlyArray<MergeField> = ["name", "phone", "email", "locale", "notes"];

function defaultMergeChoices(): Record<MergeField, "primary" | "duplicate"> {
  return {
    name: "primary",
    phone: "primary",
    email: "primary",
    locale: "primary",
    notes: "primary",
  };
}

function parseTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
}

function exportWebUrl(url: string): string {
  return url.startsWith("/v1/") ? `/api/${url.slice(4)}` : url;
}

const selectClassName =
  "vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink";

interface EditAllergyRow {
  id: string;
  allergen: string;
  severity: string;
  notes: string;
}

let editAllergySequence = 0;
function newEditAllergyRow(entry: {
  allergen: string;
  severity: string;
  notes: string;
}): EditAllergyRow {
  editAllergySequence += 1;
  return { ...entry, id: `edit-allergy-${editAllergySequence}` };
}

export interface GuestCrmProps {
  venueId: string;
  venueName: string;
  timezone: string;
  canEditNotes: boolean;
  canEditAllergiesVipMerge: boolean;
  canExportAnonymize: boolean;
}

export function GuestCrm({
  venueId,
  venueName,
  timezone,
  canEditNotes,
  canEditAllergiesVipMerge,
  canExportAnonymize,
}: GuestCrmProps) {
  const { allergenLabel, severityLabel, formatDate, formatDateTime, formatMoney, localeLabel } =
    useGuestLabels();
  const t = useTranslations("guests");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tRes = useTranslations("reservations");

  const [notice, setNotice] = useState<Notice | null>(null);
  const [hudExpanded, setHudExpanded] = useState(true);

  // List state
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filterVip, setFilterVip] = useState<"any" | "true" | "false">("any");
  const [filterAllergy, setFilterAllergy] = useState("all");
  const [filterNoShow, setFilterNoShow] = useState<"any" | "true" | "false">("any");
  const [filterLastVisitFrom, setFilterLastVisitFrom] = useState("");
  const [filterLastVisitTo, setFilterLastVisitTo] = useState("");
  const [filterSource, setFilterSource] = useState("all");
  const [filterTag, setFilterTag] = useState("");
  const [listState, setListState] = useState<GuestListResponse>({
    guests: [],
    pageInfo: { limit: 50, hasMore: false, nextCursor: null },
  });
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Selected profile state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedGuest, setSelectedGuest] = useState<GuestDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);
  const [consentBusy, setConsentBusy] = useState<string | null>(null);

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    phone: "",
    email: "",
    notes: "",
    tags: "",
  });
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createDuplicates, setCreateDuplicates] = useState<DuplicateMatch[]>([]);

  // Edit dialog state
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    phone: "",
    email: "",
    locale: "fr-CA",
    notes: "",
    tags: "",
    vip: false,
  });
  const [editAllergies, setEditAllergies] = useState<EditAllergyRow[]>([]);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Merge dialog state
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeFirst, setMergeFirst] = useState<GuestDetail | null>(null);
  const [mergeSecond, setMergeSecond] = useState<GuestDetail | null>(null);
  const [mergePrimaryId, setMergePrimaryId] = useState<string | null>(null);
  const [mergeSearch, setMergeSearch] = useState("");
  const [mergeResults, setMergeResults] = useState<GuestSearchRow[]>([]);
  const [mergeSearchLoading, setMergeSearchLoading] = useState(false);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeFieldChoice, setMergeFieldChoice] =
    useState<Record<MergeField, "primary" | "duplicate">>(defaultMergeChoices);

  // Export dialog state
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState<GuestExportInfo | null>(null);

  // Anonymize dialog state
  const [anonymizeOpen, setAnonymizeOpen] = useState(false);
  const [anonymizeConfirm, setAnonymizeConfirm] = useState(false);
  const [anonymizeReason, setAnonymizeReason] = useState("");
  const [anonymizeBusy, setAnonymizeBusy] = useState(false);
  const [anonymizeError, setAnonymizeError] = useState<string | null>(null);

  const mapProblem = useCallback(
    (result: ApiFailure, fallback?: string): string => {
      if (result.fieldCode === "duplicate_guest") {
        return t("errorDuplicate");
      }
      if (result.fieldCode === "invalid_phone") {
        return t("errorPhone");
      }
      if (result.fieldCode === "invalid_email") {
        return t("errorEmail");
      }
      if (result.status === 403 || result.code === "forbidden") {
        return t("errorForbidden");
      }
      if (result.status === 404 || result.code === "not_found") {
        return t("errorNotFound");
      }
      if (result.status === 422 || result.code === "validation") {
        return t("errorValidation");
      }
      return fallback ?? t("errorGeneric");
    },
    [t],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const filterQueryString = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) {
      params.set("q", debouncedQuery);
    }
    if (filterVip !== "any") {
      params.set("vip", filterVip);
    }
    if (filterAllergy !== "all") {
      params.set("allergy", filterAllergy);
    }
    if (filterNoShow !== "any") {
      params.set("noShow", filterNoShow);
    }
    if (filterLastVisitFrom) {
      params.set("lastVisitFrom", filterLastVisitFrom);
    }
    if (filterLastVisitTo) {
      params.set("lastVisitTo", filterLastVisitTo);
    }
    if (filterSource !== "all") {
      params.set("source", filterSource);
    }
    const tag = filterTag.trim();
    if (tag) {
      params.set("tag", tag);
    }
    return params.toString();
  }, [
    debouncedQuery,
    filterVip,
    filterAllergy,
    filterNoShow,
    filterLastVisitFrom,
    filterLastVisitTo,
    filterSource,
    filterTag,
  ]);

  useEffect(() => {
    if (reloadKey < 0) {
      return;
    }
    let cancelled = false;
    setListLoading(true);
    setListError(null);
    const suffix = filterQueryString ? `?${filterQueryString}` : "";
    void requestJson<GuestListResponse>(
      `/api/venues/${encodeURIComponent(venueId)}/guests${suffix}`,
    ).then((result) => {
      if (cancelled) {
        return;
      }
      setListLoading(false);
      if (!result.ok) {
        setListError(mapProblem(result));
        return;
      }
      setListState(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [venueId, filterQueryString, reloadKey, mapProblem]);

  useEffect(() => {
    if (detailReloadKey < 0) {
      return;
    }
    if (!selectedId) {
      setSelectedGuest(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    void requestJson<{ guest: GuestDetail }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(selectedId)}`,
    ).then((result) => {
      if (cancelled) {
        return;
      }
      setDetailLoading(false);
      if (!result.ok) {
        setDetailError(mapProblem(result));
        return;
      }
      setSelectedGuest(result.data.guest);
    });
    return () => {
      cancelled = true;
    };
  }, [venueId, selectedId, detailReloadKey, mapProblem]);

  useEffect(() => {
    if (!mergeOpen || !mergeFirst) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setMergeSearchLoading(true);
      const params = new URLSearchParams({ limit: "20" });
      const term = mergeSearch.trim();
      if (term) {
        params.set("q", term);
      }
      void requestJson<GuestListResponse>(
        `/api/venues/${encodeURIComponent(venueId)}/guests?${params.toString()}`,
      ).then((result) => {
        if (cancelled) {
          return;
        }
        setMergeSearchLoading(false);
        if (!result.ok) {
          setMergeResults([]);
          return;
        }
        setMergeResults(result.data.guests.filter((row) => row.id !== mergeFirst.id));
      });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mergeOpen, mergeFirst, mergeSearch, venueId]);

  const loadMore = async () => {
    const cursor = listState.pageInfo.nextCursor;
    if (!cursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    const params = new URLSearchParams(filterQueryString);
    params.set("cursor", cursor);
    const result = await requestJson<GuestListResponse>(
      `/api/venues/${encodeURIComponent(venueId)}/guests?${params.toString()}`,
    );
    setLoadingMore(false);
    if (!result.ok) {
      setNotice({ tone: "error", message: mapProblem(result) });
      return;
    }
    setListState((previous) => {
      const seen = new Set(previous.guests.map((row) => row.id));
      return {
        guests: [...previous.guests, ...result.data.guests.filter((row) => !seen.has(row.id))],
        pageInfo: result.data.pageInfo,
      };
    });
  };

  const clearFilters = () => {
    setQuery("");
    setDebouncedQuery("");
    setFilterVip("any");
    setFilterAllergy("all");
    setFilterNoShow("any");
    setFilterLastVisitFrom("");
    setFilterLastVisitTo("");
    setFilterSource("all");
    setFilterTag("");
  };

  const selectGuest = (guestId: string) => {
    setSelectedId(guestId);
    setSelectedGuest((previous) => (previous?.id === guestId ? previous : null));
    setDetailError(null);
  };

  const openCreateDialog = () => {
    setCreateForm({ name: "", phone: "", email: "", notes: "", tags: "" });
    setCreateError(null);
    setCreateDuplicates([]);
    setCreateOpen(true);
  };

  const openViewFromCreate = (guestId: string) => {
    setCreateOpen(false);
    setCreateDuplicates([]);
    selectGuest(guestId);
  };

  const openEditDialog = () => {
    if (!selectedGuest) {
      return;
    }
    setEditForm({
      name: selectedGuest.name,
      phone: selectedGuest.phone ?? "",
      email: selectedGuest.email ?? "",
      locale: selectedGuest.locale,
      notes: selectedGuest.notes ?? "",
      tags: selectedGuest.tags.join(", "),
      vip: selectedGuest.vip,
    });
    setEditAllergies(
      selectedGuest.allergies.map((entry) =>
        newEditAllergyRow({
          allergen: entry.allergen,
          severity: entry.severity,
          notes: entry.notes ?? "",
        }),
      ),
    );
    setEditError(null);
    setEditOpen(true);
  };

  const addAllergyRow = () => {
    const nextAllergen =
      PRIORITY_ALLERGENS.find(
        (allergen) => !editAllergies.some((entry) => entry.allergen === allergen),
      ) ?? PRIORITY_ALLERGENS[0];
    setEditAllergies((previous) => [
      ...previous,
      newEditAllergyRow({ allergen: nextAllergen, severity: "moderate", notes: "" }),
    ]);
  };

  const removeAllergyRow = (index: number) => {
    setEditAllergies((previous) => previous.filter((_, rowIndex) => rowIndex !== index));
  };

  const allergenOptions = useMemo(() => {
    const values = new Set<string>(PRIORITY_ALLERGENS);
    for (const row of editAllergies) {
      if (row.allergen.trim()) {
        values.add(row.allergen);
      }
    }
    return [...values];
  }, [editAllergies]);

  const openMerge = (primaryId: string, duplicateId?: string | null) => {
    setMergeOpen(true);
    setMergeFirst(null);
    setMergeSecond(null);
    setMergePrimaryId(primaryId);
    setMergeSearch("");
    setMergeResults([]);
    setMergeError(null);
    setMergeFieldChoice(defaultMergeChoices());
    setMergeLoading(true);
    void requestJson<{ guest: GuestDetail }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(primaryId)}`,
    ).then((firstResult) => {
      if (!firstResult.ok) {
        setMergeLoading(false);
        setMergeError(t("mergeDetailError"));
        return;
      }
      setMergeFirst(firstResult.data.guest);
      if (duplicateId && duplicateId !== primaryId) {
        void requestJson<{ guest: GuestDetail }>(
          `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(duplicateId)}`,
        ).then((secondResult) => {
          setMergeLoading(false);
          if (!secondResult.ok) {
            setMergeError(t("mergeDetailError"));
            return;
          }
          setMergeSecond(secondResult.data.guest);
        });
      } else {
        setMergeLoading(false);
      }
    });
  };

  const openMergeFromCreate = (guestId: string) => {
    setCreateOpen(false);
    setCreateDuplicates([]);
    selectGuest(guestId);
    openMerge(guestId);
  };

  const chooseMergeDuplicate = async (row: GuestSearchRow) => {
    if (!mergeFirst || row.id === mergeFirst.id) {
      return;
    }
    setMergeLoading(true);
    setMergeError(null);
    const result = await requestJson<{ guest: GuestDetail }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(row.id)}`,
    );
    setMergeLoading(false);
    if (!result.ok) {
      setMergeError(t("mergeDetailError"));
      return;
    }
    setMergeSecond(result.data.guest);
    setMergePrimaryId(mergeFirst.id);
    setMergeFieldChoice(defaultMergeChoices());
  };

  const chooseMergePrimary = (guestId: string) => {
    setMergePrimaryId(guestId);
    setMergeFieldChoice(defaultMergeChoices());
  };

  const submitCreate = async () => {
    setCreateBusy(true);
    setCreateError(null);
    setCreateDuplicates([]);
    const body = {
      name: createForm.name.trim(),
      phone: createForm.phone.trim() ? createForm.phone.trim() : null,
      email: createForm.email.trim() ? createForm.email.trim() : null,
      notes: createForm.notes.trim() ? createForm.notes.trim() : null,
      tags: parseTags(createForm.tags),
    };
    const result = await requestJson<{ guest: GuestDetail }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests`,
      { method: "POST", body },
    );
    if (!result.ok) {
      if (result.fieldCode === "duplicate_guest" || result.status === 409) {
        const duplicateParams = new URLSearchParams();
        if (body.phone) {
          duplicateParams.set("phone", body.phone);
        }
        if (body.email) {
          duplicateParams.set("email", body.email);
        }
        const duplicateResult = await requestJson<{ matches: DuplicateMatch[] }>(
          `/api/venues/${encodeURIComponent(venueId)}/guests/duplicates?${duplicateParams.toString()}`,
        );
        setCreateBusy(false);
        if (duplicateResult.ok && duplicateResult.data.matches.length > 0) {
          setCreateDuplicates(duplicateResult.data.matches);
          setCreateError(null);
        } else {
          setCreateError(t("duplicateDetected"));
        }
        return;
      }
      setCreateBusy(false);
      setCreateError(mapProblem(result, t("createError")));
      return;
    }
    setCreateBusy(false);
    setCreateOpen(false);
    setSelectedId(result.data.guest.id);
    setSelectedGuest(result.data.guest);
    setNotice({ tone: "success", message: t("createSuccess") });
    setReloadKey((value) => value + 1);
  };

  const submitEdit = async () => {
    if (!selectedGuest) {
      return;
    }
    setEditBusy(true);
    setEditError(null);
    const payload: Record<string, unknown> = {
      name: editForm.name.trim(),
      phone: editForm.phone.trim() ? editForm.phone.trim() : null,
      email: editForm.email.trim() ? editForm.email.trim() : null,
      locale: editForm.locale,
      notes: editForm.notes.trim() ? editForm.notes.trim() : null,
      tags: parseTags(editForm.tags),
    };
    if (canEditAllergiesVipMerge) {
      payload.vip = editForm.vip;
      payload.allergies = editAllergies
        .filter((entry) => entry.allergen.trim())
        .map((entry) => ({
          allergen: entry.allergen,
          severity: entry.severity,
          notes: entry.notes.trim() ? entry.notes.trim() : null,
        }));
    }
    const result = await requestJson<{ guest: GuestDetail }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(selectedGuest.id)}`,
      { method: "PATCH", body: payload },
    );
    setEditBusy(false);
    if (!result.ok) {
      setEditError(mapProblem(result, t("editError")));
      return;
    }
    setEditOpen(false);
    setSelectedGuest(result.data.guest);
    setNotice({ tone: "success", message: t("editSuccess") });
    setReloadKey((value) => value + 1);
  };

  const updateConsent = async (
    channel: ConsentChannel,
    purpose: ConsentPurpose,
    granted: boolean,
  ) => {
    if (!selectedGuest || consentBusy) {
      return;
    }
    const busyKey = `${channel}:${purpose}`;
    setConsentBusy(busyKey);
    setNotice(null);
    const result = await requestJson<{
      consent: {
        id: string;
        channel: string;
        purpose: string;
        granted: boolean;
        source: string;
        createdAt: string;
      };
      consents: GuestDetail["consents"];
      consentState: ConsentState[];
      marketingEligibility: { email: boolean; sms: boolean };
      transactionalEligibility: { email: boolean; sms: boolean };
    }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(selectedGuest.id)}/consent`,
      { method: "POST", body: { channel, purpose, granted, source: "staff" } },
    );
    setConsentBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", message: mapProblem(result) });
      return;
    }
    setSelectedGuest((previous) =>
      previous
        ? {
            ...previous,
            consents: result.data.consents,
            consentState: result.data.consentState,
            marketingEligibility: result.data.marketingEligibility,
            transactionalEligibility: result.data.transactionalEligibility,
          }
        : previous,
    );
    setNotice({ tone: "success", message: t("consentUpdateSuccess") });
    setReloadKey((value) => value + 1);
  };

  const submitMerge = async () => {
    if (!mergeFirst || !mergeSecond) {
      setMergeError(t("mergeNeedTwo"));
      return;
    }
    const primary = mergePrimaryId === mergeSecond.id ? mergeSecond : mergeFirst;
    const duplicate = mergePrimaryId === mergeSecond.id ? mergeFirst : mergeSecond;
    const primaryValues: Record<MergeField, string | null> = {
      name: primary.name,
      phone: primary.phone,
      email: primary.email,
      locale: primary.locale,
      notes: primary.notes,
    };
    const duplicateValues: Record<MergeField, string | null> = {
      name: duplicate.name,
      phone: duplicate.phone,
      email: duplicate.email,
      locale: duplicate.locale,
      notes: duplicate.notes,
    };
    const overrides: Record<string, unknown> = {};
    for (const field of MERGE_FIELDS) {
      if (
        mergeFieldChoice[field] === "duplicate" &&
        duplicateValues[field] !== primaryValues[field]
      ) {
        overrides[field] = duplicateValues[field];
      }
    }
    setMergeBusy(true);
    setMergeError(null);
    const result = await requestJson<{ guest: GuestDetail; merged: Record<string, unknown> }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(primary.id)}/merge`,
      {
        method: "POST",
        body:
          Object.keys(overrides).length > 0
            ? { duplicateId: duplicate.id, overrides }
            : { duplicateId: duplicate.id },
      },
    );
    setMergeBusy(false);
    if (!result.ok) {
      setMergeError(
        result.fieldCode === "duplicate_guest"
          ? t("errorDuplicate")
          : mapProblem(result, t("mergeError")),
      );
      return;
    }
    setMergeOpen(false);
    setSelectedId(primary.id);
    setSelectedGuest(result.data.guest);
    setNotice({ tone: "success", message: t("mergeSuccess") });
    setReloadKey((value) => value + 1);
    setDetailReloadKey((value) => value + 1);
  };

  const requestExport = async () => {
    if (!selectedGuest || exportBusy) {
      return;
    }
    setExportBusy(true);
    setExportError(null);
    const result = await requestJson<{ export: GuestExportInfo }>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(selectedGuest.id)}/export`,
      { method: "POST" },
    );
    setExportBusy(false);
    if (!result.ok) {
      setNotice({ tone: "error", message: mapProblem(result, t("exportError")) });
      return;
    }
    setExportInfo(result.data.export);
    setExportOpen(true);
  };

  const openAnonymizeDialog = () => {
    setAnonymizeConfirm(false);
    setAnonymizeReason("");
    setAnonymizeError(null);
    setAnonymizeOpen(true);
  };

  const submitAnonymize = async () => {
    if (!selectedGuest || !anonymizeConfirm) {
      return;
    }
    setAnonymizeBusy(true);
    setAnonymizeError(null);
    const body: Record<string, unknown> = { confirm: true };
    if (anonymizeReason.trim()) {
      body.reason = anonymizeReason.trim();
    }
    const result = await requestJson<AnonymizeResponse>(
      `/api/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(selectedGuest.id)}/anonymize`,
      { method: "POST", body },
    );
    setAnonymizeBusy(false);
    if (!result.ok) {
      setAnonymizeError(mapProblem(result, t("anonymizeError")));
      return;
    }
    setAnonymizeOpen(false);
    setSelectedGuest(result.data.guest);
    setNotice({
      tone: "success",
      message: result.data.status === "flagged" ? t("anonymizeFlagged") : t("anonymizeSuccess"),
    });
    setReloadKey((value) => value + 1);
  };

  const reservationStatusLabel = (status: string): string => {
    const keys: Record<string, string> = {
      pending: "statusPending",
      confirmed: "statusConfirmed",
      seated: "statusSeated",
      completed: "statusCompleted",
      no_show: "statusNoShow",
      cancelled: "statusCancelled",
    };
    return tRes(keys[status] ?? "statusConfirmed");
  };

  const sourceLabel = (source: string): string => {
    const keys: Record<string, string> = {
      web: "sourceWeb",
      phone: "sourcePhone",
      walk_in: "sourceWalkIn",
      google: "sourceGoogle",
      partner: "sourcePartner",
    };
    return keys[source] ? tRes(keys[source] as string) : source;
  };

  const mergeFieldLabel = (field: MergeField): string => {
    const keys: Record<MergeField, string> = {
      name: "mergeFieldName",
      phone: "mergeFieldPhone",
      email: "mergeFieldEmail",
      locale: "mergeFieldLocale",
      notes: "mergeFieldNotes",
    };
    return t(keys[field]);
  };

  const emptyValue = "—";
  const fieldValue = (guest: GuestDetail, field: MergeField): string => {
    switch (field) {
      case "name":
        return guest.name;
      case "phone":
        return guest.phone ?? emptyValue;
      case "email":
        return guest.email ?? emptyValue;
      case "locale":
        return localeLabel(guest.locale);
      case "notes":
        return guest.notes?.trim() || emptyValue;
    }
  };

  const consentStateKey = (basis: ConsentState["basis"]): string => {
    if (basis === "express") {
      return "consentBasisExpress";
    }
    if (basis === "implied") {
      return "consentBasisImplied";
    }
    return "consentBasisNone";
  };

  const checkLabel = (session: GuestSession): string => {
    if (!session.checkStatus) {
      return t("sessionNoCheck");
    }
    return session.checkStatus === "open" ? t("sessionCheckOpen") : t("sessionCheckClosed");
  };

  const mergePrimary =
    mergeFirst && mergeSecond
      ? mergeSecond.id === mergePrimaryId
        ? mergeSecond
        : mergeFirst
      : null;
  const mergeDuplicate =
    mergeFirst && mergeSecond
      ? mergeSecond.id === mergePrimaryId
        ? mergeFirst
        : mergeSecond
      : null;
  const isReadOnlyProfile = Boolean(
    selectedGuest && (selectedGuest.anonymized || selectedGuest.mergedIntoId),
  );
  const activeProfile = selectedGuest;

  return (
    <div
      data-testid="guest-crm"
      className={`mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 pt-6 sm:px-6 lg:px-8 ${
        activeProfile ? "pb-80" : "pb-6"
      }`}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
          <p className="text-sm text-ink-2">{venueName}</p>
        </div>
        <Button
          type="button"
          size="lg"
          leadingIcon={<UserPlus className="size-4" aria-hidden="true" />}
          onClick={openCreateDialog}
          data-testid="guest-create-button"
        >
          {t("newGuest")}
        </Button>
      </div>

      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          data-testid="guest-notice"
          className={`rounded-lg border px-4 py-3 text-sm font-medium text-ink ${
            notice.tone === "error" ? "border-red bg-red-soft" : "border-moss bg-moss-soft"
          }`}
        >
          {notice.message}
        </div>
      ) : null}

      <Card padding="md" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <Input
              label={t("searchLabel")}
              placeholder={t("searchPlaceholder")}
              leadingIcon={
                <Search className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              inputSize="md"
              data-testid="guest-search-input"
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:w-36">
            <label htmlFor="guest-filter-vip" className="text-sm font-medium text-ink">
              {t("filterVip")}
            </label>
            <select
              id="guest-filter-vip"
              value={filterVip}
              onChange={(event) => setFilterVip(event.target.value as "any" | "true" | "false")}
              className={selectClassName}
            >
              <option value="any">{t("filterAll")}</option>
              <option value="true">{t("filterYes")}</option>
              <option value="false">{t("filterNo")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5 sm:w-44">
            <label htmlFor="guest-filter-allergy" className="text-sm font-medium text-ink">
              {t("filterAllergy")}
            </label>
            <select
              id="guest-filter-allergy"
              value={filterAllergy}
              onChange={(event) => setFilterAllergy(event.target.value)}
              className={selectClassName}
            >
              <option value="all">{t("filterAll")}</option>
              {PRIORITY_ALLERGENS.map((allergen) => (
                <option key={allergen} value={allergen}>
                  {allergenLabel(allergen)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5 sm:w-36">
            <label htmlFor="guest-filter-noshow" className="text-sm font-medium text-ink">
              {t("filterNoShow")}
            </label>
            <select
              id="guest-filter-noshow"
              value={filterNoShow}
              onChange={(event) => setFilterNoShow(event.target.value as "any" | "true" | "false")}
              className={selectClassName}
            >
              <option value="any">{t("filterAll")}</option>
              <option value="true">{t("filterYes")}</option>
              <option value="false">{t("filterNo")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5 sm:w-44">
            <label htmlFor="guest-filter-source" className="text-sm font-medium text-ink">
              {t("filterSource")}
            </label>
            <select
              id="guest-filter-source"
              value={filterSource}
              onChange={(event) => setFilterSource(event.target.value)}
              className={selectClassName}
            >
              <option value="all">{t("filterAll")}</option>
              {RESERVATION_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {sourceLabel(source)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
          <div className="w-full sm:w-44">
            <Input
              label={t("filterLastVisitFrom")}
              type="date"
              value={filterLastVisitFrom}
              onChange={(event) => setFilterLastVisitFrom(event.target.value)}
              inputSize="md"
            />
          </div>
          <div className="w-full sm:w-44">
            <Input
              label={t("filterLastVisitTo")}
              type="date"
              value={filterLastVisitTo}
              onChange={(event) => setFilterLastVisitTo(event.target.value)}
              inputSize="md"
            />
          </div>
          <div className="w-full sm:w-48">
            <Input
              label={t("filterTag")}
              placeholder={t("filterTagPlaceholder")}
              value={filterTag}
              onChange={(event) => setFilterTag(event.target.value)}
              inputSize="md"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={clearFilters}
            data-testid="guest-clear-filters"
          >
            {t("filterClear")}
          </Button>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_440px] xl:items-start">
        <Card padding="md" className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">{t("listTitle")}</h2>
            <span className="vif-tabular text-xs text-ink-2">{listState.guests.length}</span>
          </div>

          {listLoading ? (
            <p role="status" className="text-sm text-ink-2">
              {t("listLoading")}
            </p>
          ) : null}
          {listError ? (
            <div role="alert" className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-red">{listError}</p>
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

          {!listLoading && !listError && listState.guests.length === 0 ? (
            <div className="rounded-md border border-line bg-surface-sunken px-4 py-6 text-center">
              <p className="text-sm font-semibold text-ink">{t("listEmptyTitle")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("listEmptyBody")}</p>
            </div>
          ) : null}

          {listState.guests.length > 0 && !listError ? (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead className="border-b border-line bg-surface-sunken text-xs font-semibold text-ink-2">
                  <tr>
                    <th scope="col" className="px-3 py-2">
                      {t("columnName")}
                    </th>
                    <th scope="col" className="px-3 py-2">
                      {t("columnContact")}
                    </th>
                    <th scope="col" className="px-3 py-2">
                      {t("columnVisits")}
                    </th>
                    <th scope="col" className="px-3 py-2">
                      {t("columnLastVisit")}
                    </th>
                    <th scope="col" className="px-3 py-2">
                      {t("columnTags")}
                    </th>
                    <th scope="col" className="px-3 py-2">
                      {t("columnConsent")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {listState.guests.map((guest) => (
                    <tr
                      key={guest.id}
                      className={`border-b border-line last:border-0 ${
                        selectedId === guest.id ? "bg-accent-soft" : ""
                      }`}
                    >
                      <td className="px-3 py-2 align-top">
                        <button
                          type="button"
                          data-testid={`guest-row-${guest.id}`}
                          aria-pressed={selectedId === guest.id}
                          onClick={() => selectGuest(guest.id)}
                          className="vif-focus-ring flex min-h-11 flex-col items-start gap-1 rounded-md text-left"
                        >
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            {guest.vip ? (
                              <Star
                                className="size-3.5 fill-current text-amber"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : null}
                            <span>{guest.name}</span>
                            {guest.vip ? (
                              <span className="rounded-xs bg-surface-sunken px-1.5 py-0.5 text-2xs font-semibold text-ink-2">
                                {t("vipLabel")}
                              </span>
                            ) : null}
                          </span>
                          {guest.allergies.length > 0 ? (
                            <span className="flex flex-wrap gap-1">
                              {guest.allergies.map((allergy) => (
                                <Badge
                                  key={allergy.id ?? `${allergy.allergen}-${allergy.severity}`}
                                  variant="allergen"
                                  size="sm"
                                >
                                  {allergenLabel(allergy.allergen)}
                                </Badge>
                              ))}
                            </span>
                          ) : null}
                        </button>
                      </td>
                      <td className="px-3 py-2 align-top text-xs text-ink-2">
                        <div className="flex flex-col gap-1">
                          {guest.phone ? <span className="vif-tabular">{guest.phone}</span> : null}
                          {guest.email ? <span className="break-all">{guest.email}</span> : null}
                        </div>
                      </td>
                      <td className="vif-tabular px-3 py-2 align-top text-ink">
                        <span>{guest.visits}</span>
                        {guest.noShowCount > 0 ? (
                          <span className="mt-1 block text-xs text-ink-2">
                            {t("noShowShort", { count: guest.noShowCount })}
                          </span>
                        ) : null}
                      </td>
                      <td className="vif-tabular px-3 py-2 align-top text-xs text-ink-2">
                        {guest.lastVisitAt
                          ? formatDate(guest.lastVisitAt, timezone)
                          : t("neverVisited")}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <span className="flex flex-wrap gap-1">
                          {guest.tags.slice(0, 4).map((tag) => (
                            <Badge key={tag} variant="tag" size="sm">
                              {tag}
                            </Badge>
                          ))}
                        </span>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <span className="flex flex-wrap gap-1">
                          {(["email", "sms"] as const).map((channel) => {
                            const allowed = guest.marketingEligibility[channel];
                            return (
                              <Badge
                                key={channel}
                                variant="status"
                                size="sm"
                                tone={allowed ? "moss" : "stone"}
                                icon={
                                  allowed ? (
                                    <Check
                                      className="size-icon-sm"
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Ban
                                      className="size-icon-sm"
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                  )
                                }
                              >
                                {channel === "email" ? t("consentEmail") : t("consentSms")}
                                {" · "}
                                {allowed
                                  ? t("consentMarketingAllowed")
                                  : t("consentMarketingBlocked")}
                              </Badge>
                            );
                          })}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {listState.pageInfo.hasMore ? (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={loadingMore}
                disabled={loadingMore}
                onClick={() => {
                  void loadMore();
                }}
              >
                {t("loadMore")}
              </Button>
            </div>
          ) : null}
        </Card>

        <Card padding="md" className="flex min-w-0 flex-col gap-5">
          {!selectedId ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Users className="size-8 text-ink-2" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-semibold text-ink">{t("selectPromptTitle")}</p>
              <p className="max-w-xs text-sm text-ink-2">{t("selectPromptBody")}</p>
            </div>
          ) : null}

          {selectedId && detailLoading && !activeProfile ? (
            <p role="status" className="text-sm text-ink-2">
              {t("profileLoading")}
            </p>
          ) : null}

          {selectedId && detailError ? (
            <div role="alert" className="flex flex-col gap-3">
              <p className="text-sm font-medium text-red">{detailError}</p>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setDetailReloadKey((value) => value + 1)}
              >
                {tErrors("retry")}
              </Button>
            </div>
          ) : null}

          {activeProfile ? (
            <>
              <GuestCard
                guest={activeProfile}
                timezone={timezone}
                onEdit={openEditDialog}
                canEdit={canEditNotes && !isReadOnlyProfile}
              />

              {activeProfile.legalHold ? (
                <div
                  role="status"
                  data-testid="guest-legal-hold"
                  className="flex items-start gap-2 rounded-md border border-red bg-red-soft px-3 py-2 text-sm text-ink"
                >
                  <TriangleAlert
                    className="mt-0.5 size-icon-sm shrink-0 text-red"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>
                    {t("legalHoldFlag")}
                    {activeProfile.legalHoldReason
                      ? ` ${t("legalHoldReason", { reason: activeProfile.legalHoldReason })}`
                      : ""}
                  </span>
                </div>
              ) : null}

              {activeProfile.deletionRequestedAt ? (
                <p
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-amber bg-amber-soft px-3 py-2 text-sm text-ink"
                >
                  <TriangleAlert
                    className="mt-0.5 size-icon-sm shrink-0 text-amber"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>
                    {t("deletionFlagged", {
                      date: formatDate(activeProfile.deletionRequestedAt, timezone),
                    })}
                  </span>
                </p>
              ) : null}

              {isReadOnlyProfile ? (
                <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm text-ink-2">
                  {t("readOnlyAnonymized")}
                </p>
              ) : null}

              <section
                aria-label={t("actionsLabel")}
                className="flex flex-col gap-2 border-t border-line pt-4"
              >
                <div className="flex flex-wrap gap-2">
                  {!isReadOnlyProfile ? (
                    <Button asChild variant="secondary" size="md">
                      <Link href="/reservations">{t("reserveAction")}</Link>
                    </Button>
                  ) : null}
                  {!isReadOnlyProfile && canEditNotes ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      leadingIcon={<Pencil className="size-4" aria-hidden="true" />}
                      onClick={openEditDialog}
                      data-testid="guest-edit-button"
                    >
                      {t("editAction")}
                    </Button>
                  ) : null}
                  {!isReadOnlyProfile && canEditAllergiesVipMerge ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      leadingIcon={<GitMerge className="size-4" aria-hidden="true" />}
                      onClick={() => {
                        if (activeProfile) {
                          openMerge(activeProfile.id);
                        }
                      }}
                      data-testid="guest-merge-button"
                    >
                      {t("mergeAction")}
                    </Button>
                  ) : null}
                  {!isReadOnlyProfile && canExportAnonymize ? (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        loading={exportBusy}
                        disabled={exportBusy}
                        leadingIcon={<Download className="size-4" aria-hidden="true" />}
                        onClick={() => {
                          void requestExport();
                        }}
                        data-testid="guest-export-button"
                      >
                        {t("exportAction")}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="md"
                        leadingIcon={<ShieldOff className="size-4" aria-hidden="true" />}
                        onClick={openAnonymizeDialog}
                        disabled={activeProfile.legalHold}
                        data-testid="guest-anonymize-button"
                      >
                        {t("anonymizeAction")}
                      </Button>
                    </>
                  ) : null}
                </div>
                {!isReadOnlyProfile && !canExportAnonymize ? (
                  <p className="text-xs text-ink-2">{t("permissionPrivacy")}</p>
                ) : null}
                {!isReadOnlyProfile && !canEditAllergiesVipMerge ? (
                  <p className="text-xs text-ink-2">{t("permissionAllergies")}</p>
                ) : null}
              </section>

              <dl className="grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-ink-2">{t("visitsLabel")}</dt>
                  <dd className="vif-tabular font-semibold text-ink">{activeProfile.visits}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">{t("noShowLabel")}</dt>
                  <dd className="vif-tabular font-semibold text-ink">
                    {activeProfile.noShowCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">{t("lastVisitLabel")}</dt>
                  <dd className="vif-tabular font-semibold text-ink">
                    {activeProfile.lastVisitAt
                      ? formatDate(activeProfile.lastVisitAt, timezone)
                      : t("neverVisited")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">{t("localeLabel")}</dt>
                  <dd className="font-semibold text-ink">{localeLabel(activeProfile.locale)}</dd>
                </div>
              </dl>

              <section className="flex flex-col gap-2 border-t border-line pt-4">
                <h3 className="text-sm font-semibold text-ink">{t("spendTitle")}</h3>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-ink-2">{t("spendTotal")}</dt>
                    <dd className="vif-tabular font-semibold text-ink">
                      {formatMoney(activeProfile.spendSummary.totalSpendCents)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-2">{t("spendAverage")}</dt>
                    <dd className="vif-tabular font-semibold text-ink">
                      {formatMoney(activeProfile.spendSummary.averageCheckCents)}
                    </dd>
                  </div>
                </dl>
                <p className="vif-tabular text-xs text-ink-2">
                  {t("closedChecks", { count: activeProfile.spendSummary.closedCheckCount })}
                </p>
              </section>

              <section
                data-testid="guest-consents"
                className="flex flex-col gap-3 border-t border-line pt-4"
              >
                <h3 className="text-sm font-semibold text-ink">{t("consentTitle")}</h3>
                <div className="flex flex-col gap-3">
                  {activeProfile.consentState.map((state) => {
                    const channelKey = state.channel === "email" ? "consentEmail" : "consentSms";
                    const purposeKey =
                      state.purpose === "marketing" ? "consentMarketing" : "consentTransactional";
                    const label = `${t(channelKey)} · ${t(purposeKey)}`;
                    const busy = consentBusy === `${state.channel}:${state.purpose}`;
                    const marketingAllowed =
                      state.channel === "email"
                        ? activeProfile.marketingEligibility.email
                        : activeProfile.marketingEligibility.sms;
                    return (
                      <div
                        key={`${state.channel}-${state.purpose}`}
                        data-testid={`consent-${state.channel}-${state.purpose}`}
                        className="rounded-md border border-line bg-surface-sunken p-3"
                      >
                        <Switch
                          label={label}
                          checked={state.granted}
                          disabled={busy || isReadOnlyProfile || consentBusy !== null}
                          onCheckedChange={(checked) => {
                            void updateConsent(state.channel, state.purpose, checked);
                          }}
                        />
                        <p className="mt-1.5 text-xs text-ink-2">
                          {state.recordedAt
                            ? t("consentLastUpdate", {
                                date: formatDateTime(state.recordedAt, timezone),
                                source: state.source ?? "",
                              })
                            : t("consentNeverUpdated")}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                          <span>{t(consentStateKey(state.basis))}</span>
                          {state.purpose === "marketing" ? (
                            <span className="inline-flex items-center gap-1 font-medium text-ink">
                              {marketingAllowed ? (
                                <Check
                                  className="size-3.5 text-moss"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              ) : (
                                <Ban
                                  className="size-3.5 text-ink-2"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              )}
                              {marketingAllowed
                                ? t("consentMarketingAllowed")
                                : t("consentMarketingBlocked")}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <h4 className="mt-2 text-xs font-semibold text-ink-2">{t("consentLogTitle")}</h4>
                {activeProfile.consents.length === 0 ? (
                  <p className="text-sm text-ink-2">{t("consentLogEmpty")}</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                    <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                      <thead className="border-b border-line bg-surface-sunken font-semibold text-ink-2">
                        <tr>
                          <th scope="col" className="px-2 py-1.5">
                            {t("columnConsentDate")}
                          </th>
                          <th scope="col" className="px-2 py-1.5">
                            {t("columnConsentChannel")}
                          </th>
                          <th scope="col" className="px-2 py-1.5">
                            {t("columnConsentPurpose")}
                          </th>
                          <th scope="col" className="px-2 py-1.5">
                            {t("columnConsentState")}
                          </th>
                          <th scope="col" className="px-2 py-1.5">
                            {t("columnConsentSource")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...activeProfile.consents].reverse().map((entry) => (
                          <tr
                            key={entry.id}
                            className="border-b border-line last:border-0"
                            data-testid="consent-log-entry"
                          >
                            <td className="vif-tabular px-2 py-1.5 text-ink-2">
                              {formatDateTime(entry.createdAt, timezone)}
                            </td>
                            <td className="px-2 py-1.5">
                              {entry.channel === "email" ? t("consentEmail") : t("consentSms")}
                            </td>
                            <td className="px-2 py-1.5">
                              {entry.purpose === "marketing"
                                ? t("consentMarketing")
                                : t("consentTransactional")}
                            </td>
                            <td className="px-2 py-1.5">
                              {entry.granted ? t("consentGranted") : t("consentDenied")}
                            </td>
                            <td className="px-2 py-1.5 text-ink-2">{entry.source}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section
                data-testid="guest-timeline"
                className="flex flex-col gap-4 border-t border-line pt-4"
              >
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <History className="size-4 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
                  {t("visitTimelineTitle")}
                </h3>

                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-semibold text-ink-2">{t("reservationsTitle")}</h4>
                  {activeProfile.reservations.length === 0 ? (
                    <p className="text-sm text-ink-2">{t("noReservations")}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {activeProfile.reservations.map((reservation: GuestReservation) => (
                        <li
                          key={reservation.id}
                          className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="vif-tabular font-medium text-ink">
                              {formatDateTime(reservation.startAt, timezone)}
                            </span>
                            <Badge variant="tag" size="sm">
                              {reservationStatusLabel(reservation.status)}
                            </Badge>
                          </div>
                          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                            <span>
                              {tRes("detailParty")} : {reservation.partySize}
                            </span>
                            {reservation.tableLabel ? (
                              <span>
                                {tRes("detailTable")} : {reservation.tableLabel}
                              </span>
                            ) : null}
                            <span>{sourceLabel(reservation.source)}</span>
                          </p>
                          {reservation.notes ? (
                            <p className="mt-1 text-xs text-ink-2">{reservation.notes}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-semibold text-ink-2">{t("sessionsTitle")}</h4>
                  {activeProfile.sessions.length === 0 ? (
                    <p className="text-sm text-ink-2">{t("noSessions")}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {activeProfile.sessions.map((session: GuestSession) => (
                        <li
                          key={session.id}
                          className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="vif-tabular font-medium text-ink">
                              {formatDateTime(session.openedAt, timezone)}
                            </span>
                            <Badge variant="tag" size="sm">
                              {checkLabel(session)}
                            </Badge>
                          </div>
                          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                            <span className="inline-flex items-center gap-1">
                              <Users className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                              {session.covers}
                            </span>
                            {session.tableLabel ? (
                              <span>
                                {tRes("detailTable")} : {session.tableLabel}
                              </span>
                            ) : null}
                            {session.serverName ? <span>{session.serverName}</span> : null}
                            {session.checkTotalCents !== null ? (
                              <span className="vif-tabular font-medium text-ink">
                                {formatMoney(session.checkTotalCents)}
                              </span>
                            ) : null}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-semibold text-ink-2">{t("waitlistTitle")}</h4>
                  {activeProfile.waitlistEntries.length === 0 ? (
                    <p className="text-sm text-ink-2">{t("noWaitlist")}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {activeProfile.waitlistEntries.map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="vif-tabular font-medium text-ink">
                              {formatDateTime(entry.createdAt, timezone)}
                            </span>
                            <Badge variant="tag" size="sm">
                              {entry.status}
                            </Badge>
                          </div>
                          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                            <span>
                              {tRes("detailParty")} : {entry.partySize}
                            </span>
                            <span className="vif-tabular">
                              {t("waitlistQuote", { min: entry.quotedMin, max: entry.quotedMax })}
                            </span>
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </>
          ) : null}
        </Card>
      </div>

      {activeProfile ? (
        <GuestHud
          guest={activeProfile}
          timezone={timezone}
          expanded={hudExpanded}
          onToggle={() => setHudExpanded((value) => !value)}
          canEditNotes={canEditNotes}
          canEditAllergiesVipMerge={canEditAllergiesVipMerge}
          canExportAnonymize={canExportAnonymize}
          exportBusy={exportBusy}
          onEdit={openEditDialog}
          onMerge={() => openMerge(activeProfile.id)}
          onExport={() => {
            void requestExport();
          }}
        />
      ) : null}

      {/* Create guest dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!createBusy) {
            setCreateOpen(open);
          }
        }}
        title={t("createTitle")}
        closeLabel={tCommon("close")}
      >
        <div data-testid="guest-create-dialog" className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("nameLabel")}
              value={createForm.name}
              onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })}
              inputSize="lg"
              data-testid="guest-create-name"
            />
            <Input
              label={t("phoneLabel")}
              type="tel"
              value={createForm.phone}
              onChange={(event) => setCreateForm({ ...createForm, phone: event.target.value })}
              inputSize="lg"
              data-testid="guest-create-phone"
            />
            <Input
              label={t("emailLabel")}
              type="email"
              value={createForm.email}
              onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })}
              inputSize="lg"
              data-testid="guest-create-email"
            />
            <Input
              label={t("tagsLabel")}
              placeholder={t("tagsPlaceholder")}
              value={createForm.tags}
              onChange={(event) => setCreateForm({ ...createForm, tags: event.target.value })}
              inputSize="lg"
              data-testid="guest-create-tags"
            />
          </div>
          <Textarea
            label={t("notesLabel")}
            value={createForm.notes}
            onChange={(event) => setCreateForm({ ...createForm, notes: event.target.value })}
            textareaSize="md"
            data-testid="guest-create-notes"
          />

          {createDuplicates.length > 0 ? (
            <div
              role="alert"
              data-testid="guest-duplicate-state"
              className="flex flex-col gap-3 rounded-md border border-amber bg-amber-soft p-3"
            >
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <TriangleAlert className="size-4 text-amber" strokeWidth={2} aria-hidden="true" />
                  {t("duplicateDetected")}
                </p>
                <p className="mt-1 text-sm text-ink-2">{t("duplicateBody")}</p>
              </div>
              <ul className="flex flex-col gap-2">
                {createDuplicates.map((match) => (
                  <li
                    key={match.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface p-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{match.name}</p>
                      <p className="text-xs text-ink-2">
                        {[match.phone, match.email].filter(Boolean).join(" ")}
                      </p>
                      <p className="text-xs text-ink-2">
                        {t("duplicateMatchedBy", {
                          field:
                            match.matchedBy === "email" ? t("duplicateEmail") : t("duplicatePhone"),
                        })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openViewFromCreate(match.id)}
                      >
                        {t("openProfile")}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openMergeFromCreate(match.id)}
                      >
                        {t("mergeAction")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {createError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {createError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setCreateOpen(false)}
              disabled={createBusy}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              size="md"
              loading={createBusy}
              disabled={createBusy || createForm.name.trim().length === 0}
              onClick={() => {
                void submitCreate();
              }}
              data-testid="guest-create-submit"
            >
              {t("createSubmit")}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Edit guest dialog */}
      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          if (!editBusy) {
            setEditOpen(open);
          }
        }}
        title={t("editTitle")}
        closeLabel={tCommon("close")}
        className="sm:max-w-3xl"
      >
        <div data-testid="guest-edit-dialog" className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={t("nameLabel")}
              value={editForm.name}
              onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
              inputSize="lg"
              data-testid="guest-edit-name"
            />
            <Input
              label={t("phoneLabel")}
              type="tel"
              value={editForm.phone}
              onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })}
              inputSize="lg"
              data-testid="guest-edit-phone"
            />
            <Input
              label={t("emailLabel")}
              type="email"
              value={editForm.email}
              onChange={(event) => setEditForm({ ...editForm, email: event.target.value })}
              inputSize="lg"
              data-testid="guest-edit-email"
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="guest-edit-locale" className="text-sm font-medium text-ink">
                {t("localeLabel")}
              </label>
              <select
                id="guest-edit-locale"
                value={editForm.locale}
                onChange={(event) => setEditForm({ ...editForm, locale: event.target.value })}
                className={selectClassName}
              >
                <option value="fr-CA">{localeLabel("fr-CA")}</option>
                <option value="en-CA">{localeLabel("en-CA")}</option>
              </select>
            </div>
            <Input
              label={t("tagsLabel")}
              placeholder={t("tagsPlaceholder")}
              value={editForm.tags}
              onChange={(event) => setEditForm({ ...editForm, tags: event.target.value })}
              inputSize="lg"
              data-testid="guest-edit-tags"
            />
          </div>
          <Textarea
            label={t("notesLabel")}
            value={editForm.notes}
            onChange={(event) => setEditForm({ ...editForm, notes: event.target.value })}
            textareaSize="md"
            data-testid="guest-edit-notes"
          />

          {canEditAllergiesVipMerge ? (
            <>
              <Switch
                label={t("vipToggle")}
                checked={editForm.vip}
                onCheckedChange={(checked) => setEditForm({ ...editForm, vip: checked })}
              />
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">{t("allergiesLabel")}</h3>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Plus className="size-4" aria-hidden="true" />}
                    onClick={addAllergyRow}
                  >
                    {t("addAllergy")}
                  </Button>
                </div>
                {editAllergies.length === 0 ? (
                  <p className="text-sm text-ink-2">{t("noAllergiesEdit")}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {editAllergies.map((row, index) => (
                      <li
                        key={row.id}
                        className="grid gap-2 rounded-md border border-line bg-surface-sunken p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-end"
                      >
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`guest-edit-allergy-${index}`}
                            className="text-xs font-medium text-ink-2"
                          >
                            {t("allergenLabel")}
                          </label>
                          <select
                            id={`guest-edit-allergy-${index}`}
                            value={row.allergen}
                            onChange={(event) =>
                              setEditAllergies((previous) =>
                                previous.map((entry, rowIndex) =>
                                  rowIndex === index
                                    ? { ...entry, allergen: event.target.value }
                                    : entry,
                                ),
                              )
                            }
                            className={selectClassName}
                          >
                            {allergenOptions.map((allergen) => (
                              <option key={allergen} value={allergen}>
                                {allergenLabel(allergen)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`guest-edit-severity-${index}`}
                            className="text-xs font-medium text-ink-2"
                          >
                            {t("severityLabel")}
                          </label>
                          <select
                            id={`guest-edit-severity-${index}`}
                            value={row.severity}
                            onChange={(event) =>
                              setEditAllergies((previous) =>
                                previous.map((entry, rowIndex) =>
                                  rowIndex === index
                                    ? { ...entry, severity: event.target.value }
                                    : entry,
                                ),
                              )
                            }
                            className={selectClassName}
                          >
                            {SEVERITIES.map((severity) => (
                              <option key={severity} value={severity}>
                                {severityLabel(severity)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <Input
                          label={t("allergyNotesLabel")}
                          value={row.notes}
                          onChange={(event) =>
                            setEditAllergies((previous) =>
                              previous.map((entry, rowIndex) =>
                                rowIndex === index
                                  ? { ...entry, notes: event.target.value }
                                  : entry,
                              ),
                            )
                          }
                          inputSize="md"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeAllergyRow(index)}
                        >
                          {t("removeAllergy")}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-xs text-ink-2">
              {t("permissionAllergies")}
            </p>
          )}

          {editError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {editError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setEditOpen(false)}
              disabled={editBusy}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              size="md"
              loading={editBusy}
              disabled={editBusy}
              onClick={() => {
                void submitEdit();
              }}
              data-testid="guest-edit-submit"
            >
              {t("editSubmit")}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Merge dialog */}
      <Dialog
        open={mergeOpen}
        onOpenChange={(open) => {
          if (!mergeBusy) {
            setMergeOpen(open);
          }
        }}
        title={t("mergeTitle")}
        description={t("mergeBody")}
        closeLabel={tCommon("close")}
        className="sm:max-w-3xl"
      >
        <div data-testid="guest-merge-dialog" className="flex flex-col gap-4">
          {mergeLoading ? (
            <p role="status" className="text-sm text-ink-2">
              {tCommon("loading")}
            </p>
          ) : null}
          {mergeError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {mergeError}
            </p>
          ) : null}

          {!mergeSecond ? (
            <div className="flex flex-col gap-3">
              {mergeFirst ? (
                <div className="rounded-md border border-line bg-surface-sunken p-3">
                  <p className="text-xs font-semibold text-ink-2">{t("mergePrimaryTag")}</p>
                  <p className="mt-1 text-base font-semibold text-ink">{mergeFirst.name}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                    <span className="vif-tabular">
                      {t("visitsCount", { count: mergeFirst.visits })}
                    </span>
                    {mergeFirst.phone ? (
                      <span className="vif-tabular">{mergeFirst.phone}</span>
                    ) : null}
                    {mergeFirst.email ? <span>{mergeFirst.email}</span> : null}
                  </p>
                </div>
              ) : null}
              <Input
                label={t("mergeFindDuplicate")}
                placeholder={t("mergeFindPlaceholder")}
                leadingIcon={
                  <Search className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                value={mergeSearch}
                onChange={(event) => setMergeSearch(event.target.value)}
                inputSize="md"
                data-testid="guest-merge-search"
              />
              <p className="text-sm text-ink-2">{t("mergePickDuplicate")}</p>
              {mergeSearchLoading ? (
                <p role="status" className="text-sm text-ink-2">
                  {tCommon("loading")}
                </p>
              ) : null}
              {mergeResults.length > 0 ? (
                <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
                  {mergeResults.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        data-testid={`guest-merge-candidate-${row.id}`}
                        onClick={() => {
                          void chooseMergeDuplicate(row);
                        }}
                        className="vif-focus-ring flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2 text-left text-sm hover:border-line-strong hover:bg-surface-raised"
                      >
                        <span className="font-semibold text-ink">{row.name}</span>
                        <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                          {row.phone ? <span className="vif-tabular">{row.phone}</span> : null}
                          {row.email ? <span>{row.email}</span> : null}
                          <span className="vif-tabular">
                            {t("visitsCount", { count: row.visits })}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {[mergePrimary, mergeDuplicate].map((detail, columnIndex) => {
                  if (!detail) {
                    return null;
                  }
                  const isPrimary = mergePrimary?.id === detail.id;
                  const roleLabel = isPrimary ? t("mergePrimaryTag") : t("mergeDuplicateTag");
                  const columnKey = columnIndex === 0 ? "primary" : "duplicate";
                  return (
                    <div
                      key={detail.id}
                      data-testid={`guest-merge-column-${columnKey}`}
                      className={`flex flex-col gap-2 rounded-md border p-3 ${
                        isPrimary ? "border-accent bg-accent-soft" : "border-line bg-surface-sunken"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="tag" size="sm">
                          {roleLabel}
                        </Badge>
                        {!isPrimary ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => chooseMergePrimary(detail.id)}
                          >
                            {t("mergeChoosePrimary")}
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-base font-semibold text-ink">{detail.name}</p>
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                        <span className="vif-tabular">
                          {t("visitsCount", { count: detail.visits })}
                        </span>
                        <span className="vif-tabular">
                          {t("mergePreviewReservations", { count: detail.reservations.length })}
                        </span>
                      </p>
                      <p className="flex flex-wrap gap-1">
                        {detail.tags.slice(0, 4).map((tag) => (
                          <Badge key={tag} variant="tag" size="sm">
                            {tag}
                          </Badge>
                        ))}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-3">
                {MERGE_FIELDS.map((field) => (
                  <div key={field} className="flex flex-col gap-1.5">
                    <p className="text-xs font-semibold text-ink-2">{mergeFieldLabel(field)}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {mergePrimary && mergeDuplicate
                        ? (["primary", "duplicate"] as const).map((side) => {
                            const detail = side === "primary" ? mergePrimary : mergeDuplicate;
                            const selected = mergeFieldChoice[field] === side;
                            return (
                              <button
                                key={side}
                                type="button"
                                aria-pressed={selected}
                                data-testid={`guest-merge-field-${field}-${side}`}
                                onClick={() =>
                                  setMergeFieldChoice((previous) => ({
                                    ...previous,
                                    [field]: side,
                                  }))
                                }
                                className={`vif-focus-ring min-h-11 rounded-md border px-3 py-2 text-left text-sm ${
                                  selected
                                    ? "border-accent bg-accent-soft text-ink"
                                    : "border-line bg-surface text-ink-2 hover:border-line-strong"
                                }`}
                              >
                                <span className="line-clamp-2 whitespace-pre-line text-ink">
                                  {fieldValue(detail, field)}
                                </span>
                              </button>
                            );
                          })
                        : null}
                    </div>
                  </div>
                ))}
              </div>

              {mergePrimary && mergeDuplicate ? (
                <div className="rounded-md border border-line bg-surface-sunken p-3">
                  <h3 className="text-sm font-semibold text-ink">{t("mergePreviewTitle")}</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-xs text-ink-2 sm:grid-cols-4">
                    <div>
                      <dt>{t("visitsLabel")}</dt>
                      <dd className="vif-tabular text-sm font-semibold text-ink">
                        {mergePrimary.visits + mergeDuplicate.visits}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("reservationsTitle")}</dt>
                      <dd className="vif-tabular text-sm font-semibold text-ink">
                        {mergePrimary.reservations.length + mergeDuplicate.reservations.length}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("sessionsTitle")}</dt>
                      <dd className="vif-tabular text-sm font-semibold text-ink">
                        {mergePrimary.sessions.length + mergeDuplicate.sessions.length}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("consentLogTitle")}</dt>
                      <dd className="vif-tabular text-sm font-semibold text-ink">
                        {mergePrimary.consents.length + mergeDuplicate.consents.length}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}

              {mergeError ? (
                <p role="alert" className="text-sm font-medium text-red">
                  {mergeError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setMergeOpen(false)}
                  disabled={mergeBusy}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="button"
                  size="md"
                  loading={mergeBusy}
                  disabled={mergeBusy || !mergePrimary || !mergeDuplicate}
                  onClick={() => {
                    void submitMerge();
                  }}
                  data-testid="guest-merge-confirm"
                >
                  {t("mergeConfirm")}
                </Button>
              </div>
            </div>
          )}

          {!mergeSecond ? (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setMergeOpen(false)}
                disabled={mergeBusy}
              >
                {t("cancel")}
              </Button>
            </div>
          ) : null}
        </div>
      </Dialog>

      {/* Export dialog */}
      <Dialog
        open={exportOpen}
        onOpenChange={(open) => {
          if (!exportBusy) {
            setExportOpen(open);
          }
        }}
        title={t("exportTitle")}
        description={t("exportBody")}
        closeLabel={tCommon("close")}
      >
        <div data-testid="guest-export-dialog" className="flex flex-col gap-4">
          {exportError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {exportError}
            </p>
          ) : null}
          {exportInfo ? (
            <>
              <p role="status" className="text-sm font-medium text-ink">
                {t("exportSuccess")}
              </p>
              <p className="text-sm text-ink-2">
                {t("exportCounts", {
                  allergies: exportInfo.counts.allergies,
                  tags: exportInfo.counts.tags,
                  consents: exportInfo.counts.consents,
                  reservations: exportInfo.counts.reservations,
                })}
              </p>
              <p className="vif-tabular text-xs text-ink-2">
                {t("exportExpires", { date: formatDateTime(exportInfo.expiresAt, timezone) })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="secondary" size="md">
                  <a
                    href={exportWebUrl(exportInfo.urls.json)}
                    download
                    data-testid="guest-export-json-link"
                  >
                    {t("exportJson")}
                  </a>
                </Button>
                <Button asChild variant="secondary" size="md">
                  <a
                    href={exportWebUrl(exportInfo.urls.csv)}
                    download
                    data-testid="guest-export-csv-link"
                  >
                    {t("exportCsv")}
                  </a>
                </Button>
              </div>
            </>
          ) : null}
          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setExportOpen(false)}
            >
              {tCommon("close")}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Anonymize dialog */}
      <Dialog
        open={anonymizeOpen}
        onOpenChange={(open) => {
          if (!anonymizeBusy) {
            setAnonymizeOpen(open);
          }
        }}
        title={t("anonymizeTitle")}
        description={t("anonymizeBody")}
        closeLabel={tCommon("close")}
        destructive
      >
        <div data-testid="guest-anonymize-dialog" className="flex flex-col gap-4">
          <Checkbox
            label={t("anonymizeConfirm")}
            checked={anonymizeConfirm}
            onCheckedChange={(checked) => setAnonymizeConfirm(checked === true)}
          />
          <Input
            label={t("anonymizeReason")}
            value={anonymizeReason}
            onChange={(event) => setAnonymizeReason(event.target.value)}
            inputSize="lg"
          />
          {anonymizeError ? (
            <p role="alert" className="text-sm font-medium text-red">
              {anonymizeError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setAnonymizeOpen(false)}
              disabled={anonymizeBusy}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="danger"
              size="md"
              loading={anonymizeBusy}
              disabled={anonymizeBusy || !anonymizeConfirm}
              onClick={() => {
                void submitAnonymize();
              }}
              data-testid="guest-anonymize-submit"
            >
              {t("anonymizeSubmit")}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
