import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarX2, Plus, SearchX } from "lucide-react";
import { Button } from "../src/components/button.js";
import { Card } from "../src/components/card.js";
import { EmptyState } from "../src/components/empty-state.js";

const meta = {
  title: "Feedback/EmptyState",
  parameters: {
    docs: {
      description: {
        component:
          "État vide : cercle tonal de 64 px, icône Lucide de 28 px, titre, corps de deux lignes et une action primaire avec une secondaire optionnelle.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-3xl flex-col gap-6">
      <Card padding="none">
        <EmptyState
          icon={<CalendarX2 strokeWidth={1.5} />}
          title="Aucune réservation pour ce service"
          description="Les nouvelles réservations apparaîtront ici. Vous pouvez aussi les ajouter manuellement."
          primaryAction={
            <Button leadingIcon={<Plus className="size-icon-md" />}>Ajouter une réservation</Button>
          }
          secondaryAction={<Button variant="secondary">Importer un fichier</Button>}
        />
      </Card>
      <Card padding="none">
        <EmptyState
          icon={<SearchX strokeWidth={1.5} />}
          tone="amber"
          title="Aucun résultat"
          description="Essayez un autre nom, un numéro de table ou un code de réservation."
          primaryAction={<Button variant="secondary">Réinitialiser la recherche</Button>}
        />
      </Card>
      <Card padding="none">
        <EmptyState
          compact
          icon={<CalendarX2 strokeWidth={1.5} />}
          title="Aucune table libre"
          description="Toutes les tables de la section sont occupées ou en nettoyage."
        />
      </Card>
    </div>
  ),
};
