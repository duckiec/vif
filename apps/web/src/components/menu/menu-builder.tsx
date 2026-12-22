"use client";

import { Badge, Button, buttonVariants, Checkbox, Dialog, IconButton, Input } from "@vif/ui";
import {
  Cloud,
  FilePlus2,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Send,
  TriangleAlert,
  UtensilsCrossed,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { issuesFromApiError, MenuRequestError, menuJson } from "@/features/menu/client";
import {
  findCategoryForItem,
  findMenuItem,
  formatMenuPrice,
  treeToSavePayload,
  validateMenuTree,
  validationMessageKey,
} from "@/features/menu/model";
import type {
  MenuCategory,
  MenuListResponse,
  MenuSummary,
  MenuTree,
  MenuValidationIssue,
} from "@/features/menu/types";
import { AllergenMatrixView } from "./allergen-matrix-view";
import { MenuItemEditor } from "./menu-item-editor";
import { MoneyInput } from "./money-input";

export interface MenuBuilderProps {
  venueId: string;
  venueName: string;
  venueSlug: string | null;
  canEdit: boolean;
  initialList: MenuListResponse;
  initialTree: MenuTree | null;
}

type Notice = { tone: "success" | "error" | "info"; message: string };
type SaveState = "idle" | "saving" | "saved" | "error";
type PublishDialog = "none" | "blocked" | "confirm";
type CategoryDialogState = { mode: "create" } | { mode: "edit"; category: MenuCategory };

interface NewItemForm {
  categoryId: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  stationId: string;
}

interface GroupForm {
  nameFr: string;
  nameEn: string;
  min: string;
  max: string;
  required: boolean;
}

interface OptionForm {
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
}

interface RemoveGroupTarget {
  itemId: string;
  groupId: string;
}

interface RemoveOptionTarget {
  itemId: string;
  groupId: string;
  optionId: string;
}

function defaultSelection(tree: MenuTree): { categoryId: string | null; itemId: string | null } {
  const category =
    tree.categories.find((entry) => entry.items.some((item) => !item.archived)) ??
    tree.categories[0] ??
    null;
  const item = category?.items.find((entry) => !entry.archived) ?? null;
  return { categoryId: category?.id ?? null, itemId: item?.id ?? null };
}

function statusKey(status: string): "statusPublished" | "statusArchived" | "statusDraft" {
  if (status === "published") {
    return "statusPublished";
  }
  if (status === "archived") {
    return "statusArchived";
  }
  return "statusDraft";
}

export function MenuBuilder({
  venueId,
  venueName,
  venueSlug,
  canEdit,
  initialList,
  initialTree,
}: MenuBuilderProps) {
  const t = useTranslations("menu");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const initialSelection = initialTree
    ? defaultSelection(initialTree)
    : { categoryId: null, itemId: null };

  const [menus, setMenus] = useState<MenuSummary[]>(initialList.menus);
  const [selectedMenuId, setSelectedMenuId] = useState<string | null>(
    initialTree?.id ??
      initialList.menus.find((entry) => canEdit && entry.status === "draft")?.id ??
      initialList.menus[0]?.id ??
      null,
  );
  const selectedMenuIdRef = useRef(selectedMenuId);
  const [tree, setTreeState] = useState<MenuTree | null>(initialTree);
  const treeRef = useRef<MenuTree | null>(initialTree);
  const [dirty, setDirtyState] = useState(false);
  const dirtyRef = useRef(false);
  const revisionRef = useRef(0);
  const savingPromiseRef = useRef<Promise<MenuTree | null> | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [treeLoading, setTreeLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [view, setView] = useState<"editor" | "allergens">("editor");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    initialSelection.categoryId,
  );
  const categoryIdRef = useRef(initialSelection.categoryId);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(initialSelection.itemId);
  const itemIdRef = useRef(initialSelection.itemId);

  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [newMenuName, setNewMenuName] = useState("");
  const [newMenuError, setNewMenuError] = useState<string | null>(null);

  const [categoryDialog, setCategoryDialog] = useState<CategoryDialogState | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryNameEn, setCategoryNameEn] = useState("");
  const [categoryNameError, setCategoryNameError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<MenuCategory | null>(null);

  const [newItemOpen, setNewItemOpen] = useState(false);
  const [newItemForm, setNewItemForm] = useState<NewItemForm>({
    categoryId: "",
    nameFr: "",
    nameEn: "",
    priceCents: 0,
    stationId: "",
  });
  const [newItemError, setNewItemError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<{ itemId: string; name: string } | null>(null);

  const [groupDialogItemId, setGroupDialogItemId] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState<GroupForm>({
    nameFr: "",
    nameEn: "",
    min: "0",
    max: "",
    required: false,
  });
  const [groupError, setGroupError] = useState<string | null>(null);

  const [optionDialog, setOptionDialog] = useState<{ itemId: string; groupId: string } | null>(
    null,
  );
  const [optionForm, setOptionForm] = useState<OptionForm>({
    nameFr: "",
    nameEn: "",
    priceDeltaCents: 0,
  });
  const [optionError, setOptionError] = useState<string | null>(null);

  const [removeGroupTarget, setRemoveGroupTarget] = useState<RemoveGroupTarget | null>(null);
  const [removeOptionTarget, setRemoveOptionTarget] = useState<RemoveOptionTarget | null>(null);

  const [publishDialog, setPublishDialog] = useState<PublishDialog>("none");
  const [serverIssues, setServerIssues] = useState<MenuValidationIssue[] | null>(null);
  const [focusField, setFocusField] = useState<{ itemId: string; field: string } | null>(null);

  function setDirty(next: boolean): void {
    dirtyRef.current = next;
    setDirtyState(next);
  }

  function setSelection(categoryId: string | null, itemId: string | null): void {
    categoryIdRef.current = categoryId;
    itemIdRef.current = itemId;
    setSelectedCategoryId(categoryId);
    setSelectedItemId(itemId);
  }

  function updateMenuSummary(next: MenuTree): void {
    setMenus((prev) =>
      prev.map((entry) =>
        entry.id === next.id
          ? {
              ...entry,
              name: next.name,
              status: next.status,
              version: next.version,
              publishedAt: next.publishedAt,
              updatedAt: next.updatedAt,
              categories: next.summary.categories,
              items: next.summary.items,
              archivedItems: next.summary.archivedItems,
            }
          : entry,
      ),
    );
  }

  function applyTree(next: MenuTree | null, nextDirty = false): void {
    treeRef.current = next;
    setTreeState(next);
    setDirty(nextDirty);
    if (next) {
      updateMenuSummary(next);
    }
  }

  function updateTreeLocal(updater: (current: MenuTree) => MenuTree): void {
    const current = treeRef.current;
    if (!current || !canEdit || current.status !== "draft") {
      return;
    }
    const next = updater(current);
    if (next === current) {
      return;
    }
    revisionRef.current += 1;
    treeRef.current = next;
    setTreeState(next);
    setDirty(true);
    setSaveState("idle");
    setServerIssues(null);
  }

  function updateItemLocal(
    itemId: string,
    patch: Partial<MenuTree["categories"][number]["items"][number]>,
  ): void {
    updateTreeLocal((current) => ({
      ...current,
      categories: current.categories.map((category) => ({
        ...category,
        items: category.items.map((item) => {
          if (item.id !== itemId) {
            return item;
          }
          const merged = { ...item, ...patch };
          return {
            ...merged,
            marginCents: merged.priceCents - merged.costCents,
            foodCostBps:
              merged.priceCents > 0
                ? Math.round((merged.costCents / merged.priceCents) * 10_000)
                : 0,
          };
        }),
      })),
    }));
  }

  function moveItemLocal(itemId: string, targetCategoryId: string): void {
    const currentTree = treeRef.current;
    const moving = currentTree ? findMenuItem(currentTree, itemId) : null;
    if (!moving || moving.categoryId === targetCategoryId) {
      return;
    }
    updateTreeLocal((current) => {
      const movedItem = { ...moving, categoryId: targetCategoryId };
      return {
        ...current,
        categories: current.categories.map((category) => {
          if (category.id === targetCategoryId) {
            return { ...category, items: [...category.items, movedItem] };
          }
          return { ...category, items: category.items.filter((item) => item.id !== itemId) };
        }),
      };
    });
    setSelection(targetCategoryId, itemId);
  }

  function toggleItemAllergen(itemId: string, allergen: string): void {
    const item = treeRef.current ? findMenuItem(treeRef.current, itemId) : null;
    if (!item) {
      return;
    }
    const exists = item.allergens.some((entry) => entry.toLowerCase() === allergen.toLowerCase());
    const allergens = exists
      ? item.allergens.filter((entry) => entry.toLowerCase() !== allergen.toLowerCase())
      : [...item.allergens, allergen];
    updateItemLocal(itemId, { allergens });
  }

  async function saveDraft(silent = false): Promise<MenuTree | null> {
    if (savingPromiseRef.current) {
      const previous = await savingPromiseRef.current.catch(() => null);
      if (!dirtyRef.current) {
        return previous;
      }
    }
    const current = treeRef.current;
    if (!canEdit || !current || current.status !== "draft") {
      return current;
    }
    const revisionAtStart = revisionRef.current;
    if (!silent) {
      setSaveState("saving");
    }
    const promise = (async (): Promise<MenuTree | null> => {
      try {
        if (!silent) {
          setSaveState("saving");
        }
        const saved = await menuJson<MenuTree>(
          `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}`,
          { method: "PUT", body: treeToSavePayload(current) },
        );
        if (revisionRef.current === revisionAtStart) {
          treeRef.current = saved;
          setTreeState(saved);
          setDirty(false);
          updateMenuSummary(saved);
          setSaveState("saved");
        } else {
          setSaveState("idle");
        }
        return saved;
      } catch (error) {
        setSaveState("error");
        if (
          error instanceof MenuRequestError &&
          (error.code === "menu_immutable" ||
            error.errors.some((entry) => entry.code === "menu_immutable"))
        ) {
          setNotice({ tone: "error", message: t("publishedImmutable") });
        } else {
          setNotice({ tone: "error", message: t("saveError") });
        }
        return null;
      } finally {
        savingPromiseRef.current = null;
      }
    })();
    savingPromiseRef.current = promise;
    return promise;
  }

  const saveDraftRef = useRef(saveDraft);
  saveDraftRef.current = saveDraft;

  useEffect(() => {
    if (!canEdit || !dirty || tree?.status !== "draft") {
      return;
    }
    const timer = window.setInterval(() => {
      void saveDraftRef.current(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [canEdit, dirty, tree?.status]);

  async function ensureSaved(): Promise<boolean> {
    if (!canEdit || !treeRef.current || treeRef.current.status !== "draft") {
      return true;
    }
    if (!dirtyRef.current) {
      return true;
    }
    const saved = await saveDraft(true);
    return saved !== null;
  }

  async function refreshMenus(): Promise<void> {
    try {
      const query = canEdit ? "?includeDrafts=1" : "";
      const data = await menuJson<MenuListResponse>(
        `/api/venues/${encodeURIComponent(venueId)}/menus${query}`,
      );
      setMenus(data.menus);
    } catch {
      // Keep the current list when a background refresh fails.
    }
  }

  async function reloadTree(preferred?: {
    itemId?: string | null;
    categoryId?: string | null;
  }): Promise<MenuTree | null> {
    const current = treeRef.current;
    if (!current) {
      return null;
    }
    try {
      const fresh = await menuJson<MenuTree>(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}`,
      );
      applyTree(fresh, false);
      setView("editor");
      const preferredItem = preferred?.itemId ? findMenuItem(fresh, preferred.itemId) : null;
      if (preferredItem) {
        const parent = findCategoryForItem(fresh, preferredItem.id);
        setSelection(parent?.id ?? preferredItem.categoryId, preferredItem.id);
        return fresh;
      }
      const preferredCategory = preferred?.categoryId
        ? fresh.categories.find((entry) => entry.id === preferred.categoryId)
        : null;
      if (preferredCategory) {
        const firstItem = preferredCategory.items.find((entry) => !entry.archived) ?? null;
        setSelection(preferredCategory.id, firstItem?.id ?? null);
        return fresh;
      }
      const existingItem = findMenuItem(fresh, itemIdRef.current);
      if (existingItem && !existingItem.archived) {
        const parent = findCategoryForItem(fresh, existingItem.id);
        setSelection(parent?.id ?? existingItem.categoryId, existingItem.id);
        return fresh;
      }
      const fallback = defaultSelection(fresh);
      setSelection(fallback.categoryId, fallback.itemId);
      return fresh;
    } catch {
      setNotice({ tone: "error", message: t("loadError") });
      return null;
    }
  }

  async function loadMenuById(menuId: string): Promise<void> {
    setTreeLoading(true);
    try {
      const next = await menuJson<MenuTree>(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}`,
      );
      applyTree(next, false);
      selectedMenuIdRef.current = next.id;
      setSelectedMenuId(next.id);
      const selection = defaultSelection(next);
      setSelection(selection.categoryId, selection.itemId);
      setView("editor");
      setSaveState("idle");
      setServerIssues(null);
    } catch {
      setNotice({ tone: "error", message: t("loadError") });
    } finally {
      setTreeLoading(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on mount; menu switches use handleSelectMenu.
  useEffect(() => {
    if (!treeRef.current && selectedMenuIdRef.current) {
      void loadMenuById(selectedMenuIdRef.current);
    }
  }, []);

  useEffect(() => {
    if (!focusField) {
      return;
    }
    const timer = window.setTimeout(() => {
      const candidates = [
        focusField.field,
        focusField.field.split(".")[0] ?? focusField.field,
        focusField.field.startsWith("modifierGroups") ? "modifiers" : focusField.field,
      ];
      for (const candidate of candidates) {
        const container = document.querySelector<HTMLElement>(
          `[data-field="${candidate.replace(/"/g, '\\"')}"]`,
        );
        if (!container) {
          continue;
        }
        container.scrollIntoView({ block: "center" });
        const focusable = container.matches("input, textarea, select, button")
          ? container
          : container.querySelector<HTMLElement>("input, textarea, select, button");
        focusable?.focus();
        break;
      }
      setFocusField(null);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [focusField]);

  async function handleSelectMenu(menuId: string): Promise<void> {
    if (!menuId || menuId === treeRef.current?.id) {
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setNotice(null);
    await loadMenuById(menuId);
  }

  async function handleCreateMenu(): Promise<void> {
    const name = newMenuName.trim();
    if (!name) {
      setNewMenuError(t("validationNameFr"));
      return;
    }
    setActionBusy(true);
    setNewMenuError(null);
    try {
      const created = await menuJson<MenuTree>(`/api/venues/${encodeURIComponent(venueId)}/menus`, {
        method: "POST",
        body: { name },
      });
      await refreshMenus();
      applyTree(created, false);
      selectedMenuIdRef.current = created.id;
      setSelectedMenuId(created.id);
      const selection = defaultSelection(created);
      setSelection(selection.categoryId, selection.itemId);
      setView("editor");
      setNewMenuOpen(false);
      setNewMenuName("");
      setNotice({ tone: "success", message: t("menuCreated") });
    } catch (error) {
      if (
        error instanceof MenuRequestError &&
        error.errors.some((entry) => entry.code === "menu_name_exists")
      ) {
        setNewMenuError(t("errorDuplicate"));
      } else {
        setNewMenuError(t("createMenuError"));
      }
    } finally {
      setActionBusy(false);
    }
  }

  function openCreateCategory(): void {
    setCategoryDialog({ mode: "create" });
    setCategoryName("");
    setCategoryNameEn("");
    setCategoryNameError(null);
    setCategoryError(null);
  }

  function openEditCategory(category: MenuCategory): void {
    setCategoryDialog({ mode: "edit", category });
    setCategoryName(category.name);
    setCategoryNameEn(category.nameEn ?? "");
    setCategoryNameError(null);
    setCategoryError(null);
  }

  async function handleSaveCategory(): Promise<void> {
    if (!categoryDialog || !treeRef.current) {
      return;
    }
    const name = categoryName.trim();
    const nameEn = categoryNameEn.trim();
    if (!name) {
      setCategoryNameError(t("validationCategoryFr"));
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    const current = treeRef.current;
    setActionBusy(true);
    setCategoryNameError(null);
    setCategoryError(null);
    try {
      if (categoryDialog.mode === "create") {
        const response = await menuJson<{ category: { id: string } }>(
          `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/categories`,
          {
            method: "POST",
            body: { name, nameEn: nameEn || null, sortOrder: current.categories.length + 1 },
          },
        );
        setCategoryDialog(null);
        await reloadTree({ categoryId: response.category.id });
        setNotice({ tone: "success", message: t("categoryCreated") });
      } else {
        await menuJson(
          `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/categories/${encodeURIComponent(categoryDialog.category.id)}`,
          { method: "PATCH", body: { name, nameEn: nameEn || null } },
        );
        const categoryId = categoryDialog.category.id;
        setCategoryDialog(null);
        await reloadTree({ categoryId });
        setNotice({ tone: "success", message: t("categoryUpdated") });
      }
    } catch (error) {
      if (error instanceof MenuRequestError && error.errors[0]?.code) {
        setCategoryError(t(validationMessageKey(error.errors[0].code)));
      } else {
        setCategoryError(t("actionError"));
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteCategory(): Promise<void> {
    const target = deleteCategoryTarget;
    const current = treeRef.current;
    if (!target || !current) {
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/categories/${encodeURIComponent(target.id)}`,
        { method: "DELETE" },
      );
      setDeleteCategoryTarget(null);
      await reloadTree();
      setNotice({ tone: "success", message: t("categoryDeleted") });
    } catch {
      setDeleteCategoryTarget(null);
      setNotice({ tone: "error", message: t("categoryDeleteError") });
    } finally {
      setActionBusy(false);
    }
  }

  function openNewItem(): void {
    const current = treeRef.current;
    if (!current) {
      return;
    }
    setNewItemForm({
      categoryId: categoryIdRef.current ?? current.categories[0]?.id ?? "",
      nameFr: "",
      nameEn: "",
      priceCents: 0,
      stationId: "",
    });
    setNewItemError(null);
    setNewItemOpen(true);
  }

  async function handleCreateItem(): Promise<void> {
    const current = treeRef.current;
    if (!current) {
      return;
    }
    if (!newItemForm.categoryId) {
      setNewItemError(t("validationCategoryFr"));
      return;
    }
    if (!newItemForm.nameFr.trim()) {
      setNewItemError(t("validationNameFr"));
      return;
    }
    if (!newItemForm.nameEn.trim()) {
      setNewItemError(t("validationNameEn"));
      return;
    }
    if (!Number.isInteger(newItemForm.priceCents) || newItemForm.priceCents <= 0) {
      setNewItemError(t("validationPrice"));
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    setNewItemError(null);
    try {
      const response = await menuJson<{ item: { id: string; categoryId: string } }>(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/items`,
        {
          method: "POST",
          body: {
            categoryId: newItemForm.categoryId,
            nameFr: newItemForm.nameFr.trim(),
            nameEn: newItemForm.nameEn.trim(),
            priceCents: newItemForm.priceCents,
            costCents: 0,
            taxClass: "prepared_food",
            stationId: newItemForm.stationId || null,
            dayparts: [],
            channels: ["dine_in", "qr"],
            kind: "food",
            allergens: [],
            dietary: [],
            available: true,
          },
        },
      );
      const createdId = response.item.id;
      const createdCategoryId = newItemForm.categoryId;
      setNewItemOpen(false);
      await reloadTree({ itemId: createdId, categoryId: createdCategoryId });
      setNotice({ tone: "success", message: t("itemCreated") });
    } catch {
      setNewItemError(t("actionError"));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleArchiveItem(): Promise<void> {
    const target = archiveTarget;
    const current = treeRef.current;
    if (!target || !current) {
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/items/${encodeURIComponent(target.itemId)}`,
        { method: "DELETE" },
      );
      setArchiveTarget(null);
      await reloadTree();
      setNotice({ tone: "success", message: t("archiveSuccess") });
    } catch {
      setArchiveTarget(null);
      setNotice({ tone: "error", message: t("actionError") });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRestoreItem(itemId: string): Promise<void> {
    const current = treeRef.current;
    if (!current) {
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/items/${encodeURIComponent(itemId)}`,
        { method: "PATCH", body: { archived: false } },
      );
      await reloadTree({ itemId });
      setNotice({ tone: "success", message: t("restoreSuccess") });
    } catch {
      setNotice({ tone: "error", message: t("actionError") });
    } finally {
      setActionBusy(false);
    }
  }

  function openGroupDialog(itemId: string): void {
    setGroupDialogItemId(itemId);
    setGroupForm({ nameFr: "", nameEn: "", min: "0", max: "", required: false });
    setGroupError(null);
  }

  async function handleCreateModifierGroup(): Promise<void> {
    const itemId = groupDialogItemId;
    const current = treeRef.current;
    if (!itemId || !current) {
      return;
    }
    const nameFr = groupForm.nameFr.trim();
    const nameEn = groupForm.nameEn.trim();
    const min = Number.parseInt(groupForm.min || "0", 10);
    const max = groupForm.max.trim() === "" ? null : Number.parseInt(groupForm.max.trim(), 10);
    if (!nameFr) {
      setGroupError(t("validationNameFr"));
      return;
    }
    if (!nameEn) {
      setGroupError(t("validationNameEn"));
      return;
    }
    if (!Number.isInteger(min) || min < 0) {
      setGroupError(t("validationModifierMin"));
      return;
    }
    if (max !== null && (!Number.isInteger(max) || max < min)) {
      setGroupError(t("validationModifierMax"));
      return;
    }
    if (groupForm.required && min < 1) {
      setGroupError(t("validationModifierMin"));
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    setGroupError(null);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/items/${encodeURIComponent(itemId)}/modifier-groups`,
        {
          method: "POST",
          body: {
            nameFr,
            nameEn,
            min: Number.isNaN(min) ? 0 : min,
            max,
            required: groupForm.required,
          },
        },
      );
      setGroupDialogItemId(null);
      await reloadTree({ itemId });
      setNotice({ tone: "success", message: t("groupAdded") });
    } catch (error) {
      if (error instanceof MenuRequestError && error.errors[0]?.code) {
        setGroupError(t(validationMessageKey(error.errors[0].code)));
      } else {
        setGroupError(t("actionError"));
      }
    } finally {
      setActionBusy(false);
    }
  }

  function openOptionDialog(itemId: string, groupId: string): void {
    setOptionDialog({ itemId, groupId });
    setOptionForm({ nameFr: "", nameEn: "", priceDeltaCents: 0 });
    setOptionError(null);
  }

  async function handleCreateModifierOption(): Promise<void> {
    const target = optionDialog;
    const current = treeRef.current;
    if (!target || !current) {
      return;
    }
    const nameFr = optionForm.nameFr.trim();
    const nameEn = optionForm.nameEn.trim();
    if (!nameFr) {
      setOptionError(t("validationNameFr"));
      return;
    }
    if (!nameEn) {
      setOptionError(t("validationNameEn"));
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    setOptionError(null);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/modifier-groups/${encodeURIComponent(target.groupId)}/options`,
        {
          method: "POST",
          body: {
            nameFr,
            nameEn,
            priceDeltaCents: optionForm.priceDeltaCents,
            allergens: [],
          },
        },
      );
      setOptionDialog(null);
      await reloadTree({ itemId: target.itemId });
      setNotice({ tone: "success", message: t("optionAdded") });
    } catch (error) {
      if (error instanceof MenuRequestError && error.errors[0]?.code) {
        setOptionError(t(validationMessageKey(error.errors[0].code)));
      } else {
        setOptionError(t("actionError"));
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRemoveModifierGroup(): Promise<void> {
    const target = removeGroupTarget;
    const current = treeRef.current;
    if (!target || !current) {
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/modifier-groups/${encodeURIComponent(target.groupId)}`,
        { method: "DELETE" },
      );
      setRemoveGroupTarget(null);
      await reloadTree({ itemId: target.itemId });
      setNotice({ tone: "success", message: t("groupRemoved") });
    } catch {
      setRemoveGroupTarget(null);
      setNotice({ tone: "error", message: t("actionError") });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRemoveModifierOption(): Promise<void> {
    const target = removeOptionTarget;
    const current = treeRef.current;
    if (!target || !current) {
      return;
    }
    if (!(await ensureSaved())) {
      return;
    }
    setActionBusy(true);
    try {
      await menuJson(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/modifier-options/${encodeURIComponent(target.optionId)}`,
        { method: "DELETE" },
      );
      setRemoveOptionTarget(null);
      await reloadTree({ itemId: target.itemId });
      setNotice({ tone: "success", message: t("optionRemoved") });
    } catch {
      setRemoveOptionTarget(null);
      await reloadTree({ itemId: target.itemId });
      setNotice({ tone: "error", message: t("actionError") });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCreateDraft(): Promise<void> {
    const current = treeRef.current;
    if (current?.status !== "published") {
      return;
    }
    setActionBusy(true);
    try {
      const draft = await menuJson<MenuTree>(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/draft`,
        { method: "POST" },
      );
      await refreshMenus();
      applyTree(draft, false);
      selectedMenuIdRef.current = draft.id;
      setSelectedMenuId(draft.id);
      const selection = defaultSelection(draft);
      setSelection(selection.categoryId, selection.itemId);
      setView("editor");
      setNotice({ tone: "success", message: t("draftCreated") });
    } catch {
      setNotice({ tone: "error", message: t("actionError") });
    } finally {
      setActionBusy(false);
    }
  }

  const localIssues = useMemo(() => (tree ? validateMenuTree(tree) : []), [tree]);
  const activeIssues = serverIssues ?? localIssues;

  function handlePublishClick(): void {
    const current = treeRef.current;
    if (current?.status !== "draft") {
      return;
    }
    const issues = validateMenuTree(current);
    setServerIssues(null);
    if (issues.length > 0) {
      setPublishDialog("blocked");
      return;
    }
    setPublishDialog("confirm");
  }

  async function confirmPublish(): Promise<void> {
    const current = treeRef.current;
    if (!current) {
      return;
    }
    setPublishing(true);
    try {
      if (dirtyRef.current) {
        const saved = await saveDraft(true);
        if (!saved) {
          setPublishDialog("none");
          return;
        }
      }
      const published = await menuJson<MenuTree>(
        `/api/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(current.id)}/publish`,
        { method: "POST" },
      );
      await refreshMenus();
      applyTree(published, false);
      setPublishDialog("none");
      setServerIssues(null);
      setNotice({ tone: "success", message: t("publishedSuccess") });
    } catch (error) {
      if (error instanceof MenuRequestError && error.errors.length > 0) {
        setServerIssues(issuesFromApiError(error));
        setPublishDialog("blocked");
      } else {
        setPublishDialog("none");
        setNotice({ tone: "error", message: t("actionError") });
      }
    } finally {
      setPublishing(false);
    }
  }

  function goToIssue(issue: MenuValidationIssue): void {
    const current = treeRef.current;
    setPublishDialog("none");
    if (!current) {
      return;
    }
    if (issue.itemId) {
      const item = findMenuItem(current, issue.itemId);
      if (item) {
        const parent = findCategoryForItem(current, item.id);
        setSelection(parent?.id ?? item.categoryId, item.id);
        setView("editor");
        const suffix = issue.field.startsWith(`items[${item.id}].`)
          ? issue.field.slice(`items[${item.id}].`.length)
          : issue.field;
        setFocusField({ itemId: item.id, field: suffix });
        return;
      }
    }
    if (issue.categoryId) {
      const category = current.categories.find((entry) => entry.id === issue.categoryId);
      if (category) {
        const firstItem = category.items.find((entry) => !entry.archived) ?? null;
        setSelection(category.id, firstItem?.id ?? null);
        openEditCategory(category);
        return;
      }
    }
    setView("editor");
  }

  const activeCategory = tree
    ? (tree.categories.find((entry) => entry.id === selectedCategoryId) ??
      tree.categories[0] ??
      null)
    : null;
  const selectedItem = tree ? findMenuItem(tree, selectedItemId) : null;
  const selectedItemCategory =
    tree && selectedItem ? findCategoryForItem(tree, selectedItem.id) : null;
  const readOnly = !canEdit || !tree || tree.status !== "draft";
  const reading = treeLoading && !tree;

  return (
    <div
      data-testid="menu-builder"
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-4 sm:px-6 lg:px-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
          <p className="text-sm text-ink-2">{venueName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <span className="sr-only">{t("selectLabel")}</span>
            <select
              aria-label={t("selectLabel")}
              data-testid="menu-select"
              className="vif-focus-ring min-h-11 max-w-[280px] rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink"
              value={selectedMenuId ?? ""}
              onChange={(event) => {
                void handleSelectMenu(event.target.value);
              }}
            >
              {menus.length === 0 ? <option value="">{t("noMenus")}</option> : null}
              {menus.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {`${entry.name} · ${t("versionLabel", { version: entry.version })} · ${t(statusKey(entry.status))}`}
                </option>
              ))}
            </select>
          </label>
          {venueSlug ? (
            <a
              href={`/qr/${encodeURIComponent(venueSlug)}`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary", size: "md" })}
            >
              <QrCode className="size-icon-md" aria-hidden="true" />
              {t("qrLink")}
            </a>
          ) : null}
          {canEdit ? (
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<Plus className="size-icon-md" aria-hidden="true" />}
              onClick={() => {
                setNewMenuName("");
                setNewMenuError(null);
                setNewMenuOpen(true);
              }}
            >
              {t("newMenu")}
            </Button>
          ) : null}
        </div>
      </header>

      {notice ? (
        <div
          data-testid="menu-notice"
          role={notice.tone === "error" ? "alert" : "status"}
          aria-live="polite"
          className={[
            "rounded-lg border px-3 py-2 text-sm print:hidden",
            notice.tone === "error"
              ? "border-red bg-red-soft text-ink"
              : notice.tone === "success"
                ? "border-moss bg-moss-soft text-ink"
                : "border-line bg-surface-sunken text-ink",
          ].join(" ")}
        >
          {notice.message}
        </div>
      ) : null}

      {!canEdit ? (
        <div className="rounded-lg border border-amber bg-amber-soft px-3 py-2 text-sm text-ink print:hidden">
          {t("readOnlyRole")}
        </div>
      ) : null}

      {reading ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-2">
          {t("loading")}
        </div>
      ) : null}

      {!reading && !tree ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface p-8 text-center">
          <UtensilsCrossed
            className="size-icon-lg text-ink-3"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-sm text-ink-2">{t("noMenus")}</p>
          {canEdit ? (
            <Button
              variant="primary"
              size="md"
              leadingIcon={<Plus className="size-icon-md" aria-hidden="true" />}
              onClick={() => {
                setNewMenuName("");
                setNewMenuError(null);
                setNewMenuOpen(true);
              }}
            >
              {t("newMenu")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {tree ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label={t("viewLabel")}
                className="inline-flex rounded-md bg-surface-sunken p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === "editor"}
                  data-testid="menu-tab-editor"
                  onClick={() => setView("editor")}
                  className={[
                    "vif-focus-ring min-h-11 rounded-sm px-3 text-sm font-medium transition-colors",
                    view === "editor"
                      ? "bg-surface text-ink shadow-2"
                      : "text-ink-2 hover:text-ink",
                  ].join(" ")}
                >
                  {t("viewEditor")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === "allergens"}
                  data-testid="menu-tab-allergens"
                  onClick={() => setView("allergens")}
                  className={[
                    "vif-focus-ring min-h-11 rounded-sm px-3 text-sm font-medium transition-colors",
                    view === "allergens"
                      ? "bg-surface text-ink shadow-2"
                      : "text-ink-2 hover:text-ink",
                  ].join(" ")}
                >
                  {t("viewAllergens")}
                </button>
              </div>
              <span data-testid="menu-status-badge">
                <Badge tone={tree.status === "published" ? "moss" : "amber"}>
                  {t(statusKey(tree.status))}
                </Badge>
              </span>
              <span data-testid="menu-version" className="vif-tabular text-xs text-ink-2">
                {t("versionLabel", { version: tree.version })}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && tree.status === "draft" ? (
                <>
                  <span
                    className="text-xs text-ink-2"
                    data-testid="menu-save-state"
                    aria-live="polite"
                  >
                    {saveState === "saving"
                      ? t("saving")
                      : saveState === "saved" && !dirty
                        ? t("saved")
                        : dirty
                          ? t("unsaved")
                          : ""}
                  </span>
                  <span className="hidden text-xs text-ink-2 md:inline">{t("autosaveHint")}</span>
                  <Button
                    variant="secondary"
                    size="md"
                    leadingIcon={<Save className="size-icon-md" aria-hidden="true" />}
                    loading={saveState === "saving"}
                    disabled={!dirty || actionBusy || publishing}
                    onClick={() => {
                      void saveDraft(false);
                    }}
                  >
                    {t("save")}
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    leadingIcon={<Send className="size-icon-md" aria-hidden="true" />}
                    loading={publishing}
                    disabled={actionBusy}
                    onClick={handlePublishClick}
                    data-testid="menu-publish-button"
                  >
                    {t("publish")}
                  </Button>
                </>
              ) : null}
              {canEdit && tree.status === "published" ? (
                <Button
                  variant="primary"
                  size="md"
                  leadingIcon={<FilePlus2 className="size-icon-md" aria-hidden="true" />}
                  loading={actionBusy}
                  onClick={() => {
                    void handleCreateDraft();
                  }}
                  data-testid="menu-create-draft"
                >
                  {t("newDraft")}
                </Button>
              ) : null}
            </div>
          </div>

          {tree.status === "published" && canEdit ? (
            <div className="flex items-start gap-2 rounded-lg border border-line bg-surface-sunken p-3 text-sm text-ink print:hidden">
              <Cloud
                className="mt-0.5 size-icon-md shrink-0 text-ink-2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <p>{t("publishedImmutable")}</p>
            </div>
          ) : null}

          {view === "allergens" ? (
            <AllergenMatrixView
              tree={tree}
              venueId={venueId}
              venueName={venueName}
              canEdit={canEdit}
              onToggle={toggleItemAllergen}
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)_400px]">
              <aside className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink">{t("categoriesTitle")}</h2>
                </div>
                {tree.categories.length === 0 ? (
                  <p className="text-xs text-ink-2">{t("categoryEmpty")}</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {tree.categories.map((category) => {
                      const isActive = activeCategory?.id === category.id;
                      const activeCount = category.items.filter((item) => !item.archived).length;
                      const categoryIssue = localIssues.find(
                        (issue) => issue.categoryId === category.id,
                      );
                      return (
                        <li key={category.id}>
                          <button
                            type="button"
                            data-testid={`menu-category-${category.id}`}
                            aria-current={isActive ? "true" : undefined}
                            onClick={() => {
                              const firstItem =
                                category.items.find((item) => !item.archived) ?? null;
                              setSelection(category.id, firstItem?.id ?? null);
                            }}
                            className={[
                              "vif-focus-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm",
                              isActive
                                ? "bg-accent-soft font-medium text-ink"
                                : "text-ink-2 hover:bg-surface-sunken hover:text-ink",
                            ].join(" ")}
                          >
                            <span className="min-w-0 truncate">{category.name || "—"}</span>
                            <span className="flex shrink-0 items-center gap-1">
                              {categoryIssue ? (
                                <TriangleAlert
                                  className="size-icon-sm text-red"
                                  aria-hidden="true"
                                />
                              ) : null}
                              <span className="vif-tabular text-xs text-ink-2">{activeCount}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {canEdit && tree.status === "draft" ? (
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    leadingIcon={<Plus className="size-icon-md" aria-hidden="true" />}
                    disabled={actionBusy}
                    onClick={openCreateCategory}
                    data-testid="menu-add-category"
                  >
                    {t("addCategory")}
                  </Button>
                ) : null}
              </aside>

              <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-ink">
                      {activeCategory ? activeCategory.name || "—" : t("itemsTitle")}
                    </h2>
                    {activeCategory ? (
                      <p className="vif-tabular text-xs text-ink-2">
                        {t("categoryItemCount", {
                          count: activeCategory.items.filter((item) => !item.archived).length,
                        })}
                      </p>
                    ) : null}
                  </div>
                  {activeCategory ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {canEdit && tree.status === "draft" ? (
                        <IconButton
                          icon={Pencil}
                          label={t("editCategory")}
                          variant="secondary"
                          disabled={actionBusy}
                          onClick={() => openEditCategory(activeCategory)}
                        />
                      ) : null}
                      {canEdit && tree.status === "draft" ? (
                        <Button
                          variant="secondary"
                          size="md"
                          leadingIcon={<Plus className="size-icon-md" aria-hidden="true" />}
                          disabled={actionBusy}
                          onClick={openNewItem}
                          data-testid="menu-add-item"
                        >
                          {t("addItem")}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {activeCategory ? (
                  (() => {
                    const activeItems = activeCategory.items.filter((item) => !item.archived);
                    const archivedItems = activeCategory.items.filter((item) => item.archived);
                    return (
                      <>
                        {activeItems.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-ink-2">
                            {t("itemsEmpty")}
                          </p>
                        ) : (
                          <ul className="flex flex-col divide-y divide-line">
                            {activeItems.map((item) => {
                              const isSelected = selectedItemId === item.id;
                              const hasIssue = itemIssues(localIssues, item.id);
                              return (
                                <li key={item.id}>
                                  <button
                                    type="button"
                                    data-testid={`menu-item-row-${item.id}`}
                                    aria-current={isSelected ? "true" : undefined}
                                    onClick={() => setSelection(activeCategory.id, item.id)}
                                    className={[
                                      "vif-focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left",
                                      isSelected ? "bg-accent-soft" : "hover:bg-surface-sunken",
                                    ].join(" ")}
                                  >
                                    <span className="min-w-0">
                                      <span className="flex items-center gap-1.5">
                                        <span className="truncate text-sm font-medium text-ink">
                                          {item.nameFr || item.nameEn || "—"}
                                        </span>
                                        {hasIssue ? (
                                          <TriangleAlert
                                            className="size-icon-sm shrink-0 text-red"
                                            aria-hidden="true"
                                          />
                                        ) : null}
                                      </span>
                                      <span className="block truncate text-xs text-ink-2">
                                        {item.nameEn || "—"}
                                      </span>
                                      <span className="mt-1 flex flex-wrap gap-1">
                                        {!item.available ? (
                                          <Badge tone="amber" variant="tag">
                                            {t("itemUnavailable")}
                                          </Badge>
                                        ) : null}
                                        {item.allergens.length === 0 ? (
                                          <Badge tone="amber" variant="allergen">
                                            {t("matrixNoData")}
                                          </Badge>
                                        ) : null}
                                      </span>
                                    </span>
                                    <span className="vif-tabular shrink-0 text-sm font-medium text-ink">
                                      {formatMenuPrice(item.priceCents, locale)}
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {archivedItems.length > 0 ? (
                          <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
                            <h3 className="text-xs font-semibold text-ink-2">
                              {t("archivedItemsTitle")}
                            </h3>
                            <ul className="flex flex-col gap-1">
                              {archivedItems.map((item) => (
                                <li
                                  key={item.id}
                                  data-testid={`menu-archived-item-${item.id}`}
                                  className="flex items-center justify-between gap-2 rounded-md bg-surface-sunken px-2 py-1.5"
                                >
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm text-ink-2">
                                      {item.nameFr || item.nameEn || "—"}
                                    </span>
                                    <span className="block text-xs text-ink-2">
                                      {t("itemArchived")}
                                    </span>
                                  </span>
                                  {canEdit && tree.status === "draft" ? (
                                    <Button
                                      variant="secondary"
                                      size="md"
                                      leadingIcon={
                                        <RotateCcw className="size-icon-sm" aria-hidden="true" />
                                      }
                                      disabled={actionBusy}
                                      onClick={() => {
                                        void handleRestoreItem(item.id);
                                      }}
                                    >
                                      {t("restoreItem")}
                                    </Button>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </>
                    );
                  })()
                ) : (
                  <p className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-ink-2">
                    {t("categoryEmpty")}
                  </p>
                )}
              </section>

              <section className="rounded-xl border border-line bg-surface p-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
                {selectedItem && selectedItemCategory ? (
                  <MenuItemEditor
                    item={selectedItem}
                    categoryId={selectedItemCategory.id}
                    tree={tree}
                    readOnly={readOnly}
                    issues={activeIssues}
                    onUpdate={(patch) => updateItemLocal(selectedItem.id, patch)}
                    onMoveCategory={(targetCategoryId) =>
                      moveItemLocal(selectedItem.id, targetCategoryId)
                    }
                    onAddModifierGroup={() => openGroupDialog(selectedItem.id)}
                    onAddModifierOption={(groupId) => openOptionDialog(selectedItem.id, groupId)}
                    onRemoveModifierGroup={(groupId) =>
                      setRemoveGroupTarget({ itemId: selectedItem.id, groupId })
                    }
                    onRemoveModifierOption={(groupId, optionId) =>
                      setRemoveOptionTarget({ itemId: selectedItem.id, groupId, optionId })
                    }
                    onArchive={() =>
                      setArchiveTarget({
                        itemId: selectedItem.id,
                        name: selectedItem.nameFr || selectedItem.nameEn || "—",
                      })
                    }
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 p-6 text-center">
                    <UtensilsCrossed
                      className="size-icon-lg text-ink-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-ink">{t("editorEmptyTitle")}</p>
                    <p className="text-xs text-ink-2">{t("editorEmptyBody")}</p>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      ) : null}

      <Dialog
        open={newMenuOpen}
        onOpenChange={(open) => {
          if (!actionBusy) {
            setNewMenuOpen(open);
          }
        }}
        title={t("newMenuTitle")}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setNewMenuOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleCreateMenu();
              }}
            >
              {t("createMenu")}
            </Button>
          </div>
        }
      >
        <Input
          label={t("menuName")}
          value={newMenuName}
          error={newMenuError ?? undefined}
          disabled={actionBusy}
          onChange={(event) => setNewMenuName(event.target.value)}
        />
      </Dialog>

      <Dialog
        open={categoryDialog !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setCategoryDialog(null);
          }
        }}
        title={categoryDialog?.mode === "edit" ? t("editCategoryTitle") : t("newCategoryTitle")}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div>
              {categoryDialog?.mode === "edit" ? (
                <Button
                  variant="danger"
                  size="md"
                  disabled={actionBusy}
                  onClick={() => {
                    if (categoryDialog.mode === "edit") {
                      setDeleteCategoryTarget(categoryDialog.category);
                      setCategoryDialog(null);
                    }
                  }}
                >
                  {t("deleteCategory")}
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="md"
                disabled={actionBusy}
                onClick={() => setCategoryDialog(null)}
              >
                {t("cancel")}
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={actionBusy}
                onClick={() => {
                  void handleSaveCategory();
                }}
              >
                {categoryDialog?.mode === "edit" ? t("saveCategory") : t("createCategory")}
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            label={t("categoryNameFr")}
            value={categoryName}
            error={categoryNameError ?? undefined}
            disabled={actionBusy}
            onChange={(event) => {
              setCategoryName(event.target.value);
              if (categoryNameError) {
                setCategoryNameError(null);
              }
            }}
          />
          <Input
            label={t("categoryNameEn")}
            value={categoryNameEn}
            disabled={actionBusy}
            onChange={(event) => setCategoryNameEn(event.target.value)}
          />
          {categoryError ? (
            <p role="alert" className="text-xs text-red">
              {categoryError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={deleteCategoryTarget !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setDeleteCategoryTarget(null);
          }
        }}
        title={t("deleteCategoryConfirmTitle")}
        description={t("deleteCategoryConfirmBody")}
        destructive
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setDeleteCategoryTarget(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleDeleteCategory();
              }}
            >
              {t("deleteCategoryConfirm")}
            </Button>
          </div>
        }
      />

      <Dialog
        open={newItemOpen}
        onOpenChange={(open) => {
          if (!actionBusy) {
            setNewItemOpen(open);
          }
        }}
        title={t("newItemTitle")}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setNewItemOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleCreateItem();
              }}
              data-testid="new-item-submit"
            >
              {t("createItem")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            <span>{t("categoryLabel")}</span>
            <select
              className="vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink"
              value={newItemForm.categoryId}
              disabled={actionBusy}
              onChange={(event) =>
                setNewItemForm((prev) => ({ ...prev, categoryId: event.target.value }))
              }
            >
              {(tree?.categories ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <Input
            label={t("nameFr")}
            value={newItemForm.nameFr}
            disabled={actionBusy}
            onChange={(event) =>
              setNewItemForm((prev) => ({ ...prev, nameFr: event.target.value }))
            }
          />
          <Input
            label={t("nameEn")}
            value={newItemForm.nameEn}
            disabled={actionBusy}
            onChange={(event) =>
              setNewItemForm((prev) => ({ ...prev, nameEn: event.target.value }))
            }
          />
          <MoneyInput
            label={t("priceLabel")}
            valueCents={newItemForm.priceCents}
            disabled={actionBusy}
            onChange={(cents) => setNewItemForm((prev) => ({ ...prev, priceCents: cents ?? 0 }))}
          />
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            <span>{t("stationLabel")}</span>
            <select
              className="vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink"
              value={newItemForm.stationId}
              disabled={actionBusy}
              onChange={(event) =>
                setNewItemForm((prev) => ({ ...prev, stationId: event.target.value }))
              }
            >
              <option value="">{t("stationNone")}</option>
              {(tree?.stations ?? []).map((station) => (
                <option key={station.id} value={station.id}>
                  {station.name}
                </option>
              ))}
            </select>
          </label>
          {newItemError ? (
            <p role="alert" className="text-xs text-red">
              {newItemError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setArchiveTarget(null);
          }
        }}
        title={t("archiveConfirmTitle")}
        description={t("archiveConfirmBody")}
        destructive
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setArchiveTarget(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleArchiveItem();
              }}
              data-testid="archive-item-confirm"
            >
              {t("archiveConfirm")}
            </Button>
          </div>
        }
      />

      <Dialog
        open={groupDialogItemId !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setGroupDialogItemId(null);
          }
        }}
        title={t("newModifierGroupTitle")}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setGroupDialogItemId(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleCreateModifierGroup();
              }}
            >
              {t("createModifierGroup")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            label={t("modifierGroupNameFr")}
            value={groupForm.nameFr}
            disabled={actionBusy}
            onChange={(event) => setGroupForm((prev) => ({ ...prev, nameFr: event.target.value }))}
          />
          <Input
            label={t("modifierGroupNameEn")}
            value={groupForm.nameEn}
            disabled={actionBusy}
            onChange={(event) => setGroupForm((prev) => ({ ...prev, nameEn: event.target.value }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t("modifierMin")}
              type="number"
              min={0}
              value={groupForm.min}
              disabled={actionBusy}
              onChange={(event) => setGroupForm((prev) => ({ ...prev, min: event.target.value }))}
            />
            <Input
              label={t("modifierMax")}
              type="number"
              min={0}
              placeholder={t("modifierMaxPlaceholder")}
              value={groupForm.max}
              disabled={actionBusy}
              onChange={(event) => setGroupForm((prev) => ({ ...prev, max: event.target.value }))}
            />
          </div>
          <Checkbox
            label={t("modifierRequired")}
            checked={groupForm.required}
            disabled={actionBusy}
            onCheckedChange={(checked) =>
              setGroupForm((prev) => ({ ...prev, required: checked === true }))
            }
          />
          {groupError ? (
            <p role="alert" className="text-xs text-red">
              {groupError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={optionDialog !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setOptionDialog(null);
          }
        }}
        title={t("newModifierOptionTitle")}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setOptionDialog(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleCreateModifierOption();
              }}
            >
              {t("createModifierOption")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            label={t("modifierOptionNameFr")}
            value={optionForm.nameFr}
            disabled={actionBusy}
            onChange={(event) => setOptionForm((prev) => ({ ...prev, nameFr: event.target.value }))}
          />
          <Input
            label={t("modifierOptionNameEn")}
            value={optionForm.nameEn}
            disabled={actionBusy}
            onChange={(event) => setOptionForm((prev) => ({ ...prev, nameEn: event.target.value }))}
          />
          <MoneyInput
            label={t("modifierPriceDelta")}
            valueCents={optionForm.priceDeltaCents}
            disabled={actionBusy}
            onChange={(cents) =>
              setOptionForm((prev) => ({ ...prev, priceDeltaCents: cents ?? 0 }))
            }
          />
          {optionError ? (
            <p role="alert" className="text-xs text-red">
              {optionError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={removeGroupTarget !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setRemoveGroupTarget(null);
          }
        }}
        title={t("removeGroupConfirmTitle")}
        description={t("removeGroupConfirmBody")}
        destructive
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setRemoveGroupTarget(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleRemoveModifierGroup();
              }}
            >
              {t("removeConfirm")}
            </Button>
          </div>
        }
      />

      <Dialog
        open={removeOptionTarget !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setRemoveOptionTarget(null);
          }
        }}
        title={t("removeOptionConfirmTitle")}
        description={t("removeOptionConfirmBody")}
        destructive
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={actionBusy}
              onClick={() => setRemoveOptionTarget(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={actionBusy}
              onClick={() => {
                void handleRemoveModifierOption();
              }}
            >
              {t("removeConfirm")}
            </Button>
          </div>
        }
      />

      <Dialog
        open={publishDialog === "blocked"}
        onOpenChange={(open) => {
          if (!open) {
            setPublishDialog("none");
            setServerIssues(null);
          }
        }}
        title={t("publishBlockedTitle")}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end">
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                setPublishDialog("none");
                setServerIssues(null);
              }}
            >
              {tCommon("close")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3" data-testid="publish-blocked-dialog">
          <p className="text-sm text-ink">{t("publishErrorsTitle")}</p>
          <ul className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
            {activeIssues.map((issue, index) => (
              <li
                key={`${issue.itemId ?? issue.categoryId ?? "menu"}-${issue.field}-${issue.code}`}
                className="flex flex-wrap items-center justify-between gap-2 p-2"
              >
                <span className="flex min-w-0 items-start gap-2 text-sm text-ink">
                  <TriangleAlert
                    className="mt-0.5 size-icon-sm shrink-0 text-red"
                    aria-hidden="true"
                  />
                  <span>
                    {t(validationMessageKey(issue.code))}
                    <span className="block text-xs text-ink-2">{issue.field}</span>
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => goToIssue(issue)}
                  data-testid={`publish-issue-link-${index}`}
                >
                  {t("goToField")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </Dialog>

      <Dialog
        open={publishDialog === "confirm"}
        onOpenChange={(open) => {
          if (!open && !publishing) {
            setPublishDialog("none");
          }
        }}
        title={t("publishConfirmTitle")}
        description={tree ? t("publishConfirmBody", { version: tree.version }) : undefined}
        closeLabel={tCommon("close")}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={publishing}
              onClick={() => setPublishDialog("none")}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={publishing}
              onClick={() => {
                void confirmPublish();
              }}
              data-testid="publish-confirm-button"
            >
              {t("publishConfirm")}
            </Button>
          </div>
        }
      >
        {tree ? (
          <div className="flex flex-col gap-3" data-testid="publish-confirm-dialog">
            <p className="vif-tabular text-sm font-medium text-ink">
              {t("publishSummary", {
                categories: tree.categories.length,
                items: tree.categories.reduce(
                  (sum, category) => sum + category.items.filter((item) => !item.archived).length,
                  0,
                ),
                food: tree.categories.reduce(
                  (sum, category) =>
                    sum +
                    category.items.filter(
                      (item) =>
                        !item.archived &&
                        (item.kind === "food" || item.taxClass === "prepared_food"),
                    ).length,
                  0,
                ),
              })}
            </p>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold text-ink-2">{t("publishPreviewTitle")}</p>
              <div className="max-h-64 overflow-y-auto rounded-md border border-line bg-surface-sunken p-3 text-sm">
                {tree.categories.map((category) => (
                  <div key={category.id} className="mb-2 last:mb-0">
                    <p className="font-medium text-ink">{category.name}</p>
                    <ul className="mt-1 flex flex-col gap-0.5 text-xs text-ink-2">
                      {category.items
                        .filter((item) => !item.archived)
                        .map((item) => (
                          <li key={item.id} className="flex justify-between gap-2">
                            <span className="truncate">{item.nameFr || item.nameEn || "—"}</span>
                            <span className="vif-tabular shrink-0">
                              {formatMenuPrice(item.priceCents, locale)}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function itemIssues(issues: ReadonlyArray<MenuValidationIssue>, itemId: string): boolean {
  return issues.some((issue) => issue.itemId === itemId);
}
