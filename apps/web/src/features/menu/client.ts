import type { MenuValidationIssue } from "./types";

export interface MenuApiFieldError {
  field?: string;
  code?: string;
  message?: string;
}

export interface MenuApiProblem {
  code?: string;
  detail?: string;
  errors?: MenuApiFieldError[];
}

export class MenuRequestError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detail: string | null;
  readonly errors: MenuApiFieldError[];

  constructor(status: number, problem: MenuApiProblem) {
    super(problem.detail ?? problem.code ?? "menu_request_failed");
    this.name = "MenuRequestError";
    this.status = status;
    this.code = typeof problem.code === "string" ? problem.code : null;
    this.detail = typeof problem.detail === "string" ? problem.detail : null;
    this.errors = Array.isArray(problem.errors) ? problem.errors : [];
  }
}

export async function menuJson<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new MenuRequestError(0, { code: "network", detail: "Network request failed." });
  }
  if (!response.ok) {
    let problem: MenuApiProblem = {};
    try {
      problem = (await response.json()) as MenuApiProblem;
    } catch {
      problem = {};
    }
    throw new MenuRequestError(response.status, problem);
  }
  return (await response.json()) as T;
}

/** Converts API field errors into the local validation issue shape for field links. */
export function issuesFromApiError(error: MenuRequestError): MenuValidationIssue[] {
  const issues: MenuValidationIssue[] = [];
  for (const entry of error.errors) {
    const field = entry.field ?? "categories";
    const match = /^items\[([^\]]+)\]/.exec(field);
    const categoryMatch = /^categories\[([^\]]+)\]/.exec(field);
    issues.push({
      field,
      code: entry.code ?? "unknown",
      message: entry.message ?? "",
      ...(match?.[1] ? { itemId: match[1] } : {}),
      ...(categoryMatch?.[1] ? { categoryId: categoryMatch[1] } : {}),
    });
  }
  if (issues.length === 0) {
    issues.push({
      field: "categories",
      code: error.code ?? "unknown",
      message: error.detail ?? "",
    });
  }
  return issues;
}
