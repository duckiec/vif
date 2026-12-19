import type { Meta, StoryObj } from "@storybook/react-vite";
import { Utensils } from "lucide-react";
import { Select } from "../src/components/select.js";

const meta = {
  title: "Forms/Select",
  parameters: {
    docs: {
      description: {
        component:
          "Liste déroulante Radix : même anatomie que le champ texte, menu surélevé, options de 40 px, navigation clavier et typeahead.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const sections = [
  { value: "salle", label: "Salle principale", group: "Sections" },
  { value: "terrasse", label: "Terrasse", group: "Sections" },
  { value: "bar", label: "Comptoir", group: "Sections", disabled: true },
  { value: "midi", label: "Service du midi", group: "Services" },
  { value: "soir", label: "Service du soir", group: "Services" },
];

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-md flex-col gap-6">
      <Select label="Section" options={sections} defaultValue="terrasse" />
      <Select
        label="Table"
        options={[
          {
            value: "d04",
            label: "D04",
            description: "4 places · salle",
            icon: <Utensils className="size-icon-md" />,
          },
          { value: "d05", label: "D05", description: "2 places · salle" },
          { value: "t02", label: "T02", description: "6 places · terrasse" },
        ]}
        placeholder="Choisir une table…"
        selectSize="md"
        hint="Seules les tables libres du service sont affichées."
      />
      <Select
        label="Statut"
        options={[
          { value: "confirmed", label: "Confirmée" },
          { value: "waitlist", label: "File d'attente" },
        ]}
        error="Choisissez un statut pour continuer."
      />
      <Select label="Service" options={sections} placeholder="Indisponible" disabled />
    </div>
  ),
};
