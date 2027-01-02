import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { API_CONFIG } from "../config/config.module.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import type { Actor, AuthenticatedRequest } from "./auth.types.js";
import { readSessionCookie } from "./cookies.js";
import { SessionService } from "./session.service.js";

export function bearerToken(authorization: string | undefined): string | undefined {
  if (!authorization) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match?.[1]?.trim() || undefined;
}

/**
 * Authenticates every protected request from `Authorization: Bearer` or the
 * HTTP-only session cookie and rehydrates the actor (and roles) from Postgres.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token =
      bearerToken(request.headers.authorization) ??
      readSessionCookie(request.headers.cookie, this.config.auth.cookieName);
    if (!token) {
      throw new ProblemException("unauthorized", { detail: "Authentication is required." });
    }
    const actor = await this.sessions.resolveActor(token);
    if (!actor) {
      throw new ProblemException("unauthorized", {
        detail: "Your session is invalid or has expired.",
      });
    }
    request.actor = actor;
    return true;
  }
}

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Actor => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.actor) {
      throw new ProblemException("unauthorized", { detail: "Authentication is required." });
    }
    return request.actor;
  },
);
