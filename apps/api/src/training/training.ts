import { z } from "zod";

export const trainingResetSchema = z.object({}).strict();

export type TrainingResetInput = z.infer<typeof trainingResetSchema>;

export interface TrainingStepDto {
  id: string;
  surface: "host" | "server" | "kds";
  minutes: number;
}

export interface TrainingDemoSummaryDto {
  serviceDate: string;
  reservations: number;
  waitlistWaiting: number;
  waitlistTotal: number;
  openSessions: number;
  openTables: string[];
  openChecks: number;
  orderItems: number;
  kdsTickets: number;
  tables: number;
  menuItems: number;
}

export interface TrainingStatusDto {
  venueId: string;
  venueName: string;
  timezone: string;
  isTraining: boolean;
  canReset: boolean;
  steps: TrainingStepDto[];
  totalMinutes: number;
  budgetMinutes: number;
  demo: TrainingDemoSummaryDto | null;
  serverTime: string;
}

export interface TrainingResetResultDto extends TrainingStatusDto {
  resetAt: string;
  serviceDate: string;
  summary: {
    reservations: number;
    waitlist: number;
    openSessions: number;
    openTables: string[];
    openChecks: number;
    orderItems: number;
    kdsTickets: number;
  };
}
