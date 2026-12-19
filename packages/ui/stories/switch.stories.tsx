import type { Meta, StoryObj } from "@storybook/react-vite";
import { Switch } from "../src/components/switch.js";

const meta = {
  title: "Forms/Switch",
  parameters: {
    docs: {
      description: {
        component:
          "Interrupteur 52×32 (28 px de pouce). Le libellé est à gauche sur le web et peut passer à droite sur la tablette. Bascule animée de 180 ms.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-md flex-col gap-5">
      <Switch label="Accepter les réservations en ligne" defaultChecked />
      <Switch label="Afficher les tables libres" description="Visible sur le plan de salle." />
      <Switch label="Libellé à droite (iPad)" labelPosition="right" />
      <Switch label="Mode service" size="sm" defaultChecked />
      <Switch label="Notifications désactivées" disabled />
    </div>
  ),
};
