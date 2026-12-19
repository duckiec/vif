import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "../src/components/badge.js";
import { Button } from "../src/components/button.js";

const meta = {
  title: "Fondations/Tokens",
  parameters: {
    docs: {
      description: {
        component:
          "Les primitives de Service Clair : surfaces chaudes, accent braise unique, encre et filets, typographie Geist, contrôles, rayons, élévations et mouvement. Basculez le thème dans la barre d'outils pour vérifier le clair, le sombre et le mode Pass.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const surfaces = [
  { token: "bg-canvas", label: "Canvas", className: "bg-canvas" },
  { token: "bg-canvas-deep", label: "Canvas profond", className: "bg-canvas-deep" },
  { token: "bg-surface", label: "Surface", className: "bg-surface" },
  { token: "bg-surface-raised", label: "Surface surélevée", className: "bg-surface-raised" },
  { token: "bg-surface-sunken", label: "Surface creuse", className: "bg-surface-sunken" },
  { token: "bg-scrim", label: "Voile", className: "bg-scrim" },
];

const voice = [
  { token: "bg-ink", label: "Encre", className: "bg-ink" },
  { token: "bg-ink-2", label: "Encre 2", className: "bg-ink-2" },
  { token: "bg-ink-3", label: "Encre 3", className: "bg-ink-3" },
  { token: "bg-line", label: "Filet", className: "bg-line" },
  { token: "bg-line-strong", label: "Filet fort", className: "bg-line-strong" },
  { token: "bg-accent", label: "Braise", className: "bg-accent" },
  { token: "bg-accent-soft", label: "Braise douce", className: "bg-accent-soft" },
];

const states = [
  { token: "bg-moss", label: "Mousse", className: "bg-moss" },
  { token: "bg-moss-soft", label: "Mousse douce", className: "bg-moss-soft" },
  { token: "bg-amber", label: "Ambre", className: "bg-amber" },
  { token: "bg-amber-soft", label: "Ambre doux", className: "bg-amber-soft" },
  { token: "bg-indigo", label: "Indigo", className: "bg-indigo" },
  { token: "bg-indigo-soft", label: "Indigo doux", className: "bg-indigo-soft" },
  { token: "bg-violet", label: "Violet", className: "bg-violet" },
  { token: "bg-violet-soft", label: "Violet doux", className: "bg-violet-soft" },
  { token: "bg-red", label: "Rouge", className: "bg-red" },
  { token: "bg-red-soft", label: "Rouge doux", className: "bg-red-soft" },
  { token: "bg-stone", label: "Pierre", className: "bg-stone" },
  { token: "bg-stone-soft", label: "Pierre douce", className: "bg-stone-soft" },
];

const typeScale = [
  { token: "text-5xl", label: "5xl · 64", sample: "Maison Orme", weight: "font-semibold" },
  { token: "text-4xl", label: "4xl · 48", sample: "Service du soir", weight: "font-semibold" },
  { token: "text-3xl", label: "3xl · 36", sample: "Réservations", weight: "font-semibold" },
  {
    token: "text-2xl",
    label: "2xl · 28",
    sample: "Camille Tremblay · 4 couverts",
    weight: "font-semibold",
  },
  { token: "text-xl", label: "xl · 22", sample: "Table D04 · terrasse", weight: "font-medium" },
  {
    token: "text-lg",
    label: "lg · 18",
    sample: "Ajouter une note au service",
    weight: "font-medium",
  },
  {
    token: "text-md",
    label: "md · 16",
    sample: "Le terminal est prêt à encaisser.",
    weight: "font-normal",
  },
  {
    token: "text-base",
    label: "base · 15",
    sample: "Toutes les tables de la section sont occupées.",
    weight: "font-normal",
  },
  {
    token: "text-sm",
    label: "sm · 13",
    sample: "Dernière synchronisation il y a 12 secondes.",
    weight: "font-normal",
  },
  {
    token: "text-xs",
    label: "xs · 12",
    sample: "Service du soir · mardi 15 décembre",
    weight: "font-normal",
  },
  { token: "text-2xs", label: "2xs · 11", sample: "ALLERGÈNE · CRUSTACÉS", weight: "font-medium" },
];

const radii = [
  { label: "xs · 4", className: "rounded-xs" },
  { label: "sm · 8", className: "rounded-sm" },
  { label: "md · 10", className: "rounded-md" },
  { label: "lg · 14", className: "rounded-lg" },
  { label: "xl · 18", className: "rounded-xl" },
  { label: "2xl · 24", className: "rounded-2xl" },
];

const elevations = [
  { label: "elev-1 · popover", className: "shadow-1" },
  { label: "elev-2 · flottant", className: "shadow-2" },
  { label: "elev-3 · dialogue", className: "shadow-3" },
];

const controls = [
  { label: "sm · 36", className: "h-control-sm" },
  { label: "web · 40", className: "h-control-web" },
  { label: "md · 44", className: "h-control-md" },
  { label: "lg · 52", className: "h-control-lg" },
  { label: "xl · 56", className: "h-control-xl" },
];

function Swatch({ token, label, className }: { token: string; label: string; className: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`size-11 shrink-0 rounded-md border border-line ${className}`} />
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        <code className="text-2xs text-ink-2">{token}</code>
      </div>
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      </div>
      {children}
    </section>
  );
}

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-4xl flex-col gap-8">
      <header>
        <p className="text-xs font-medium uppercase tracking-wide text-accent">Service Clair</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-tight text-ink">Fondations Vif</h1>
        <p className="mt-2 max-w-2xl text-base text-ink-2">
          Surfaces chaudes, filets d'un pixel, un seul accent braise. Les captures visuelles
          couvrent les thèmes clair et sombre ; le mode Pass reste un thème de terrain à part.
        </p>
      </header>

      <Section
        title="Surfaces"
        description="Le canvas se distingue des surfaces posées; la profondeur vient du ton, pas de l'ombre."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {surfaces.map((item) => (
            <Swatch key={item.token} {...item} />
          ))}
        </div>
      </Section>

      <Section
        title="Encre, filets et accent"
        description="Un seul accent braise par écran. Les filets remplacent les boîtes; l'encre 3 reste décorative."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {voice.map((item) => (
            <Swatch key={item.token} {...item} />
          ))}
        </div>
      </Section>

      <Section
        title="États sémantiques"
        description="Mousse, ambre, indigo, violet, rouge et pierre : chaque teinte est toujours accompagnée d'une icône ou d'un texte."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {states.map((item) => (
            <Swatch key={item.token} {...item} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="moss" icon={<Check className="size-icon-sm" />}>
            Confirmée
          </Badge>
          <Badge tone="amber" icon={<Minus className="size-icon-sm" />}>
            En attente
          </Badge>
          <Badge tone="red" icon={<Minus className="size-icon-sm" />}>
            Conflit
          </Badge>
          <Badge variant="allergen">Crustacés</Badge>
          <Badge variant="tag">VIP</Badge>
          <Badge variant="count">8</Badge>
        </div>
      </Section>

      <Section
        title="Typographie"
        description="Geist variable, échelle 11–64 px. Les chiffres tabulaires sont obligatoires pour les prix, couverts, minutes et pourcentages."
      >
        <div className="flex flex-col gap-5">
          {typeScale.map((item) => (
            <div
              key={item.token}
              className="flex flex-col gap-1 border-b border-line pb-4 last:border-0"
            >
              <div className="flex items-baseline justify-between gap-4">
                <code className="text-2xs text-ink-2">{item.token}</code>
                <span className="text-2xs text-ink-2">{item.label}</span>
              </div>
              <p className={`${item.token} ${item.weight} text-ink`}>{item.sample}</p>
            </div>
          ))}
          <p className="vif-tabular text-md text-ink">
            19:30 · 4 couverts · 34,00 $ · 12 min · 86 %
          </p>
        </div>
      </Section>

      <Section
        title="Contrôles et cibles tactiles"
        description="36 px pour les contrôles web denses, 40 web, 44 tablette, 52 et 56 pour les actions primaires de l'hôte et du KDS."
      >
        <div className="flex flex-wrap items-end gap-4">
          {controls.map((item) => (
            <div key={item.label} className="flex flex-col items-center gap-2">
              <div className={`w-24 rounded-sm border border-line bg-surface ${item.className}`} />
              <code className="text-2xs text-ink-2">{item.label}</code>
            </div>
          ))}
          <div className="flex flex-col items-center gap-2">
            <div className="flex size-touch-primary items-center justify-center rounded-full border border-line bg-surface text-xs text-ink-2">
              56
            </div>
            <code className="text-2xs text-ink-2">touch-primary</code>
          </div>
        </div>
      </Section>

      <Section
        title="Rayons et élévation"
        description="Filet d'abord; l'ombre n'apparaît que pour les couches flottantes, menus et dialogues."
      >
        <div className="flex flex-wrap gap-6">
          {radii.map((item) => (
            <div key={item.label} className="flex flex-col items-center gap-2">
              <div className={`size-16 border border-line bg-surface-sunken ${item.className}`} />
              <code className="text-2xs text-ink-2">{item.label}</code>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-6 pt-2">
          {elevations.map((item) => (
            <div key={item.label} className="flex flex-col items-center gap-2">
              <div
                className={`size-16 rounded-lg border border-line bg-surface-raised ${item.className}`}
              />
              <code className="text-2xs text-ink-2">{item.label}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Mouvement"
        description="Uniquement opacité et transformation. Les durées et courbes viennent des jetons; prefers-reduced-motion remplace les déplacements par un fondu de 120 ms."
      >
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          {[
            ["instant", "0 ms · changement d'état immédiat"],
            ["fast", "120 ms · survol, focus, fondu de menu"],
            ["base", "180 ms · bascule, sortie de couche"],
            ["slow", "240 ms · dialogue, tiroir"],
            ["enter", "320 ms · feuille mobile"],
            ["reduced", "120 ms · fondu d'opacité (mouvement réduit)"],
          ].map(([name, description]) => (
            <div
              key={name}
              className="flex items-center justify-between gap-4 rounded-md border border-line bg-surface px-4 py-3"
            >
              <code className="text-xs text-ink">{name}</code>
              <span className="text-right text-xs text-ink-2">{description}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button>Action primaire</Button>
          <Button variant="secondary">Secondaire</Button>
          <Button variant="ghost">Fantôme</Button>
          <Button variant="danger">Destructif</Button>
          <Button variant="link">Lien</Button>
        </div>
      </Section>
    </div>
  ),
};
