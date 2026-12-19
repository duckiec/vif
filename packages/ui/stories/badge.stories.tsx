import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleCheck, Clock, TriangleAlert, Users } from "lucide-react";
import { Badge } from "../src/components/badge.js";

const meta = {
  title: "Display/Badge",
  parameters: {
    docs: {
      description: {
        component:
          "Chips de statut, allergène, étiquette et compteur. Un statut combine toujours une teinte, une icône et un texte; les allergènes utilisent le glyphe d'alerte.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-xl flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Statuts</h2>
        <div className="flex flex-wrap gap-2">
          <Badge tone="moss" icon={<CircleCheck className="size-icon-sm" />}>
            Installée
          </Badge>
          <Badge tone="amber" icon={<Clock className="size-icon-sm" />}>
            En attente
          </Badge>
          <Badge tone="red" icon={<TriangleAlert className="size-icon-sm" />}>
            Conflit · 2
          </Badge>
          <Badge tone="indigo" icon={<Users className="size-icon-sm" />}>
            4 couverts
          </Badge>
          <Badge tone="stone">Hors ligne</Badge>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Allergènes</h2>
        <div className="flex flex-wrap gap-2">
          <Badge variant="allergen">Crustacés</Badge>
          <Badge variant="allergen">Œuf</Badge>
          <Badge variant="allergen">Sésame</Badge>
          <Badge variant="allergen" size="md">
            Arachides · sévère
          </Badge>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Étiquettes et compteurs</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="tag">VIP</Badge>
          <Badge variant="tag">Terrasse</Badge>
          <Badge variant="tag">Anniversaire</Badge>
          <Badge variant="count">4</Badge>
          <Badge variant="count" size="md">
            12
          </Badge>
        </div>
      </section>
    </div>
  ),
};
