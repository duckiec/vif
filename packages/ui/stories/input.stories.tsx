import type { Meta, StoryObj } from "@storybook/react-vite";
import { Search } from "lucide-react";
import { Input } from "../src/components/input.js";

const meta = {
  title: "Forms/Input",
  parameters: {
    docs: {
      description: {
        component:
          "Champ texte avec libellé visible, aide, erreur liée par aria-describedby et compteur. La bordure d'erreur est toujours accompagnée d'une icône et d'un message.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-md flex-col gap-6">
      <Input
        label="Nom de l'invité"
        placeholder="Camille Tremblay"
        hint="Tel qu'il apparaîtra sur la réservation."
      />
      <Input
        label="Rechercher un plat"
        placeholder="Tartare de bœuf"
        inputSize="md"
        leadingIcon={<Search className="size-icon-md" strokeWidth={1.75} />}
      />
      <Input
        label="Courriel"
        defaultValue="camille@"
        error="Le courriel doit contenir un @ et un domaine."
        hint="Sert uniquement aux confirmations."
      />
      <Input label="Nombre de couverts" inputMode="numeric" defaultValue="4" counter="4 / 8" />
      <Input label="Note de service" defaultValue="Terrasse si possible" disabled />
      <Input label="Code de réservation" defaultValue="ORME-2481" readOnly />
    </div>
  ),
};
