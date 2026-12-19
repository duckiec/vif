import type { Meta, StoryObj } from "@storybook/react-vite";
import { Radio } from "../src/components/radio.js";

const meta = {
  title: "Forms/Radio",
  parameters: {
    docs: {
      description: {
        component:
          "Groupe radio pour les listes mutuellement exclusives de 5 options ou moins. Les flèches déplacent la sélection; chaque ligne offre 44 pt de zone tactile.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-md flex-col gap-8">
      <Radio
        label="Type de réservation"
        defaultValue="dinner"
        options={[
          { value: "lunch", label: "Déjeuner", description: "Service de 11 h 30 à 14 h" },
          { value: "dinner", label: "Dîner", description: "Service de 17 h à 22 h" },
          { value: "private", label: "Événement privé", disabled: true },
        ]}
      />
      <Radio
        label="Section préférée"
        orientation="horizontal"
        options={[
          { value: "salle", label: "Salle" },
          { value: "terrasse", label: "Terrasse" },
          { value: "bar", label: "Comptoir" },
        ]}
      />
      <Radio
        label="Mode de paiement"
        error="Choisissez une méthode de paiement."
        options={[
          { value: "terminal", label: "Terminal Moneris" },
          { value: "cash", label: "Comptant" },
        ]}
      />
    </div>
  ),
};
