import type { Meta, StoryObj } from "@storybook/react-vite";
import { NotebookPen, Utensils } from "lucide-react";
import { Combobox } from "../src/components/combobox.js";

const meta = {
  title: "Forms/Combobox",
  parameters: {
    docs: {
      description: {
        component:
          "Combobox filtrable avec liste groupée, aria-activedescendant, flèches, Home/End, Entrée et Échap. Le filtre local ignore les accents.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const guests = [
  {
    value: "camille",
    label: "Camille Tremblay",
    description: "3 visites · VIP",
    group: "Invités",
    icon: <NotebookPen className="size-icon-md" />,
  },
  {
    value: "luc",
    label: "Luc Bergeron",
    description: "Dernière visite le 12 nov.",
    group: "Invités",
    icon: <NotebookPen className="size-icon-md" />,
  },
  {
    value: "sofia",
    label: "Sofia Nguyen",
    description: "Allergie : crustacés",
    group: "Invités",
    icon: <NotebookPen className="size-icon-md" />,
  },
  {
    value: "tartare",
    label: "Tartare de bœuf",
    description: "Entrée · 19,00 $",
    group: "Menu",
    icon: <Utensils className="size-icon-md" />,
  },
  {
    value: "huitres",
    label: "Huîtres de l'Île",
    description: "Entrée · 24,00 $",
    group: "Menu",
    icon: <Utensils className="size-icon-md" />,
  },
  {
    value: "saumon",
    label: "Saumon mi-cuit",
    description: "Plat · 34,00 $",
    group: "Menu",
    icon: <Utensils className="size-icon-md" />,
  },
];

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-md flex-col gap-6">
      <Combobox
        label="Rechercher un invité ou un plat"
        options={guests}
        placeholder="Rechercher un plat, un invité…"
        defaultValue="camille"
        hint="Tapez pour filtrer. Les accents sont ignorés."
      />
      <Combobox
        label="Table"
        options={[
          { value: "d04", label: "D04", description: "4 places" },
          { value: "d05", label: "D05", description: "2 places" },
          { value: "t02", label: "T02", description: "6 places" },
        ]}
        placeholder="Choisir une table…"
        comboboxSize="md"
      />
      <Combobox
        label="Recherche asynchrone"
        options={[]}
        filterLocally={false}
        loading
        placeholder="Recherche en cours…"
        hint="Un indicateur de chargement remplace le chevron."
      />
      <Combobox label="Invité" options={guests} placeholder="Indisponible" disabled />
    </div>
  ),
};
