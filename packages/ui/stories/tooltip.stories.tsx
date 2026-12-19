import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarPlus, MoreHorizontal, Trash2 } from "lucide-react";
import { IconButton } from "../src/components/icon-button.js";
import { Tooltip } from "../src/components/tooltip.js";

const meta = {
  title: "Overlays/Tooltip",
  parameters: {
    docs: {
      description: {
        component:
          "Infobulle après 400 ms, 8 px de décalage, z 80. Elle complète un libellé visible ou un aria-label et n'est jamais le seul moyen de comprendre une action.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-xl flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Au-dessus d'un bouton icône</h2>
        <div className="flex items-center gap-3">
          <Tooltip content="Nouvelle réservation" open>
            <IconButton label="Nouvelle réservation" icon={CalendarPlus} variant="primary" />
          </Tooltip>
          <Tooltip content="Plus d'options" side="bottom" open>
            <IconButton label="Plus d'options" icon={MoreHorizontal} variant="secondary" />
          </Tooltip>
          <Tooltip content="Supprimer définitivement" side="right" open>
            <IconButton label="Supprimer" icon={Trash2} variant="danger" />
          </Tooltip>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Délai par défaut</h2>
        <p className="max-w-md text-sm text-ink-2">
          Survolez ou focalisez le bouton : l'infobulle apparaît après 400 ms, puis se ferme avec
          Échap.
        </p>
        <div>
          <Tooltip content="Nouvelle réservation">
            <IconButton label="Nouvelle réservation" icon={CalendarPlus} />
          </Tooltip>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Désactivée</h2>
        <p className="max-w-md text-sm text-ink-2">
          Une infobulle désactivée retourne simplement le déclencheur, sans portail ni provider.
        </p>
        <div>
          <Tooltip content="Indisponible" disabled>
            <IconButton label="Action indisponible" icon={MoreHorizontal} variant="secondary" />
          </Tooltip>
        </div>
      </section>
    </div>
  ),
};
