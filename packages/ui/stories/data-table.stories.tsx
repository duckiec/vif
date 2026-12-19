import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarDays, CircleCheck, Clock, TriangleAlert } from "lucide-react";
import { Avatar } from "../src/components/avatar.js";
import { Badge } from "../src/components/badge.js";
import { DataTable, type DataTableColumn } from "../src/components/data-table.js";
import { StatusDot } from "../src/components/status-dot.js";

const meta = {
  title: "Data/DataTable",
  parameters: {
    docs: {
      description: {
        component:
          "Tableau de données : en-tête collant de 40 px, lignes de 44/52 px, tri, sélection multiple avec barre d'actions, visibilité des colonnes, densité et pagination par curseur. Flèches, Home/End, Entrée et Espace sont pris en charge.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

type Reservation = {
  id: string;
  guest: string;
  covers: number;
  table: string;
  time: string;
  state: "Installée" | "Confirmée" | "En attente" | "Conflit";
};

const reservations: Reservation[] = [
  {
    id: "r-2481",
    guest: "Camille Tremblay",
    covers: 4,
    table: "D04",
    time: "19:30",
    state: "Installée",
  },
  {
    id: "r-2482",
    guest: "Luc Bergeron",
    covers: 2,
    table: "D05",
    time: "19:45",
    state: "Confirmée",
  },
  {
    id: "r-2483",
    guest: "Sofia Nguyen",
    covers: 6,
    table: "T02",
    time: "20:00",
    state: "En attente",
  },
  {
    id: "r-2484",
    guest: "Élodie Côté",
    covers: 3,
    table: "D07",
    time: "20:15",
    state: "Confirmée",
  },
  {
    id: "r-2485",
    guest: "Marc-Olivier Roy",
    covers: 2,
    table: "D04",
    time: "20:30",
    state: "Conflit",
  },
  {
    id: "r-2486",
    guest: "Amina Haddad",
    covers: 5,
    table: "T01",
    time: "20:45",
    state: "Confirmée",
  },
];

const stateTone = {
  Installée: "moss",
  Confirmée: "indigo",
  "En attente": "amber",
  Conflit: "red",
} as const;

const stateIcon = {
  Installée: <CircleCheck className="size-icon-sm" strokeWidth={1.75} />,
  Confirmée: <CalendarDays className="size-icon-sm" strokeWidth={1.75} />,
  "En attente": <Clock className="size-icon-sm" strokeWidth={1.75} />,
  Conflit: <TriangleAlert className="size-icon-sm" strokeWidth={1.75} />,
} as const;

const columns: ReadonlyArray<DataTableColumn<Reservation>> = [
  {
    id: "guest",
    header: "Invité",
    accessor: "guest",
    cell: (row) => (
      <span className="flex items-center gap-2.5">
        <Avatar name={row.guest} size="sm" />
        <span className="font-medium text-ink">{row.guest}</span>
      </span>
    ),
  },
  { id: "covers", header: "Couverts", accessor: "covers", align: "right", numeric: true },
  { id: "table", header: "Table", accessor: "table", numeric: true },
  { id: "time", header: "Arrivée", accessor: "time", numeric: true },
  {
    id: "state",
    header: "Statut",
    accessor: "state",
    cell: (row) => (
      <Badge tone={stateTone[row.state]} icon={stateIcon[row.state]}>
        {row.state}
      </Badge>
    ),
  },
];

export const Overview: Story = {
  tags: ["visual"],
  render: () => (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Réservations · service du soir</h2>
          <p className="text-sm text-ink-2">Mardi 15 décembre · 24 réservations</p>
        </div>
        <StatusDot label="Synchronisé" tone="moss" />
      </div>
      <DataTable
        caption="Réservations du service du soir"
        data={reservations}
        columns={columns}
        getRowId={(row) => row.id}
        selectable
        initialSelection={{ "r-2482": true }}
        initialSorting={[{ id: "time", desc: false }]}
        onRowActivate={() => undefined}
        hasMore
        onLoadMore={() => undefined}
      />
    </div>
  ),
};

export const Vide: Story = {
  render: () => (
    <div className="max-w-4xl">
      <DataTable
        caption="Réservations du service du midi"
        data={[]}
        columns={columns}
        getRowId={(row) => row.id}
        emptyTitle="Aucune réservation pour le midi"
        emptyDescription="Les réservations du service apparaîtront ici dès qu'elles seront créées."
      />
    </div>
  ),
};

export const Chargement: Story = {
  render: () => (
    <div className="max-w-4xl">
      <DataTable
        caption="Réservations en chargement"
        data={[]}
        columns={columns}
        getRowId={(row) => row.id}
        loading
        loadingRows={4}
      />
    </div>
  ),
};
