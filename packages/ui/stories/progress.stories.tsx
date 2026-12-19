import type { Meta, StoryObj } from "@storybook/react-vite";
import { Progress } from "../src/components/progress.js";

const meta = {
  title: "Feedback/Progress",
  parameters: {
    docs: {
      description: {
        component:
          "Progression linéaire avec valeur tabulaire optionnelle. L'état indéterminé n'anime qu'une transformation et devient statique avec prefers-reduced-motion.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-xl flex-col gap-8">
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Étapes du service</h2>
        <Progress label="Mise en place" value={100} showValue />
        <Progress label="Réservations confirmées" value={64} showValue />
        <Progress
          label="Tables installées"
          value={18}
          max={32}
          showValue
          valueText="18 tables sur 32"
        />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Teintes</h2>
        <Progress label="En ligne" value={72} tone="moss" showValue />
        <Progress label="Attention" value={48} tone="amber" showValue />
        <Progress label="Conflit" value={12} tone="red" showValue />
        <Progress label="Neutre" value={32} tone="stone" showValue />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Tailles</h2>
        <Progress value={40} size="sm" />
        <Progress value={40} size="md" />
        <Progress value={40} size="lg" />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Indéterminé</h2>
        <Progress label="Synchronisation du terminal" indeterminate />
      </section>
    </div>
  ),
};
