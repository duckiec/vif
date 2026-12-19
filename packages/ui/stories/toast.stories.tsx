import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect } from "react";
import { Button } from "../src/components/button.js";
import { ToastProvider, useToast } from "../src/components/toast.js";

const meta = {
  title: "Feedback/Toast",
  parameters: {
    docs: {
      description: {
        component:
          "Hôte de notifications : trois toasts visibles au maximum, erreurs sans fermeture automatique, action facultative et annonce polie. Le balayage vers le bas ferme sur mobile.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function ToastDemo({ seed = false }: { seed?: boolean }) {
  const { toast, dismissAll } = useToast();

  useEffect(() => {
    if (!seed) {
      return;
    }
    toast({
      title: "Réservation enregistrée",
      description: "Camille Tremblay · D04 · 19 h 30",
      tone: "success",
      duration: 600_000,
      action: { label: "Voir", onClick: () => undefined, altText: "Voir la réservation" },
    });
    toast({
      title: "Conflit de table",
      description: "La table D04 est déjà assignée à une autre réservation.",
      tone: "error",
      duration: 600_000,
    });
    toast({
      title: "Hors ligne",
      description: "Les modifications seront synchronisées au retour du réseau.",
      tone: "offline",
      duration: 600_000,
    });
  }, [seed, toast]);

  return (
    <div className="flex flex-wrap gap-3">
      <Button
        onClick={() =>
          toast({
            title: "Réservation enregistrée",
            description: "Camille Tremblay · D04 · 19 h 30",
            tone: "success",
          })
        }
      >
        Succès
      </Button>
      <Button
        variant="danger"
        onClick={() =>
          toast({
            title: "Échec de l'enregistrement",
            description: "Le terminal Moneris ne répond pas. Réessayez dans un instant.",
            tone: "error",
          })
        }
      >
        Erreur
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast({
            title: "Mode hors ligne",
            description: "Les commandes restent en file d'attente locale.",
            tone: "offline",
          })
        }
      >
        Hors ligne
      </Button>
      <Button
        variant="ghost"
        onClick={() =>
          toast({
            title: "Mise à jour disponible",
            description: "Une nouvelle version du plan de salle est prête.",
            action: { label: "Recharger", onClick: () => undefined },
          })
        }
      >
        Avec action
      </Button>
      <Button variant="ghost" onClick={dismissAll}>
        Tout fermer
      </Button>
    </div>
  );
}

export const Overview: Story = {
  render: () => (
    <ToastProvider>
      <ToastDemo />
    </ToastProvider>
  ),
};

export const Stack: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <ToastProvider>
      <ToastDemo seed />
    </ToastProvider>
  ),
};
