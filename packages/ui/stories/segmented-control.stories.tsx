import type { Meta, StoryObj } from "@storybook/react-vite";
import { LayoutGrid, List as ListIcon, Map as MapIcon } from "lucide-react";
import { SegmentedControl } from "../src/components/segmented-control.js";

const meta = {
  title: "Forms/SegmentedControl",
  parameters: {
    docs: {
      description: {
        component:
          "Contrôle segmenté à largeur égale, construit sur un groupe radio : les flèches déplacent le choix, le pouce sélectionné porte une élévation et le libellé reste visible.",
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
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Affichage du plan</h2>
        <SegmentedControl
          label="Affichage du plan de salle"
          defaultValue="plan"
          options={[
            {
              value: "plan",
              label: "Plan",
              icon: <MapIcon className="size-icon-md" strokeWidth={1.75} />,
            },
            {
              value: "liste",
              label: "Liste",
              icon: <ListIcon className="size-icon-md" strokeWidth={1.75} />,
            },
            {
              value: "grille",
              label: "Grille",
              icon: <LayoutGrid className="size-icon-md" strokeWidth={1.75} />,
            },
          ]}
        />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Tailles</h2>
        <SegmentedControl
          label="Petit"
          size="sm"
          defaultValue="midi"
          options={[
            { value: "midi", label: "Midi" },
            { value: "soir", label: "Soir" },
          ]}
        />
        <SegmentedControl
          label="Moyen"
          size="md"
          defaultValue="midi"
          options={[
            { value: "midi", label: "Midi" },
            { value: "soir", label: "Soir" },
          ]}
        />
        <SegmentedControl
          label="Grand"
          size="lg"
          defaultValue="midi"
          options={[
            { value: "midi", label: "Midi" },
            { value: "soir", label: "Soir" },
            { value: "prive", label: "Privé", disabled: true },
          ]}
        />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Largeur automatique</h2>
        <SegmentedControl
          label="Densité"
          fullWidth={false}
          defaultValue="confort"
          options={[
            { value: "confort", label: "Confort" },
            { value: "compact", label: "Compact" },
          ]}
        />
      </section>
    </div>
  ),
};
