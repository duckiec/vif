import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "../src/components/button.js";

const meta = {
  title: "Actions/Button",
  component: Button,
  parameters: {
    docs: {
      description: {
        component:
          "Bouton d'action Vif : une seule action primaire par région, libellé verbe en casse de phrase, largeur verrouillée pendant le chargement.",
      },
    },
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["primary", "secondary", "ghost", "danger", "link"],
    },
    size: { control: "select", options: ["sm", "md", "lg", "xl"] },
  },
  args: {
    children: "Installer",
    variant: "primary",
    size: "md",
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-3xl flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Variantes</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Installer</Button>
          <Button variant="secondary">Assigner</Button>
          <Button variant="ghost">Annuler</Button>
          <Button variant="danger">Supprimer</Button>
          <Button variant="link">Voir l'historique</Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Tailles</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">Envoyer</Button>
          <Button size="md">Envoyer</Button>
          <Button size="lg">Envoyer</Button>
          <Button size="xl">Envoyer</Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Icônes et états</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button leadingIcon={<Plus size={16} strokeWidth={1.75} />}>
            Ajouter une réservation
          </Button>
          <Button variant="secondary" trailingIcon={<ArrowRight size={16} strokeWidth={1.75} />}>
            Continuer
          </Button>
          <Button loading>Envoyer en cuisine</Button>
          <Button disabled>Indisponible</Button>
          <Button variant="secondary" disabled>
            Indisponible
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Pleine largeur (barre d'action)</h2>
        <div className="max-w-sm rounded-lg border border-line bg-surface-raised p-4">
          <Button size="xl" fullWidth leadingIcon={<Plus size={20} strokeWidth={1.75} />}>
            Installer la table
          </Button>
        </div>
      </section>
    </div>
  ),
};

export const Loading: Story = {
  args: {
    children: "Encaisser",
    loading: true,
    size: "lg",
  },
};
