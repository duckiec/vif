import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "../src/components/button.js";
import { Card } from "../src/components/card.js";

const meta = {
  title: "Display/Card",
  parameters: {
    docs: {
      description: {
        component:
          "Surface de contenu groupé : filet 1 px, rayon lg, aucun ombre au repos. Une carte actionnable ajoute l'élévation au survol et un anneau de focus.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="grid max-w-3xl gap-5 md:grid-cols-2">
      <Card
        title="Service du soir"
        description="Réservations et couverts pour le second service."
        action={
          <Button variant="ghost" size="sm" trailingIcon={<ArrowRight className="size-icon-sm" />}>
            Ouvrir
          </Button>
        }
      >
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-xs text-ink-2">Couverts</dt>
            <dd className="vif-tabular text-2xl font-semibold text-ink">184</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">Tables</dt>
            <dd className="vif-tabular text-2xl font-semibold text-ink">32</dd>
          </div>
        </dl>
      </Card>
      <Card
        title="Prochaine installation"
        description="Camille Tremblay · 4 couverts"
        variant="raised"
        footer={
          <Button size="sm" leadingIcon={<Plus className="size-icon-sm" />}>
            Installer
          </Button>
        }
      >
        <p className="text-sm font-normal text-ink-2">Table D04 · arrivée à 19 h 30</p>
      </Card>
      <Card title="Carte interactive" variant="sunken" interactive onClick={() => undefined}>
        <p className="text-sm font-normal text-ink-2">Cliquez ou appuyez pour ouvrir le détail.</p>
      </Card>
      <Card padding="lg">
        <p className="text-sm font-normal text-ink-2">Carte sans en-tête, pour un contenu libre.</p>
      </Card>
    </div>
  ),
};
