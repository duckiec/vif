import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarPlus, Clock, Users } from "lucide-react";
import { Button } from "../src/components/button.js";
import { Sheet } from "../src/components/sheet.js";

const meta = {
  title: "Overlays/Sheet",
  parameters: {
    docs: {
      description: {
        component:
          "Feuille mobile : 90 % de la hauteur, en-tête et pied collants, poignée de glissement et marge de zone sécurisée. Radix garde le piège de focus et le retour du focus.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const detail = (
  <div className="flex flex-col gap-5">
    <dl className="grid grid-cols-2 gap-4">
      <div>
        <dt className="text-xs text-ink-2">Heure</dt>
        <dd className="vif-tabular mt-0.5 flex items-center gap-1.5 text-lg font-semibold text-ink">
          <Clock className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
          19 h 30
        </dd>
      </div>
      <div>
        <dt className="text-xs text-ink-2">Couverts</dt>
        <dd className="vif-tabular mt-0.5 flex items-center gap-1.5 text-lg font-semibold text-ink">
          <Users className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />4
        </dd>
      </div>
    </dl>
    <div>
      <h3 className="text-sm font-medium text-ink">Notes</h3>
      <p className="mt-1 text-sm text-ink-2">
        Terrasse si possible. Anniversaire — prévoir une bougie sur le dessert.
      </p>
    </div>
    <div>
      <h3 className="text-sm font-medium text-ink">Historique</h3>
      <ul className="mt-2 flex flex-col gap-2 text-sm text-ink-2">
        <li>Réservation créée le 12 décembre par Camille Tremblay.</li>
        <li>Confirmation envoyée le 12 décembre à 14 h 08.</li>
        <li>Table D04 assignée le 14 décembre par Luc Bergeron.</li>
      </ul>
    </div>
  </div>
);

export const Overview: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Sheet
        title="Réservation · Camille Tremblay"
        description="D04 · service du soir"
        trigger={<Button>Ouvrir la feuille</Button>}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" fullWidth>
              Modifier
            </Button>
            <Button fullWidth>Installer</Button>
          </div>
        }
      >
        {detail}
      </Sheet>
      <Sheet
        side="right"
        title="Détail de la table"
        trigger={<Button variant="secondary">Feuille latérale</Button>}
      >
        <p className="text-sm text-ink-2">
          La variante latérale glisse depuis la droite sur tablette.
        </p>
      </Sheet>
    </div>
  ),
};

export const Ouvert: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <Sheet
      defaultOpen
      title="Réservation · Camille Tremblay"
      description="D04 · service du soir"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" fullWidth>
            Modifier
          </Button>
          <Button fullWidth leadingIcon={<CalendarPlus className="size-icon-md" />}>
            Installer
          </Button>
        </div>
      }
    >
      {detail}
    </Sheet>
  ),
};
