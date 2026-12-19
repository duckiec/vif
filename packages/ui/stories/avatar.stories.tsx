import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar } from "../src/components/avatar.js";

const meta = {
  title: "Display/Avatar",
  parameters: {
    docs: {
      description: {
        component:
          "Avatar à initiales : aucune photo dans le MVP. Le fond est choisi de façon déterministe parmi six teintes neutres; l'anneau de rôle est toujours accompagné d'un libellé accessible.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-2xl flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Tailles</h2>
        <div className="flex items-end gap-4">
          <Avatar name="Camille Tremblay" size="sm" />
          <Avatar name="Luc Bergeron" size="md" />
          <Avatar name="Sofia Nguyen" size="lg" />
          <Avatar name="Élodie Côté" size="xl" />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Anneau de rôle</h2>
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name="Camille Tremblay" size="lg" roleRing="accent" />
          <Avatar name="Luc Bergeron" size="lg" roleRing="moss" />
          <Avatar name="Sofia Nguyen" size="lg" roleRing="amber" />
          <Avatar name="Élodie Côté" size="lg" roleRing="indigo" />
          <Avatar name="Marc-Olivier Roy" size="lg" roleRing="stone" />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-ink-2">Initiales personnalisées</h2>
        <div className="flex items-center gap-4">
          <Avatar name="Comptoir" initials="CP" size="lg" />
          <Avatar name="Terrasse" initials="TR" size="lg" />
          <Avatar name="Sans nom" initials="?" size="lg" />
        </div>
      </section>
    </div>
  ),
};
