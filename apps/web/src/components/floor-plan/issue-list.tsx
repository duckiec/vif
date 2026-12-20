"use client";

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FloorValidationIssue } from "@/features/floor-plan/types";

export function FloorIssueList({
  issues,
  extraMessages = [],
}: {
  issues: ReadonlyArray<FloorValidationIssue>;
  extraMessages?: ReadonlyArray<string>;
}) {
  const t = useTranslations("floor");

  function issueText(issue: FloorValidationIssue): string {
    switch (issue.code) {
      case "overlapping_tables":
        return t("errorOverlap", {
          first: issue.params.first ?? "",
          second: issue.params.second ?? "",
        });
      case "duplicate_label":
        return t("errorDuplicateLabel", { label: issue.params.label ?? "" });
      case "zero_seats":
        return t("errorZeroSeats", { label: issue.params.label ?? "" });
      case "outside_floor_bounds":
        return t("errorOutsideBounds", { label: issue.params.label ?? "" });
      case "non_adjacent_join":
        return t("errorNonAdjacentJoin", {
          first: issue.params.first ?? "",
          second: issue.params.second ?? "",
        });
      case "invalid_join":
        return t("errorInvalidJoin");
      case "duplicate_join":
        return t("errorDuplicateJoin");
      case "duplicate_section_code":
        return t("errorDuplicateSection", { code: issue.params.code ?? "" });
      case "section_required":
        return t("errorSectionRequired");
      case "section_not_found":
        return t("errorUnknownSection");
      default:
        return t("errorGeneric");
    }
  }

  const messages = [...issues.map(issueText), ...extraMessages];
  if (messages.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {messages.map((message) => (
        <li key={message} className="flex items-start gap-2 text-sm font-medium text-red">
          <CircleAlert
            className="mt-0.5 size-icon-sm shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{message}</span>
        </li>
      ))}
    </ul>
  );
}
