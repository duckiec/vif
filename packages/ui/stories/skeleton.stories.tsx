import type { Meta, StoryObj } from "@storybook/react-vite";
import { Skeleton } from "../src/components/skeleton.js";

const meta = {
  title: "Feedback/Skeleton",
  parameters: {
    docs: {
      description: {
        component:
          "Placeholder qui préserve la mise en page : surface-sunken, rayon correspondant, scintillement de 1,4 s en transformation seulement et barre statique en mouvement réduit.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-2xl flex-col gap-10">
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Carte de réservation</h2>
        <div className="flex items-center gap-4 rounded-lg border border-line bg-surface p-4">
          <Skeleton variant="circle" width={48} height={48} />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton variant="title" width="45%" />
            <Skeleton variant="text" lines={2} />
          </div>
          <Skeleton variant="rect" width={72} height={32} />
        </div>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Liste de tables</h2>
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex items-center gap-3">
              <Skeleton variant="circle" width={32} height={32} />
              <Skeleton variant="text" width={index % 2 === 0 ? "55%" : "40%"} />
            </div>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-ink-2">Statique (mouvement réduit)</h2>
        <div className="flex flex-col gap-2">
          <Skeleton variant="title" animated={false} width="50%" />
          <Skeleton variant="text" animated={false} lines={3} />
        </div>
      </section>
    </div>
  ),
};
