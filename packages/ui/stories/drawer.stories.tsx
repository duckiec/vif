import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarDays, Grid2X2, LayoutDashboard, Settings, Users } from "lucide-react";
import { Button } from "../src/components/button.js";
import { Drawer } from "../src/components/drawer.js";

const meta = {
  title: "Overlays/Drawer",
  parameters: {
    docs: {
      description: {
        component:
          "Tiroir de navigation latéral : 56 px d'en-tête, largeur 320/360/400 px, focus piégé, Échap et retour du focus. Il partage la couche z 40 avec la feuille.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const navigation = (
  <nav aria-label="Navigation principale" className="flex flex-col gap-1">
    {[
      {
        label: "Tableau de bord",
        href: "/tableau-de-bord",
        icon: <LayoutDashboard className="size-icon-lg" strokeWidth={1.75} />,
        current: false,
      },
      {
        label: "Réservations",
        href: "/reservations",
        icon: <CalendarDays className="size-icon-lg" strokeWidth={1.75} />,
        current: true,
      },
      {
        label: "Plan de salle",
        href: "/plan-de-salle",
        icon: <Grid2X2 className="size-icon-lg" strokeWidth={1.75} />,
        current: false,
      },
      {
        label: "Équipe",
        href: "/equipe",
        icon: <Users className="size-icon-lg" strokeWidth={1.75} />,
        current: false,
      },
      {
        label: "Réglages",
        href: "/reglages",
        icon: <Settings className="size-icon-lg" strokeWidth={1.75} />,
        current: false,
      },
    ].map((item) => (
      <a
        key={item.label}
        href={item.href}
        aria-current={item.current ? "page" : undefined}
        className={
          item.current
            ? "flex min-h-11 items-center gap-3 rounded-sm bg-accent-soft px-3 text-sm font-medium text-accent"
            : "flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm text-ink-2 hover:bg-surface-sunken hover:text-ink"
        }
      >
        <span aria-hidden="true">{item.icon}</span>
        {item.label}
      </a>
    ))}
  </nav>
);

export const Overview: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Drawer title="Navigation" trigger={<Button variant="secondary">Ouvrir le tiroir</Button>}>
        {navigation}
      </Drawer>
      <Drawer
        side="left"
        width="sm"
        title="Filtres"
        description="Service du soir"
        trigger={<Button variant="ghost">Tiroir de gauche</Button>}
      >
        <p className="text-sm text-ink-2">
          Utilisez ce côté pour les filtres secondaires sur grand écran.
        </p>
      </Drawer>
    </div>
  ),
};

export const Ouvert: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <Drawer defaultOpen title="Navigation" description="Maison Orme · service du soir">
      {navigation}
    </Drawer>
  ),
};
