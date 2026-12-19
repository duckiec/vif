import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarPlus, Clock, Grid2X2, Search, Settings, Users, Utensils } from "lucide-react";
import { Button } from "../src/components/button.js";
import { type CommandItem, CommandPalette } from "../src/components/command-palette.js";

const meta = {
  title: "Navigation/CommandPalette",
  parameters: {
    docs: {
      description: {
        component:
          "Palette de commandes web : 560 px, 15 vh du haut, résultats groupés à 8 par groupe, recherche floue insensible aux accents, récents d'abord, flèches/Entrée/Échap et actions verrouillées visibles mais non exécutables.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const items: CommandItem[] = [
  {
    id: "new-reservation",
    label: "Nouvelle réservation",
    group: "Actions",
    icon: <CalendarPlus className="size-icon-md" strokeWidth={1.75} />,
    shortcut: "R",
    keywords: ["créer", "ajouter", "réservation"],
    onSelect: () => undefined,
  },
  {
    id: "install-guest",
    label: "Installer un invité",
    group: "Actions",
    icon: <Users className="size-icon-md" strokeWidth={1.75} />,
    keywords: ["table", "arrivée", "placer"],
    onSelect: () => undefined,
  },
  {
    id: "open-floor",
    label: "Ouvrir le plan de salle",
    group: "Navigation",
    icon: <Grid2X2 className="size-icon-md" strokeWidth={1.75} />,
    shortcut: "G",
    onSelect: () => undefined,
  },
  {
    id: "open-menu",
    label: "Consulter la carte",
    group: "Navigation",
    icon: <Utensils className="size-icon-md" strokeWidth={1.75} />,
    keywords: ["menu", "plats", "prix"],
    onSelect: () => undefined,
  },
  {
    id: "search-guest",
    label: "Rechercher un invité",
    group: "Recherche",
    description: "Par nom, courriel ou téléphone",
    icon: <Search className="size-icon-md" strokeWidth={1.75} />,
    keywords: ["client", "invité", "téléphone"],
    onSelect: () => undefined,
  },
  {
    id: "waitlist",
    label: "Voir la file d'attente",
    group: "Recherche",
    description: "3 groupes en attente",
    icon: <Clock className="size-icon-md" strokeWidth={1.75} />,
    onSelect: () => undefined,
  },
  {
    id: "settings",
    label: "Réglages du service",
    group: "Administration",
    icon: <Settings className="size-icon-md" strokeWidth={1.75} />,
    locked: true,
    onSelect: () => undefined,
  },
];

export const Overview: Story = {
  render: () => (
    <CommandPalette
      items={items}
      trigger={<Button variant="secondary">Ouvrir la palette · ⌘K</Button>}
      recentIds={["new-reservation", "open-floor"]}
    />
  ),
};

export const Ouvert: Story = {
  tags: ["visual", "!autodocs"],
  render: () => (
    <CommandPalette
      defaultOpen
      items={items}
      recentIds={["new-reservation", "open-floor"]}
      maxPerGroup={4}
    />
  ),
};
