import type { DependencyCheck } from "../common.js";

export interface HealthReport {
  status: "ok" | "degraded";
  service: "vif-api";
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    database: DependencyCheck;
    redis: DependencyCheck;
  };
}

export interface LivenessReport {
  status: "ok";
  service: "vif-api";
  timestamp: string;
  uptimeSeconds: number;
}
