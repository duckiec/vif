import { Inject, Injectable } from "@nestjs/common";
import { API_CONFIG } from "../config/config.module.js";
import type { ApiConfig } from "../env.js";

export const VIF_API_VERSION = "0.1.0";
export const VIF_API_CONTRACT_VERSION = "v1";

export interface VifMeta {
  name: "vif-api";
  version: string;
  apiVersion: string;
  release: string;
  environment: string;
  capabilities: {
    auth: { password: true; mfa: true; sessionCookie: true };
    health: { health: string; liveness: string; readiness: string };
    realtime: { transport: "socket.io"; path: string };
    features: {
      publicBooking: boolean;
      qrMenu: boolean;
      observability: { status: boolean; support: boolean };
      trainingMode: boolean;
    };
    adapters: {
      pos: string;
      payments: string;
      sms: string;
      email: string;
      storage: string;
    };
  };
  publicUrls: {
    web: string;
    api: string;
    kds: string;
  };
  docs: {
    openapi: string;
    reference: string;
    health: string;
    liveness: string;
    readiness: string;
  };
}

@Injectable()
export class MetaService {
  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  getMeta(): VifMeta {
    return {
      name: "vif-api",
      version: VIF_API_VERSION,
      apiVersion: VIF_API_CONTRACT_VERSION,
      release: this.config.observability.release,
      environment: this.config.observability.environment,
      capabilities: {
        auth: { password: true, mfa: true, sessionCookie: true },
        health: { health: "/health", liveness: "/healthz", readiness: "/readyz" },
        realtime: { transport: "socket.io", path: "/socket.io" },
        features: {
          publicBooking: true,
          qrMenu: true,
          observability: { status: true, support: true },
          trainingMode: true,
        },
        adapters: {
          pos: this.config.integrations.posDriver,
          payments: this.config.integrations.paymentDriver,
          sms: this.config.notifications.smsDriver,
          email: this.config.notifications.mailDriver,
          storage: this.config.storage.driver,
        },
      },
      publicUrls: {
        web: this.config.runtime.publicWebUrl,
        api: this.config.runtime.publicApiUrl,
        kds: this.config.runtime.publicKdsUrl,
      },
      docs: {
        openapi: "/openapi.json",
        reference: "/docs",
        health: "/health",
        liveness: "/healthz",
        readiness: "/readyz",
      },
    };
  }
}
