import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Logger } from "pino";
import { ZodError, type ZodType } from "zod";

/**
 * Error codes from PLAN.md §5.4 plus auth-specific additions that were added
 * additively in STEP-005 (locked account, expired/used invite).
 */
export type ProblemCode =
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "integration_error"
  | "payment_declined"
  | "fiscal_error"
  | "sync_conflict"
  | "internal"
  | "account_locked"
  | "invite_used"
  | "invite_expired";

export interface ProblemFieldError {
  field: string;
  code: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  traceId?: string;
  code: ProblemCode;
  errors?: ReadonlyArray<ProblemFieldError>;
}

const defaultTitles: Record<ProblemCode, string> = {
  validation: "Validation failed",
  unauthorized: "Unauthorized",
  forbidden: "Forbidden",
  not_found: "Not found",
  conflict: "Conflict",
  rate_limited: "Too many requests",
  integration_error: "Integration error",
  payment_declined: "Payment declined",
  fiscal_error: "Fiscal error",
  sync_conflict: "Sync conflict",
  internal: "Internal server error",
  account_locked: "Account temporarily locked",
  invite_used: "Invitation already used",
  invite_expired: "Invitation expired",
};

const defaultStatuses: Record<ProblemCode, number> = {
  validation: 422,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  integration_error: 502,
  payment_declined: 402,
  fiscal_error: 502,
  sync_conflict: 409,
  internal: 500,
  account_locked: 423,
  invite_used: 410,
  invite_expired: 410,
};

export interface ProblemInit {
  status?: number;
  title?: string;
  detail: string;
  errors?: ReadonlyArray<ProblemFieldError>;
  headers?: Record<string, string>;
}

/** RFC 7807 problem+json exception carrying a Vif error code. */
export class ProblemException extends HttpException {
  readonly code: ProblemCode;
  readonly detail: string;
  readonly errors?: ReadonlyArray<ProblemFieldError>;
  readonly headers?: Record<string, string>;

  constructor(code: ProblemCode, init: ProblemInit) {
    const status = init.status ?? defaultStatuses[code];
    super(
      {
        code,
        status,
        title: init.title ?? defaultTitles[code],
        detail: init.detail,
        ...(init.errors ? { errors: init.errors } : {}),
      },
      status,
    );
    this.code = code;
    this.detail = init.detail;
    if (init.errors) {
      this.errors = init.errors;
    }
    if (init.headers) {
      this.headers = init.headers;
    }
  }
}

export function validationProblem(error: ZodError): ProblemException {
  const errors: ProblemFieldError[] = error.issues.map((issue) => ({
    field: issue.path.join("."),
    code: issue.code,
    message: issue.message,
  }));
  return new ProblemException("validation", {
    detail: "One or more fields are invalid.",
    errors,
  });
}

/** Parses untrusted input with a Zod whitelist schema; failures become 422 problems. */
export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw validationProblem(result.error);
  }
  return result.data;
}

const knownHttpCodes: Record<number, ProblemCode> = {
  400: "validation",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  410: "not_found",
  422: "validation",
  423: "account_locked",
  429: "rate_limited",
};

export function problemType(code: ProblemCode): string {
  return `https://vif.app/errors/${code}`;
}

/**
 * Global exception filter: turns every error into an RFC 7807
 * `application/problem+json` body with the RFC 9457 `code` member, a trace id,
 * and no stack traces or internals.
 */
export interface ProblemErrorContext {
  traceId: string;
  code: ProblemCode;
  status: number;
  method: string;
  path: string;
  tenantId?: string;
  userId?: string;
}

export interface ProblemFilterDeps {
  logger?: Logger;
  reportError?: (error: unknown, context: ProblemErrorContext) => void;
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly deps: ProblemFilterDeps = {}) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const traced = request as {
      vifTrace?: { traceId?: string };
      actor?: { tenantId: string; userId: string };
    };
    const headerTraceId =
      typeof request.headers["x-trace-id"] === "string" ? request.headers["x-trace-id"] : undefined;
    const traceId = traced.vifTrace?.traceId ?? headerTraceId ?? request.id;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ProblemCode = "internal";
    let title = defaultTitles.internal;
    let detail = "An unexpected error occurred.";
    let errors: ReadonlyArray<ProblemFieldError> | undefined;
    let headers: Record<string, string> | undefined;

    if (exception instanceof ProblemException) {
      status = exception.getStatus();
      code = exception.code;
      title = defaultTitles[code];
      detail = exception.detail;
      errors = exception.errors;
      headers = exception.headers;
    } else if (exception instanceof ZodError) {
      status = 422;
      code = "validation";
      title = defaultTitles.validation;
      detail = "One or more fields are invalid.";
      errors = exception.issues.map((issue) => ({
        field: issue.path.join("."),
        code: issue.code,
        message: issue.message,
      }));
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = knownHttpCodes[status] ?? (status >= 500 ? "internal" : "validation");
      title = defaultTitles[code];
      const response = exception.getResponse();
      const message =
        typeof response === "string"
          ? response
          : typeof response === "object" && response !== null && "message" in response
            ? String((response as { message: unknown }).message)
            : detail;
      detail = status >= 500 ? "An unexpected error occurred." : message;
    }

    const problem: ProblemDetails = {
      type: problemType(code),
      title,
      status,
      detail,
      instance: request.url,
      traceId,
      code,
      ...(errors ? { errors } : {}),
    };

    if (status >= 500) {
      const actor = traced.actor;
      this.deps.logger?.error(
        {
          trace_id: traceId,
          code,
          status,
          method: request.method,
          path: request.url,
          tenant_id: actor?.tenantId ?? null,
          user_id: actor?.userId ?? null,
          err: exception,
        },
        "request.failed",
      );
      this.deps.reportError?.(exception, {
        traceId,
        code,
        status,
        method: request.method,
        path: request.url,
        ...(actor ? { tenantId: actor.tenantId, userId: actor.userId } : {}),
      });
    }

    reply.header("content-type", "application/problem+json; charset=utf-8");
    reply.header("x-trace-id", traceId);
    if (headers) {
      for (const [name, value] of Object.entries(headers)) {
        reply.header(name, value);
      }
    }
    reply.status(status).send(problem);
  }
}
