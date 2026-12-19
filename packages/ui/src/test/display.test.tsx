// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarDays, LayoutGrid, List } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { Avatar } from "../components/avatar.js";
import { Badge } from "../components/badge.js";
import { Card } from "../components/card.js";
import { EmptyState } from "../components/empty-state.js";
import { Progress } from "../components/progress.js";
import { SegmentedControl } from "../components/segmented-control.js";
import { Skeleton } from "../components/skeleton.js";
import { Stat } from "../components/stat.js";
import { StatusDot } from "../components/status-dot.js";
import { Tabs } from "../components/tabs.js";

describe("display primitives", () => {
  it("renders Badge status, allergen, tag, and count variants", () => {
    render(
      <div>
        <Badge tone="moss">Installée</Badge>
        <Badge variant="allergen">Crustacés</Badge>
        <Badge variant="tag">VIP</Badge>
        <Badge variant="count">8</Badge>
        <Badge tone="amber" variant="status" size="md">
          En attente
        </Badge>
      </div>,
    );
    expect(screen.getByText("Installée").parentElement).toHaveClass("bg-moss-soft", "text-moss");
    expect(screen.getByText("Crustacés").parentElement).toHaveClass("bg-amber-soft", "text-amber");
    expect(screen.getByText("VIP").parentElement).toHaveClass("bg-surface-sunken");
    expect(screen.getByText("8")).toHaveClass("vif-tabular");
    expect(screen.getByText("En attente").parentElement).toHaveClass("h-7");
  });

  it("keeps StatusDot label in the accessibility tree when hidden and pulses as status", () => {
    const { rerender } = render(<StatusDot label="Synchronisé" tone="moss" />);
    expect(screen.getByText("Synchronisé")).toHaveClass("text-moss");
    rerender(<StatusDot label="Synchronisation" tone="amber" pulse showLabel={false} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("Synchronisation")).toHaveClass("sr-only");
  });

  it("makes Card interactive by pointer, Enter, and Space", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(
      <Card title="Service du soir" onClick={onClick}>
        <p>184 couverts</p>
      </Card>,
    );
    const card = screen.getByRole("button", { name: /Service du soir/ });
    await user.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
    card.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(2);
    card.focus();
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(3);

    rerender(
      <Card title="Carte statique">
        <p>Contenu</p>
      </Card>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders Stat delta, comparison, sparkline label, and drill-down", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Stat
        label="Annulations"
        value="6"
        delta={-3}
        comparison="vs mardi dernier"
        sparkline={[11, 9, 8, 7, 6]}
        sparklineLabel="Annulations en baisse"
        onClick={onClick}
      />,
    );
    expect(screen.getByText("Annulations")).toBeInTheDocument();
    expect(screen.getByText("6")).toHaveClass("vif-tabular");
    expect(screen.getByText("−3 %")).toHaveClass("text-red");
    expect(screen.getByText("vs mardi dernier")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Annulations en baisse" })).toBeInTheDocument();
    await user.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("derives Avatar initials and exposes the full name", () => {
    const { rerender } = render(<Avatar name="Camille Tremblay" size="lg" />);
    const avatar = screen.getByRole("img", { name: "Camille Tremblay" });
    expect(avatar).toHaveTextContent("CT");
    expect(avatar).toHaveClass("size-10");
    rerender(<Avatar name="Comptoir" initials="CP" roleRing="accent" />);
    expect(screen.getByRole("img", { name: "Comptoir" })).toHaveTextContent("CP");
    expect(screen.getByRole("img", { name: "Comptoir" })).toHaveClass("ring-accent");
  });

  it("exposes determinate and indeterminate Progress semantics", () => {
    const { rerender } = render(
      <Progress label="Tables installées" value={18} max={32} showValue />,
    );
    const progress = screen.getByRole("progressbar");
    expect(progress).toHaveAttribute("aria-valuenow", "18");
    expect(progress).toHaveAttribute("aria-valuemax", "32");
    expect(progress).toHaveAttribute("aria-valuetext", "56 pour cent");
    expect(screen.getByText("56 %")).toHaveClass("vif-tabular");

    rerender(<Progress label="Synchronisation" indeterminate />);
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "En cours");
  });

  it("hides Skeleton from assistive technology and supports multiple lines", () => {
    const { container } = render(<Skeleton variant="text" lines={3} width="80%" />);
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
    expect(container.querySelectorAll(".vif-skeleton")).toHaveLength(3);
  });

  it("renders an EmptyState with one primary and one secondary action", () => {
    render(
      <EmptyState
        icon={<CalendarDays strokeWidth={1.5} />}
        title="Aucune réservation"
        description="Les nouvelles réservations apparaîtront ici."
        primaryAction={<button type="button">Ajouter</button>}
        secondaryAction={<button type="button">Importer</button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Aucune réservation" })).toBeInTheDocument();
    expect(screen.getByText("Les nouvelles réservations apparaîtront ici.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajouter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importer" })).toBeInTheDocument();
  });
});

describe("navigation primitives", () => {
  it("moves Tabs with arrows and swaps panel content", async () => {
    const user = userEvent.setup();
    render(
      <Tabs
        label="Sections"
        defaultValue="reservations"
        items={[
          {
            value: "reservations",
            label: "Réservations",
            count: 24,
            content: <p>Panneau réservations</p>,
          },
          {
            value: "attente",
            label: "File d'attente",
            count: 3,
            content: <p>Panneau attente</p>,
          },
        ]}
      />,
    );
    const reservations = screen.getByRole("tab", { name: /Réservations/ });
    expect(reservations).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Panneau réservations")).toBeVisible();

    reservations.focus();
    fireEvent.keyDown(reservations, { key: "ArrowRight" });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /File d'attente/ })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
    expect(screen.getByText("Panneau attente")).toBeVisible();

    await user.click(screen.getByRole("tab", { name: /Réservations/ }));
    expect(screen.getByText("Panneau réservations")).toBeVisible();
    expect(screen.queryByText("Panneau attente")).not.toBeInTheDocument();
  });

  it("selects SegmentedControl options by pointer and arrow keys", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        label="Affichage"
        defaultValue="plan"
        onValueChange={onValueChange}
        options={[
          { value: "plan", label: "Plan", icon: <LayoutGrid className="size-icon-md" /> },
          { value: "liste", label: "Liste", icon: <List className="size-icon-md" /> },
        ]}
      />,
    );
    const plan = screen.getByRole("radio", { name: "Plan" });
    expect(plan).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "Liste" }));
    expect(onValueChange).toHaveBeenCalledWith("liste");
    expect(screen.getByRole("radio", { name: "Liste" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "Plan" }));
    expect(plan).toHaveAttribute("aria-checked", "true");
    plan.focus();
    fireEvent.keyDown(plan, { key: "ArrowRight" });
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Liste" })).toHaveAttribute("aria-checked", "true"),
    );
  });
});
