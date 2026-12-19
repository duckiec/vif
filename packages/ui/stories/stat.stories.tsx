import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stat } from "../src/components/stat.js";

const meta = {
  title: "Display/Stat",
  parameters: {
    docs: {
      description: {
        component:
          "KPI : libellé, valeur tabulaire, écart signé avec flèche et comparaison explicite. Aucune sparkline décorative : les tendances réelles passent par les primitives de graphique avec axes, libellés et vue tableau. Toute la carte est actionnable lorsqu'un onClick est fourni.",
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
        onClick={() => undefined}
      />
      <Stat
        label="Annulations"
        value="6"
        delta={-3}
        deltaDirection="down"
        comparison="vs mardi dernier"
        deltaTone="moss"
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
      />
    </div>
  ),
};
