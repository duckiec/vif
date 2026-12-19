import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarDays, Clock, Users } from "lucide-react";
import { Tabs } from "../src/components/tabs.js";

const meta = {
  title: "Navigation/Tabs",
  parameters: {
    docs: {
      description: {
        component:
          "Navigation de page (filet souligné) et filtres de panneau (pilule). Radix fournit les flèches, Home/End et le focus; le contenu reste dans le flux du document.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-2xl flex-col gap-10">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Navigation de page — soulignée</h2>
        <Tabs
          label="Sections du service"
          defaultValue="reservations"
          items={[
            {
              value: "reservations",
              label: "Réservations",
              count: 24,
              icon: <CalendarDays className="size-icon-md" strokeWidth={1.75} />,
              content: (
                <p className="text-sm text-ink-2">
                  24 réservations pour le service du soir, dont 3 en file d'attente.
                </p>
              ),
            },
            {
              value: "attente",
              label: "File d'attente",
              count: 3,
              icon: <Clock className="size-icon-md" strokeWidth={1.75} />,
              content: (
                <p className="text-sm text-ink-2">Temps d'attente estimé : 25 à 35 minutes.</p>
              ),
            },
            {
              value: "equipe",
              label: "Équipe",
              icon: <Users className="size-icon-md" strokeWidth={1.75} />,
              content: <p className="text-sm text-ink-2">6 personnes en salle, 4 en cuisine.</p>,
            },
            {
              value: "archive",
              label: "Archives",
              disabled: true,
            },
          ]}
        />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Filtre de panneau — pilule</h2>
        <Tabs
          label="Filtrer les tables"
          variant="pill"
          defaultValue="toutes"
          items={[
            { value: "toutes", label: "Toutes", count: 32 },
            { value: "libres", label: "Libres", count: 9 },
            { value: "installees", label: "Installées", count: 18 },
            { value: "nettoyage", label: "Nettoyage", count: 5 },
          ]}
        />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Vertical</h2>
        <Tabs
          label="Réglages"
          orientation="vertical"
          defaultValue="service"
          className="max-w-sm"
          items={[
            { value: "service", label: "Service" },
            { value: "salle", label: "Salle" },
            { value: "impression", label: "Impression" },
          ]}
        />
      </section>
    </div>
  ),
};
