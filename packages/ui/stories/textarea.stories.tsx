import type { Meta, StoryObj } from "@storybook/react-vite";
import { Textarea } from "../src/components/textarea.js";

const meta = {
  title: "Forms/Textarea",
  parameters: {
    docs: {
      description: {
        component: "Champ multi-ligne avec compteur de caractères et états d'erreur accessibles.",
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
      <Textarea
        label="Note sur l'invité"
        placeholder="Toujours la table 12. Préfère la terrasse."
        hint="Visible par l'équipe de salle uniquement."
        maxLength={120}
        showCount
        defaultValue="Toujours la table 12."
      />
      <Textarea
        label="Raison de l'annulation"
        error="Une raison est requise pour annuler une réservation confirmée."
        textareaSize="sm"
        defaultValue="Changement de plan"
      />
      <Textarea label="Note de cuisine" textareaSize="lg" placeholder="Sans oignon, bien cuit…" />
      <Textarea label="Note archivée" defaultValue="Aucune" disabled />
    </div>
  ),
};
