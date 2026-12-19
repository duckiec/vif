import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarPlus } from "lucide-react";
import { Button } from "../src/components/button.js";
import { Dialog } from "../src/components/dialog.js";
import { Input } from "../src/components/input.js";

const meta = {
  title: "Overlays/Dialog",
  parameters: {
    docs: {
      description: {
        component:
          "Dialogue centré de 480 ou 560 px, ouverture 240 ms, piège de focus, Échap et retour du focus. Les actions destructrices placent Annuler avant l'action rouge.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Dialog
        title="Nouvelle réservation"
        description="Ajoutez une réservation manuellement au service du soir."
        trigger={
          <Button leadingIcon={<CalendarPlus className="size-icon-md" />}>
            Nouvelle réservation
          </Button>
        }
        footer={
          <>
            <Button variant="secondary">Annuler</Button>
            <Button>Enregistrer</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input label="Nom de l'invité" placeholder="Camille Tremblay" />
          <Input label="Couverts" inputMode="numeric" defaultValue="4" />
          <Input label="Heure d'arrivée" type="time" defaultValue="19:30" />
        </div>
      </Dialog>
      <Dialog
        size="sm"
        destructive
        title="Annuler la réservation ?"
        description="Camille Tremblay · 4 couverts · 19 h 30. Cette action est irréversible."
        trigger={<Button variant="danger">Annuler la réservation</Button>}
        footer={
          <>
            <Button variant="secondary">Conserver</Button>
            <Button variant="danger">Annuler la réservation</Button>
          </>
        }
      />
      <Dialog
        title="Fenêtre sans description"
        trigger={<Button variant="ghost">Sans description</Button>}
        footer={<Button>Fermer</Button>}
      >
        <p className="text-sm text-ink-2">
          Une description masquée est fournie automatiquement pour les lecteurs d'écran.
        </p>
      </Dialog>
    </div>
  ),
};

export const Ouvert: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <Dialog
      defaultOpen
      title="Nouvelle réservation"
      description="Ajoutez une réservation manuellement au service du soir."
      footer={
        <>
          <Button variant="secondary">Annuler</Button>
          <Button>Enregistrer</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input label="Nom de l'invité" defaultValue="Camille Tremblay" />
        <Input label="Couverts" inputMode="numeric" defaultValue="4" />
        <Input label="Heure d'arrivée" type="time" defaultValue="19:30" />
      </div>
    </Dialog>
  ),
};

export const Destructif: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <Dialog
      defaultOpen
      size="sm"
      destructive
      title="Annuler la réservation ?"
      description="Camille Tremblay · 4 couverts · 19 h 30. Cette action est irréversible."
      footer={
        <>
          <Button variant="secondary">Conserver</Button>
          <Button variant="danger">Annuler la réservation</Button>
        </>
      }
    />
  ),
};
