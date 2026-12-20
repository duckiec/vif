"use client";

import { Button, Dialog, Input } from "@vif/ui";
import { CircleAlert, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { nextFloorName } from "@/features/floor-plan/model";
import type { FloorLayout } from "@/features/floor-plan/types";

export interface NewFloorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  venueId: string;
  existingNames: ReadonlyArray<string>;
  onCreated: (layout: FloorLayout) => void;
}

export function NewFloorDialog({
  open,
  onOpenChange,
  venueId,
  existingNames,
  onCreated,
}: NewFloorDialogProps) {
  const t = useTranslations("floor");
  const [name, setName] = useState("");
  const [width, setWidth] = useState("1200");
  const [height, setHeight] = useState("800");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!open) {
      return;
    }
    setName(nextFloorName(existingNames, t("newFloor")));
    setWidth("1200");
    setHeight("800");
    setError(undefined);
    setPending(false);
  }, [existingNames, open, t]);

  async function createFloor(): Promise<void> {
    if (pending) {
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("newFloorNameRequired"));
      return;
    }
    const parsedWidth = Number(width);
    const parsedHeight = Number(height);
    if (
      !Number.isInteger(parsedWidth) ||
      !Number.isInteger(parsedHeight) ||
      parsedWidth < 200 ||
      parsedWidth > 5000 ||
      parsedHeight < 200 ||
      parsedHeight > 5000
    ) {
      setError(t("newFloorDimensionsInvalid"));
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/venues/${encodeURIComponent(venueId)}/floors`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: trimmed, width: parsedWidth, height: parsedHeight }),
      });
      const data = (await response.json().catch(() => null)) as FloorLayout | null;
      if (!response.ok || !data || typeof data.id !== "string") {
        setError(t("newFloorError"));
        return;
      }
      onCreated(data);
      onOpenChange(false);
    } catch {
      setError(t("newFloorError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("newFloorTitle")}
      description={t("newFloorBody")}
      size="sm"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="md" onClick={() => onOpenChange(false)}>
            {t("newFloorCancel")}
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={pending}
            leadingIcon={<Plus className="size-icon-md" strokeWidth={1.75} />}
            onClick={() => void createFloor()}
          >
            {pending ? t("newFloorCreating") : t("newFloorCreate")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label={t("newFloorNameLabel")}
          placeholder={t("newFloorNamePlaceholder")}
          inputSize="lg"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t("newFloorWidthLabel")}
            type="number"
            inputSize="lg"
            value={width}
            onChange={(event) => setWidth(event.target.value)}
          />
          <Input
            label={t("newFloorHeightLabel")}
            type="number"
            inputSize="lg"
            value={height}
            onChange={(event) => setHeight(event.target.value)}
          />
        </div>
        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red bg-red-soft px-3 py-2.5 text-sm font-medium text-red"
          >
            <CircleAlert
              className="mt-0.5 size-icon-sm shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
