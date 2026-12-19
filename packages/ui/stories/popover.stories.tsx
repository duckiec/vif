import type { Meta, StoryObj } from "@storybook/react-vite";
import { Filter, MoreHorizontal, RefreshCw } from "lucide-react";
import { Button } from "../src/components/button.js";
import { IconButton } from "../src/components/icon-button.js";
import { Popover } from "../src/components/popover.js";
import { StatusDot } from "../src/components/status-dot.js";
import { Switch } from "../src/components/switch.js";

const meta = {
  title: "Overlays/Popover",
  parameters: {
    docs: {
      description: {
        component:
          "Panneau flottant pour menus, filtres et détail de Synchronisation. 120 ms fondu + 4 px de montée, largeur maximale 320 px, fermeture extérieure et Échap gérés par Radix.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex flex-wrap items-start gap-3">
      <Popover
        label="Filtres du service"
        title="Filtres"
        description="Affinez le plan de salle."
        trigger={
          <Button variant="secondary" leadingIcon={<Filter className="size-icon-md" />}>
            Filtres
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <Switch label="Tables libres" defaultChecked />
          <Switch label="En nettoyage" />
          <Switch label="Réservations VIP" defaultChecked />
        </div>
      </Popover>
      <Popover
        label="État de la Synchronisation"
        title="Synchronisation"
        description="Dernière mise à jour il y a 12 secondes."
        trigger={
          <Button variant="ghost" leadingIcon={<RefreshCw className="size-icon-md" />}>
            Synchronisation
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          <StatusDot label="Terminal Moneris connecté" tone="moss" />
          <StatusDot label="File d'impression vide" tone="moss" />
          <StatusDot label="1 conflit de table" tone="amber" />
        </div>
      </Popover>
      <Popover
        label="Plus d'options"
        align="end"
        trigger={<IconButton label="Plus d'options" icon={MoreHorizontal} variant="secondary" />}
      >
        <div className="flex flex-col">
          <button
            type="button"
            className="vif-focus-ring rounded-sm px-2 py-2 text-left text-sm text-ink hover:bg-surface-sunken"
          >
            Dupliquer le service
          </button>
          <button
            type="button"
            className="vif-focus-ring rounded-sm px-2 py-2 text-left text-sm text-ink hover:bg-surface-sunken"
          >
            Exporter en CSV
          </button>
          <button
            type="button"
            className="vif-focus-ring rounded-sm px-2 py-2 text-left text-sm text-red hover:bg-red-soft"
          >
            Archiver
          </button>
        </div>
      </Popover>
    </div>
  ),
};

export const Ouvert: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <Popover
      defaultOpen
      label="Filtres du service"
      title="Filtres"
      description="Affinez le plan de salle."
      trigger={<Button variant="secondary">Filtres</Button>}
    >
      <div className="flex flex-col gap-3">
        <Switch label="Tables libres" defaultChecked />
        <Switch label="En nettoyage" />
        <Switch label="Réservations VIP" defaultChecked />
      </div>
    </Popover>
  ),
};
