import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bell, CalendarPlus, MoreHorizontal, Plus, Star, Trash2 } from "lucide-react";
import { IconButton } from "../src/components/icon-button.js";

const meta = {
  title: "Actions/IconButton",
  parameters: {
    docs: {
      description: {
        component:
          "Bouton icône 44×44 (56×56 sur les contrôles primaires). Le libellé est obligatoire et sert d'infobulle après 400 ms.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-2xl flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Variantes</h2>
        <div className="flex flex-wrap items-center gap-3">
          <IconButton label="Ajouter" icon={Plus} variant="primary" />
          <IconButton label="Plus d'options" icon={MoreHorizontal} variant="secondary" />
          <IconButton label="Notifications" icon={Bell} variant="ghost" />
          <IconButton label="Supprimer" icon={Trash2} variant="danger" />
          <IconButton label="Favori" icon={Star} variant="ghost" active />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Tailles</h2>
        <div className="flex items-center gap-3">
          <IconButton label="Ajouter" icon={Plus} size="md" />
          <IconButton
            label="Nouvelle réservation"
            icon={CalendarPlus}
            size="lg"
            variant="secondary"
          />
          <IconButton label="Enregistrement" icon={Plus} size="lg" loading variant="primary" />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Désactivé</h2>
        <IconButton label="Supprimer" icon={Trash2} variant="secondary" disabled />
      </section>
    </div>
  ),
};
