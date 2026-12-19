// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../components/button.js";
import { CommandPalette } from "../components/command-palette.js";
import { DataTable } from "../components/data-table.js";
import { Dialog } from "../components/dialog.js";
import { Drawer } from "../components/drawer.js";
import { Popover } from "../components/popover.js";
import { Sheet } from "../components/sheet.js";
import { ToastProvider, useToast } from "../components/toast.js";
import { Tooltip } from "../components/tooltip.js";

describe("modal surfaces", () => {
  it("opens a Dialog from its trigger, traps Escape, and returns focus", async () => {
    const user = userEvent.setup();
    render(
      <Dialog
        trigger={<Button>Fermer le service</Button>}
        title="Fermer le service"
        description="Les commandes en cours resteront visibles."
        footer={
          <>
            <Button variant="ghost">Annuler</Button>
            <Button variant="danger">Fermer le service</Button>
          </>
        }
      >
        <p>Cette action termine le service du soir.</p>
      </Dialog>,
    );
    const trigger = screen.getByRole("button", { name: "Fermer le service" });
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Cette action termine le service du soir.");
    expect(screen.getByRole("heading", { name: "Fermer le service" })).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button")).toHaveLength(3);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("marks destructive Dialogs and closes from the close button", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog
        defaultOpen
        onOpenChange={onOpenChange}
        destructive
        title="Supprimer la réservation"
        description="Le créneau sera libéré immédiatement."
        closeLabel="Fermer la fenêtre"
      >
        <p>Cette action est définitive.</p>
      </Dialog>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("data-destructive", "true");
    await user.click(screen.getByRole("button", { name: "Fermer la fenêtre" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("renders a side Sheet and a side Drawer with labelled close controls", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Sheet
        defaultOpen
        side="right"
        title="Détail de la table 12"
        description="Service du soir"
        closeLabel="Fermer le panneau"
        footer={<Button>Installer</Button>}
      >
        <p>4 couverts · Camille Tremblay</p>
      </Sheet>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("data-side", "right");
    expect(screen.getByText("4 couverts · Camille Tremblay")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fermer le panneau" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    rerender(
      <Drawer
        defaultOpen
        side="left"
        title="Navigation"
        description="Sections du service"
        closeLabel="Fermer la navigation"
      >
        <nav aria-label="Sections">
          <a href="/salle">Salle</a>
        </nav>
      </Drawer>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("data-side", "left");
    await user.click(screen.getByRole("button", { name: "Fermer la navigation" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("floating surfaces", () => {
  it("opens and dismisses a Popover with Escape", async () => {
    const user = userEvent.setup();
    render(
      <Popover
        trigger={<Button variant="secondary">Filtres</Button>}
        title="Filtres de service"
        description="Affiner la vue de la salle."
      >
        <p>Seulement les tables en attente</p>
      </Popover>,
    );
    expect(screen.queryByText("Seulement les tables en attente")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filtres" }));
    expect(await screen.findByText("Seulement les tables en attente")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Filtres de service" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByText("Seulement les tables en attente")).not.toBeInTheDocument(),
    );
  });

  it("shows Tooltip content when controlled open", async () => {
    render(
      <Tooltip open content="Ajouter une table">
        <button type="button">Ajouter</button>
      </Tooltip>,
    );
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Ajouter une table");
  });
});

function ToastHarness() {
  const { toast } = useToast();
  return (
    <Button
      onClick={() =>
        toast({
          title: "Table 12 installée",
          description: "Le service peut commencer.",
          tone: "success",
          duration: 60000,
        })
      }
    >
      Notifier
    </Button>
  );
}

describe("toast host", () => {
  it("announces a success toast and dismisses it from the close control", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Notifier" }));
    expect(await screen.findByText("Table 12 installée")).toBeInTheDocument();
    expect(screen.getByText("Le service peut commencer.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fermer la notification" }));
    await waitFor(() => expect(screen.queryByText("Table 12 installée")).not.toBeInTheDocument());
  });
});

describe("command palette", () => {
  const items = [
    {
      id: "new-reservation",
      label: "Nouvelle réservation",
      group: "Actions",
      keywords: ["ajouter", "table"],
      onSelect: vi.fn(),
    },
    {
      id: "open-salle",
      label: "Ouvrir la salle",
      group: "Navigation",
      onSelect: vi.fn(),
    },
    {
      id: "delete-table",
      label: "Supprimer la table 12",
      group: "Actions",
      locked: true,
      onSelect: vi.fn(),
    },
  ];

  it("filters, runs the active option with Enter, and blocks locked actions", async () => {
    const user = userEvent.setup();
    const [newReservation, openSalle, deleteTable] = items;
    render(<CommandPalette defaultOpen items={items} />);
    const input = screen.getByRole("combobox");
    expect(input).toHaveFocus();

    await user.type(input, "salle");
    expect(await screen.findByRole("option", { name: /Ouvrir la salle/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Nouvelle réservation/ })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(openSalle?.onSelect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(newReservation?.onSelect).not.toHaveBeenCalled();

    await user.keyboard("{Control>}k{/Control}");
    const reopened = await screen.findByRole("dialog");
    expect(reopened).toBeInTheDocument();
    const search = screen.getByRole("combobox");
    await user.type(search, "supprimer");
    const locked = await screen.findByRole("option", { name: /Supprimer la table 12/ });
    expect(locked).toHaveAttribute("aria-disabled", "true");
    await user.click(locked);
    expect(deleteTable?.onSelect).not.toHaveBeenCalled();
  });
});

interface ReservationRow {
  id: string;
  guest: string;
  party: number;
  status: string;
}

const reservations: ReservationRow[] = [
  { id: "r1", guest: "Camille Tremblay", party: 2, status: "Confirmée" },
  { id: "r2", guest: "Luc Bergeron", party: 4, status: "En attente" },
  { id: "r3", guest: "Sofia Nguyên", party: 6, status: "Confirmée" },
];

const reservationColumns = [
  { id: "guest", header: "Invité", accessor: "guest" as const, sortable: true },
  {
    id: "party",
    header: "Couverts",
    accessor: "party" as const,
    numeric: true,
    align: "right" as const,
  },
  { id: "status", header: "État", accessor: "status" as const },
];

describe("data table", () => {
  it("sorts columns, selects rows, activates a row, and moves row focus with the keyboard", async () => {
    const user = userEvent.setup();
    const onRowActivate = vi.fn();
    const onSelectionChange = vi.fn();
    render(
      <DataTable
        data={reservations}
        columns={reservationColumns}
        getRowId={(row) => row.id}
        caption="Réservations du service"
        selectable
        initialSorting={[{ id: "guest", desc: false }]}
        onRowActivate={onRowActivate}
        onSelectionChange={onSelectionChange}
      />,
    );
    expect(screen.getByRole("table", { name: "Réservations du service" })).toBeInTheDocument();
    const guestHeader = screen.getByRole("columnheader", { name: /Invité/ });
    expect(guestHeader).toHaveAttribute("aria-sort", "ascending");
    await user.click(screen.getByRole("button", { name: /Invité/ }));
    expect(guestHeader).toHaveAttribute("aria-sort", "descending");

    const firstGuest = screen.getByText("Sofia Nguyên");
    const firstRow = firstGuest.closest("tr");
    expect(firstRow).not.toBeNull();
    firstRow?.focus();
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByText("Luc Bergeron").closest("tr")).toHaveFocus());

    const checkboxes = screen.getAllByRole("checkbox", { name: "Sélectionner la ligne" });
    await user.click(checkboxes[0] as HTMLElement);
    expect(onSelectionChange).toHaveBeenCalled();
    expect(screen.getByText("1 sélectionnée")).toBeInTheDocument();
    expect(firstRow).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(firstRow as HTMLElement, { key: "Enter" });
    expect(onRowActivate).toHaveBeenCalledWith(reservations[2]);
  });

  it("shows loading skeletons and an empty state", () => {
    const { rerender } = render(
      <DataTable
        data={[]}
        columns={reservationColumns}
        getRowId={(row) => row.id}
        caption="Réservations"
        loading
        loadingRows={2}
      />,
    );
    expect(screen.getByRole("table", { name: "Réservations" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(document.querySelectorAll(".vif-skeleton")).toHaveLength(6);
    rerender(
      <DataTable
        data={[]}
        columns={reservationColumns}
        getRowId={(row) => row.id}
        caption="Réservations"
        emptyTitle="Aucune réservation"
        emptyDescription="Les nouvelles réservations apparaîtront ici."
      />,
    );
    expect(screen.getByRole("heading", { name: "Aucune réservation" })).toBeInTheDocument();
  });
});

describe("accessibility", () => {
  it("has no axe violations in a representative form and overlay-free layout", async () => {
    const { container } = render(
      <main>
        <h1>Service du soir</h1>
        <label htmlFor="guest">Invité</label>
        <input aria-describedby="guest-help" id="guest" />
        <p id="guest-help">Nom complet tel qu'il apparaîtra sur la réservation.</p>
        <Button>Enregistrer</Button>
        <a href="/salle">Retour à la salle</a>
      </main>,
    );
    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });
});
