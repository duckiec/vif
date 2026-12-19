import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stat } from "../src/components/stat.js";

const meta = {
  title: "Display/Stat",
  parameters: {
    docs: {
      description: {
        component:
          "KPI : libellé, valeur tabulaire, écart signé avec flèche, comparaison explicite et sparkline optionnelle. Toute la carte est actionnable lorsqu'un onClick est fourni.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <Stat
        label="Couverts"
        value="184"
        delta={12}
        comparison="vs mardi dernier"
        sparkline={[120, 132, 128, 148, 150, 168, 184]}
        sparklineLabel="Couverts en hausse sur sept jours"
        onClick={() => undefined}
      />
      <Stat
        label="Annulations"
        value="6"
        delta={-3}
        comparison="vs mardi dernier"
        sparkline={[11, 9, 10, 8, 7, 6, 6]}
      />
      <Stat
        label="Temps d'attente"
        value="25–35 min"
        comparison="file d'attente actuelle"
        deltaDirection="flat"
      />
      <Stat
        label="Taux d'occupation"
        value="86 %"
        delta={4}
        comparison="vs même service la semaine dernière"
        sparkline={[70, 72, 78, 74, 80, 84, 86]}
      />
    </div>
  ),
};
