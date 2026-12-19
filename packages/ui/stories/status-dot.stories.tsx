import type { Meta, StoryObj } from "@storybook/react-vite";
import { CloudOff } from "lucide-react";
import { StatusDot } from "../src/components/status-dot.js";

const meta = {
  title: "Display/StatusDot",
  parameters: {
    docs: {
      description: {
        component:
          "Point de statut avec libellé. Le libellé reste dans l'arbre d'accessibilité même masqué. Le pouls de synchronisation est désactivé avec prefers-reduced-motion.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-6">
        <StatusDot label="En ligne" tone="moss" />
        <StatusDot label="Synchronisation" tone="amber" pulse />
        <StatusDot label="Hors ligne" tone="stone" icon={<CloudOff className="size-icon-md" />} />
        <StatusDot label="Conflit · 2" tone="red" />
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <StatusDot label="Petit" size="sm" tone="moss" />
        <StatusDot label="Moyen" size="md" tone="amber" />
        <StatusDot label="Grand" size="lg" tone="red" />
        <StatusDot label="Libellé masqué" showLabel={false} tone="stone" />
      </div>
    </div>
  ),
};
