"use client";

import { Badge, Button, Checkbox, IconButton, Input, Textarea } from "@vif/ui";
import { Archive, Plus, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { useGuestLabels } from "@/components/guests/guest-card";
import {
  formatMenuPrice,
  MENU_CHANNELS,
  MENU_DAYPARTS,
  MENU_DIETARY_TAGS,
  MENU_TAX_CLASSES,
  PRIORITY_ALLERGENS,
  validationMessageKey,
} from "@/features/menu/model";
import type {
  MenuImage,
  MenuItem,
  MenuModifierGroup,
  MenuModifierOption,
  MenuTree,
  MenuValidationIssue,
} from "@/features/menu/types";
import { MoneyInput } from "./money-input";

export interface MenuItemEditorProps {
  item: MenuItem;
  categoryId: string;
  tree: MenuTree;
  readOnly: boolean;
  issues: ReadonlyArray<MenuValidationIssue>;
  onUpdate: (patch: Partial<MenuItem>) => void;
  onMoveCategory: (categoryId: string) => void;
  onAddModifierGroup: () => void;
  onAddModifierOption: (groupId: string) => void;
  onRemoveModifierGroup: (groupId: string) => void;
  onRemoveModifierOption: (groupId: string, optionId: string) => void;
  onArchive: () => void;
}

const selectClassName =
  "vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink disabled:opacity-40";

function toggleToken(list: ReadonlyArray<string>, token: string): string[] {
  const exists = list.some((entry) => entry.toLowerCase() === token.toLowerCase());
  return exists
    ? list.filter((entry) => entry.toLowerCase() !== token.toLowerCase())
    : [...list, token];
}

export function MenuItemEditor({
  item,
  categoryId,
  tree,
  readOnly,
  issues,
  onUpdate,
  onMoveCategory,
  onAddModifierGroup,
  onAddModifierOption,
  onRemoveModifierGroup,
  onRemoveModifierOption,
  onArchive,
}: MenuItemEditorProps) {
  const t = useTranslations("menu");
  const locale = useLocale();
  const { allergenLabel } = useGuestLabels();
  const baseId = useId();
  const [customAllergen, setCustomAllergen] = useState("");

  const itemIssues = issues.filter((issue) => issue.itemId === item.id);
  function issueText(field: string): string | undefined {
    const prefix = `items[${item.id}].${field}`;
    const issue = itemIssues.find((entry) => entry.field === prefix);
    return issue ? t(validationMessageKey(issue.code)) : undefined;
  }

  function updateGroup(groupId: string, patch: Partial<MenuModifierGroup>): void {
    onUpdate({
      modifierGroups: item.modifierGroups.map((group) =>
        group.id === groupId ? { ...group, ...patch } : group,
      ),
    });
  }

  function updateOption(
    groupId: string,
    optionId: string,
    patch: Partial<MenuModifierOption>,
  ): void {
    onUpdate({
      modifierGroups: item.modifierGroups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: group.options.map((option) =>
                option.id === optionId ? { ...option, ...patch } : option,
              ),
            }
          : group,
      ),
    });
  }

  const image: MenuImage = item.image ?? { url: "", altFr: "", altEn: "" };
  const imageUrlError = issueText("image.url");
  const imageMetaError = issueText("image.bytes") ?? issueText("image");
  const customAllergens = item.allergens.filter((entry) => {
    const lower = entry.toLowerCase();
    return lower !== "varies" && !(PRIORITY_ALLERGENS as ReadonlyArray<string>).includes(lower);
  });

  function updateImage(patch: Partial<MenuImage>): void {
    const next: MenuImage = { ...image, ...patch };
    if (
      !next.url.trim() &&
      !(next.altFr ?? "").trim() &&
      !(next.altEn ?? "").trim() &&
      next.bytes === undefined
    ) {
      onUpdate({ image: null });
      return;
    }
    onUpdate({ image: next });
  }

  function addCustomAllergen(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const token = customAllergen.trim();
    if (!token) {
      return;
    }
    onUpdate({ allergens: toggleToken(item.allergens, token) });
    setCustomAllergen("");
  }

  function setChannelPrice(channel: string, cents: number | null): void {
    const next = { ...item.channelPrices };
    if (cents === null) {
      delete next[channel];
    } else {
      next[channel] = cents;
    }
    onUpdate({ channelPrices: next });
  }

  const marginCents = item.priceCents - item.costCents;
  const foodCostBps =
    item.priceCents > 0 ? Math.round((item.costCents / item.priceCents) * 10_000) : 0;

  const taxOptions = [
    { value: "", label: t("taxClassPlaceholder") },
    ...MENU_TAX_CLASSES.map((entry) => ({ value: entry.value, label: t(entry.key) })),
  ];
  const taxValue = MENU_TAX_CLASSES.some((entry) => entry.value === item.taxClass)
    ? item.taxClass
    : "";

  return (
    <div data-testid="menu-item-editor" className="flex flex-col gap-4">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-ink">{t("identityTitle")}</h2>
        <div data-field="nameFr">
          <Input
            id={`${baseId}-name-fr`}
            label={t("nameFr")}
            value={item.nameFr}
            error={issueText("nameFr")}
            disabled={readOnly}
            onChange={(event) => onUpdate({ nameFr: event.target.value })}
          />
        </div>
        <div data-field="nameEn">
          <Input
            id={`${baseId}-name-en`}
            label={t("nameEn")}
            value={item.nameEn}
            error={issueText("nameEn")}
            disabled={readOnly}
            onChange={(event) => onUpdate({ nameEn: event.target.value })}
          />
        </div>
        <div data-field="descriptionFr">
          <Textarea
            id={`${baseId}-desc-fr`}
            label={t("descriptionFr")}
            value={item.descriptionFr}
            disabled={readOnly}
            rows={2}
            onChange={(event) => onUpdate({ descriptionFr: event.target.value })}
          />
        </div>
        <div data-field="descriptionEn">
          <Textarea
            id={`${baseId}-desc-en`}
            label={t("descriptionEn")}
            value={item.descriptionEn}
            disabled={readOnly}
            rows={2}
            onChange={(event) => onUpdate({ descriptionEn: event.target.value })}
          />
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("pricingTitle")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput
            id={`${baseId}-price`}
            field="priceCents"
            label={t("priceLabel")}
            valueCents={item.priceCents}
            error={issueText("priceCents")}
            disabled={readOnly}
            onChange={(cents) => onUpdate({ priceCents: cents ?? 0 })}
          />
          <MoneyInput
            id={`${baseId}-cost`}
            field="costCents"
            label={t("costLabel")}
            valueCents={item.costCents}
            error={issueText("costCents")}
            disabled={readOnly}
            onChange={(cents) => onUpdate({ costCents: cents ?? 0 })}
          />
        </div>
        <dl className="grid grid-cols-2 gap-2 rounded-md bg-surface-sunken p-3 text-sm">
          <div>
            <dt className="text-xs text-ink-2">{t("marginLabel")}</dt>
            <dd className="vif-tabular font-medium text-ink">
              {formatMenuPrice(marginCents, locale)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">{t("foodCostLabel")}</dt>
            <dd className="vif-tabular font-medium text-ink">{(foodCostBps / 100).toFixed(1)} %</dd>
          </div>
        </dl>
        <label
          className="flex flex-col gap-1.5 text-sm font-medium text-ink"
          htmlFor={`${baseId}-tax`}
        >
          <span>{t("taxClassLabel")}</span>
          <select
            id={`${baseId}-tax`}
            data-field="taxClass"
            className={selectClassName}
            value={taxValue}
            disabled={readOnly}
            aria-invalid={Boolean(issueText("taxClass"))}
            onChange={(event) => onUpdate({ taxClass: event.target.value })}
          >
            {taxOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {issueText("taxClass") ? (
            <span role="alert" className="text-xs font-normal text-red">
              {issueText("taxClass")}
            </span>
          ) : null}
        </label>
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("categoryLabel")}</h2>
        <label
          className="flex flex-col gap-1.5 text-sm font-medium text-ink"
          htmlFor={`${baseId}-category`}
        >
          <span className="sr-only">{t("categoryLabel")}</span>
          <select
            id={`${baseId}-category`}
            className={selectClassName}
            value={categoryId}
            disabled={readOnly}
            aria-label={t("categoryLabel")}
            onChange={(event) => onMoveCategory(event.target.value)}
          >
            {tree.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label
          className="flex flex-col gap-1.5 text-sm font-medium text-ink"
          htmlFor={`${baseId}-station`}
        >
          <span>{t("stationLabel")}</span>
          <select
            id={`${baseId}-station`}
            data-field="stationId"
            className={selectClassName}
            value={item.stationId ?? ""}
            disabled={readOnly}
            aria-invalid={Boolean(issueText("stationId"))}
            onChange={(event) =>
              onUpdate({ stationId: event.target.value ? event.target.value : null })
            }
          >
            <option value="">{t("stationNone")}</option>
            {tree.stations.map((station) => (
              <option key={station.id} value={station.id}>
                {station.name}
              </option>
            ))}
          </select>
          {issueText("stationId") ? (
            <span role="alert" className="text-xs font-normal text-red">
              {issueText("stationId")}
            </span>
          ) : null}
        </label>
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("allergensTitle")}</h2>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
          {PRIORITY_ALLERGENS.map((allergen) => (
            <Checkbox
              key={allergen}
              label={allergenLabel(allergen)}
              checked={item.allergens.some(
                (entry) => entry.toLowerCase() === allergen.toLowerCase(),
              )}
              disabled={readOnly}
              onCheckedChange={() => onUpdate({ allergens: toggleToken(item.allergens, allergen) })}
            />
          ))}
          <Checkbox
            label={t("allergenVaries")}
            checked={item.allergens.some((entry) => entry.toLowerCase() === "varies")}
            disabled={readOnly}
            onCheckedChange={() => onUpdate({ allergens: toggleToken(item.allergens, "varies") })}
          />
        </div>
        {customAllergens.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {customAllergens.map((allergen) => (
              <li
                key={allergen}
                className="inline-flex items-center gap-1 rounded-xs bg-surface-sunken py-0.5 pr-0.5 pl-2 text-xs text-ink"
              >
                <span>{allergen}</span>
                <IconButton
                  icon={X}
                  label={t("removeAllergen")}
                  variant="ghost"
                  size="md"
                  disabled={readOnly}
                  tooltip={false}
                  onClick={() => onUpdate({ allergens: toggleToken(item.allergens, allergen) })}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <form className="flex items-end gap-2" onSubmit={addCustomAllergen}>
          <div className="min-w-0 flex-1">
            <Input
              id={`${baseId}-custom-allergen`}
              label={t("customAllergenLabel")}
              value={customAllergen}
              disabled={readOnly}
              onChange={(event) => setCustomAllergen(event.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" size="md" disabled={readOnly}>
            {t("addCustomAllergen")}
          </Button>
        </form>
        {item.allergens.length === 0 ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber">
            <span aria-hidden="true">!</span>
            <span>{t("matrixNoData")}</span>
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("dietaryTitle")}</h2>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
          {MENU_DIETARY_TAGS.map((tag) => (
            <Checkbox
              key={tag.value}
              label={t(tag.key)}
              checked={item.dietary.includes(tag.value)}
              disabled={readOnly}
              onCheckedChange={() => onUpdate({ dietary: toggleToken(item.dietary, tag.value) })}
            />
          ))}
        </div>
      </section>

      <section data-field="modifiers" className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("modifiersTitle")}</h2>
        {item.modifierGroups.length === 0 ? (
          <p className="text-xs text-ink-2">{t("categoryEmpty")}</p>
        ) : null}
        {item.modifierGroups.map((group) => {
          const groupPrefix = `modifierGroups[${group.id}]`;
          const optionsError = issueText(`${groupPrefix}.options`);
          return (
            <div
              key={group.id}
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface-sunken p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge tone="accent" variant="tag">
                  {group.required ? t("modifierRequired") : t("modifierOptionsTitle")}
                </Badge>
                <IconButton
                  icon={Trash2}
                  label={t("removeModifierGroup")}
                  variant="ghost"
                  disabled={readOnly}
                  onClick={() => onRemoveModifierGroup(group.id)}
                />
              </div>
              <Input
                label={t("modifierGroupNameFr")}
                value={group.nameFr}
                disabled={readOnly}
                error={issueText(`${groupPrefix}.nameFr`)}
                onChange={(event) => updateGroup(group.id, { nameFr: event.target.value })}
              />
              <Input
                label={t("modifierGroupNameEn")}
                value={group.nameEn}
                disabled={readOnly}
                error={issueText(`${groupPrefix}.nameEn`)}
                onChange={(event) => updateGroup(group.id, { nameEn: event.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  label={t("modifierMin")}
                  type="number"
                  min={0}
                  value={String(group.min)}
                  disabled={readOnly}
                  error={issueText(`${groupPrefix}.min`)}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    updateGroup(group.id, { min: Number.isNaN(parsed) ? 0 : parsed });
                  }}
                />
                <Input
                  label={t("modifierMax")}
                  type="number"
                  min={0}
                  placeholder={t("modifierMaxPlaceholder")}
                  value={group.max === null ? "" : String(group.max)}
                  disabled={readOnly}
                  error={issueText(`${groupPrefix}.max`)}
                  onChange={(event) => {
                    const trimmed = event.target.value.trim();
                    if (trimmed === "") {
                      updateGroup(group.id, { max: null });
                      return;
                    }
                    const parsed = Number.parseInt(trimmed, 10);
                    updateGroup(group.id, { max: Number.isNaN(parsed) ? 0 : parsed });
                  }}
                />
              </div>
              <Checkbox
                label={t("modifierRequired")}
                checked={group.required}
                disabled={readOnly}
                onCheckedChange={(checked) => updateGroup(group.id, { required: checked === true })}
              />
              {optionsError ? (
                <p role="alert" className="text-xs text-red">
                  {optionsError}
                </p>
              ) : null}
              <div className="flex flex-col gap-2 border-t border-line pt-2">
                <p className="text-xs font-medium text-ink-2">{t("modifierOptionsTitle")}</p>
                {group.options.map((option) => {
                  const optionPrefix = `${groupPrefix}.options[${option.id}]`;
                  return (
                    <div
                      key={option.id}
                      className="flex flex-col gap-2 rounded-md border border-line bg-surface p-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <Input
                            label={t("modifierOptionNameFr")}
                            value={option.nameFr}
                            disabled={readOnly}
                            error={issueText(`${optionPrefix}.nameFr`)}
                            onChange={(event) =>
                              updateOption(group.id, option.id, { nameFr: event.target.value })
                            }
                          />
                        </div>
                        <IconButton
                          icon={Trash2}
                          label={t("removeModifierOption")}
                          variant="ghost"
                          disabled={readOnly}
                          onClick={() => onRemoveModifierOption(group.id, option.id)}
                        />
                      </div>
                      <Input
                        label={t("modifierOptionNameEn")}
                        value={option.nameEn}
                        disabled={readOnly}
                        error={issueText(`${optionPrefix}.nameEn`)}
                        onChange={(event) =>
                          updateOption(group.id, option.id, { nameEn: event.target.value })
                        }
                      />
                      <MoneyInput
                        label={t("modifierPriceDelta")}
                        valueCents={option.priceDeltaCents}
                        disabled={readOnly}
                        error={issueText(`${optionPrefix}.priceDeltaCents`)}
                        onChange={(cents) =>
                          updateOption(group.id, option.id, { priceDeltaCents: cents ?? 0 })
                        }
                      />
                    </div>
                  );
                })}
                <Button
                  variant="secondary"
                  size="md"
                  leadingIcon={<Plus className="size-icon-md" aria-hidden="true" />}
                  disabled={readOnly}
                  onClick={() => onAddModifierOption(group.id)}
                >
                  {t("addModifierOption")}
                </Button>
              </div>
            </div>
          );
        })}
        <Button
          variant="secondary"
          size="md"
          leadingIcon={<Plus className="size-icon-md" aria-hidden="true" />}
          disabled={readOnly}
          onClick={onAddModifierGroup}
        >
          {t("addModifierGroup")}
        </Button>
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("availabilityTitle")}</h2>
        <Checkbox
          label={t("availableLabel")}
          checked={item.available}
          disabled={readOnly}
          onCheckedChange={(checked) => onUpdate({ available: checked === true })}
        />
        <div>
          <p className="mb-1 text-xs font-medium text-ink-2">{t("daypartsLabel")}</p>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            {MENU_DAYPARTS.map((daypart) => (
              <Checkbox
                key={daypart.value}
                label={t(daypart.key)}
                checked={item.dayparts.includes(daypart.value)}
                disabled={readOnly}
                onCheckedChange={() =>
                  onUpdate({ dayparts: toggleToken(item.dayparts, daypart.value) })
                }
              />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-ink-2">{t("channelsLabel")}</p>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            {MENU_CHANNELS.map((channel) => (
              <Checkbox
                key={channel.value}
                label={t(channel.key)}
                checked={item.channels.includes(channel.value)}
                disabled={readOnly}
                onCheckedChange={() =>
                  onUpdate({ channels: toggleToken(item.channels, channel.value) })
                }
              />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-ink-2">{t("channelPricesLabel")}</p>
          <div className="grid grid-cols-2 gap-2">
            {MENU_CHANNELS.map((channel) => (
              <MoneyInput
                key={channel.value}
                label={t(
                  `channelPrice${channel.value === "dine_in" ? "DineIn" : channel.value === "qr" ? "Qr" : channel.value === "takeout" ? "Takeout" : "Delivery"}`,
                )}
                valueCents={item.channelPrices[channel.value]}
                allowEmpty
                disabled={readOnly}
                onChange={(cents) => setChannelPrice(channel.value, cents)}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold text-ink">{t("imageTitle")}</h2>
        <div data-field="image">
          <Input
            id={`${baseId}-image-url`}
            label={t("imageUrl")}
            value={image.url}
            hint={t("imageHint")}
            error={imageUrlError}
            disabled={readOnly}
            onChange={(event) => updateImage({ url: event.target.value })}
          />
        </div>
        <Input
          label={t("imageAltFr")}
          value={image.altFr ?? ""}
          disabled={readOnly}
          onChange={(event) => updateImage({ altFr: event.target.value })}
        />
        <Input
          label={t("imageAltEn")}
          value={image.altEn ?? ""}
          disabled={readOnly}
          onChange={(event) => updateImage({ altEn: event.target.value })}
        />
        {imageMetaError ? (
          <p role="alert" className="text-xs text-red">
            {imageMetaError}
          </p>
        ) : null}
        {image.url.trim() ? (
          // biome-ignore lint/performance/noImgElement: menu images are arbitrary venue URLs.
          <img
            src={image.url.trim()}
            alt={image.altFr?.trim() || item.nameFr.trim() || t("imagePreview")}
            className="aspect-[4/3] w-full rounded-md border border-line bg-surface-sunken object-cover"
          />
        ) : null}
      </section>

      {!readOnly ? (
        <section className="border-t border-line pt-4">
          <Button
            variant="danger"
            size="md"
            leadingIcon={<Archive className="size-icon-md" aria-hidden="true" />}
            onClick={onArchive}
          >
            {t("archiveItem")}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
