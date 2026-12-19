import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "../src/components/checkbox.js";

const meta = {
  title: "Forms/Checkbox",
  parameters: {
    docs: {
      description: {
        component:
          "Case à cocher 20×20 avec zone de clic de 44 pt. L'état indéterminé utilise un tiret, jamais la couleur seule.",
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
      <Checkbox label="Ajouter le service du soir" defaultChecked />
      <Checkbox
        label="Envoyer une confirmation"
        description="Le courriel part immédiatement après l'enregistrement."
      />
      <Checkbox label="Sélection partielle" checked="indeterminate" />
      <Checkbox label="Cette option est désactivée" disabled defaultChecked />
      <Checkbox
        label="Accepter la politique d'annulation"
        error="Vous devez accepter la politique pour continuer."
      />
    </div>
  ),
};
