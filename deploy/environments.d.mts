export interface DeployEnvironment {
  name: string;
  region: string;
  apiApp?: string;
  webApp?: string;
  apiUrl?: string;
  webUrl?: string;
  apiConfig: string;
  webConfig: string;
  local?: { apiPort: number; webPort: number };
}

export declare const environments: Record<"preview" | "staging" | "production", DeployEnvironment>;
export declare const requiredStatusChecks: string[];
export declare function previewApps(prNumber: number | string): {
  apiApp: string;
  webApp: string;
  apiUrl: string;
  webUrl: string;
};
