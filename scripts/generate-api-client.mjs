import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * STEP-042 generated API client (`pnpm api:generate`).
 *
 * Reads docs/openapi.json and generates packages/api-client/src/index.ts with
 * operation metadata, a fetch-based VifApiClient, and one typed method per
 * OpenAPI operation. Output is deterministic (sorted paths + methods).
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const specPath = join(root, "docs/openapi.json");
const outputPath = join(root, "packages/api-client/src/index.ts");

let spec;
try {
  spec = JSON.parse(readFileSync(specPath, "utf8"));
} catch (error) {
  console.error(
    `[api-client] could not read docs/openapi.json (${error instanceof Error ? error.message : String(error)}). Run pnpm openapi:generate first.`,
  );
  process.exit(2);
}

const METHODS = ["get", "post", "put", "patch", "delete", "options", "head"];

function pascalCase(value) {
  return value
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function methodName(method, path) {
  const segments = path
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      const match = /^\{(.+)\}$/.exec(segment);
      return match ? `By${pascalCase(match[1])}` : pascalCase(segment);
    })
    .join("");
  const name = `${method.toLowerCase()}${segments || "Root"}`;
  return /^[0-9]/.test(name) ? `op${name}` : name;
}

function pathParams(path) {
  return [...path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
}

const operations = [];
const usedNames = new Set();
for (const path of Object.keys(spec.paths ?? {}).sort()) {
  const pathItem = spec.paths[path] ?? {};
  for (const method of METHODS) {
    const operation = pathItem[method];
    if (!operation) {
      continue;
    }
    let name = methodName(method, path);
    let suffix = 2;
    while (usedNames.has(name)) {
      name = `${methodName(method, path)}${suffix}`;
      suffix += 1;
    }
    usedNames.add(name);
    operations.push({
      name,
      method: method.toUpperCase(),
      path,
      operationId: operation.operationId ?? null,
      summary: operation.summary ?? "",
      tags: Array.isArray(operation.tags) ? operation.tags : [],
      pathParams: pathParams(path),
    });
  }
}

const metadataLines = operations.map(
  (operation) =>
    `  { name: ${JSON.stringify(operation.name)}, method: ${JSON.stringify(operation.method)}, path: ${JSON.stringify(operation.path)}, operationId: ${JSON.stringify(operation.operationId)}, summary: ${JSON.stringify(operation.summary)}, tags: ${JSON.stringify(operation.tags)} },`,
);

const methodLines = operations.map((operation) => {
  const paramEntries = operation.pathParams
    .map((param) => `${JSON.stringify(param)}: string`)
    .join("; ");
  if (operation.pathParams.length > 0) {
    return `  ${operation.name}(options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { ${paramEntries} } }): Promise<VifApiResponse> {
    return this.request(${JSON.stringify(operation.method)}, ${JSON.stringify(operation.path)}, options);
  }`;
  }
  return `  ${operation.name}(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request(${JSON.stringify(operation.method)}, ${JSON.stringify(operation.path)}, options);
  }`;
});

const source = `/**
 * AUTO-GENERATED from docs/openapi.json by scripts/generate-api-client.mjs.
 * Do not edit by hand; run \`pnpm api:generate\` after changing API routes.
 */

export const API_CLIENT_SOURCE = "docs/openapi.json" as const;
export const API_CLIENT_SPEC_VERSION = ${JSON.stringify(spec.openapi ?? "3.0.0")} as const;

export interface VifApiOperation {
  readonly name: string;
  readonly method: string;
  readonly path: string;
  readonly operationId: string | null;
  readonly summary: string;
  readonly tags: readonly string[];
}

export const VIF_API_OPERATIONS: readonly VifApiOperation[] = [
${metadataLines.join("\n")}
] as const;

export type VifApiQueryValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<string | number | boolean>;

export interface VifApiRequestOptions {
  pathParams?: Record<string, string | number>;
  query?: Record<string, VifApiQueryValue>;
  body?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface VifApiClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  token?: string | null;
  headers?: Record<string, string>;
}

export interface VifApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  headers: Headers;
  data: T | null;
  text: string;
  response: Response;
}

export class VifApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly body: unknown;

  constructor(options: { status: number; code: string | null; body: unknown; message: string }) {
    super(options.message);
    this.name = "VifApiError";
    this.status = options.status;
    this.code = options.code;
    this.body = options.body;
  }
}

export function buildVifApiUrl(
  baseUrl: string,
  path: string,
  options: Pick<VifApiRequestOptions, "pathParams" | "query"> = {},
): string {
  const base = baseUrl.replace(/\\/+$/, "");
  const resolvedPath = path.replace(/\\{([^}]+)\\}/g, (_match, name: string) => {
    const value = options.pathParams?.[name];
    if (value === undefined || value === null || String(value).length === 0) {
      throw new Error(\`Missing path parameter: \${name}\`);
    }
    return encodeURIComponent(String(value));
  });
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === null) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        params.append(key, String(entry));
      }
    } else {
      params.set(key, String(value));
    }
  }
  const queryString = params.toString();
  return \`\${base}\${resolvedPath}\${queryString.length > 0 ? \`?\${queryString}\` : ""}\`;
}

export class VifApiClient {
  readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly token: string | null;
  private readonly headers: Record<string, string>;

  constructor(options: VifApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "http://127.0.0.1:3001").replace(/\\/+$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.token = options.token ?? null;
    this.headers = options.headers ?? {};
  }

  async request<T = unknown>(
    method: string,
    path: string,
    options: VifApiRequestOptions = {},
  ): Promise<VifApiResponse<T>> {
    const url = buildVifApiUrl(this.baseUrl, path, options);
    const headers: Record<string, string> = {
      accept: "application/json",
      ...this.headers,
      ...(options.headers ?? {}),
    };
    const token = options.token ?? this.token;
    if (token) {
      headers.authorization = \`Bearer \${token}\`;
    }
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
    }
    const response = await this.fetchImpl(url, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    const text = await response.text();
    let data: T | null = null;
    if (text.length > 0) {
      try {
        data = JSON.parse(text) as T;
      } catch {
        data = null;
      }
    }
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      data,
      text,
      response,
    };
  }

  async requestOrThrow<T = unknown>(
    method: string,
    path: string,
    options: VifApiRequestOptions = {},
  ): Promise<VifApiResponse<T>> {
    const result = await this.request<T>(method, path, options);
    if (!result.ok) {
      const body = result.data;
      const code =
        body && typeof body === "object" && "code" in body && typeof body.code === "string"
          ? body.code
          : null;
      throw new VifApiError({
        status: result.status,
        code,
        body,
        message: \`Vif API \${method} \${path} failed with \${result.status}\`,
      });
    }
    return result;
  }

${methodLines.join("\n\n")}
}

export function createVifApiClient(options: VifApiClientOptions = {}): VifApiClient {
  return new VifApiClient(options);
}
`;

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, source, "utf8");
console.log(
  JSON.stringify(
    {
      scenario: "api-client-generate",
      output: "packages/api-client/src/index.ts",
      operations: operations.length,
      paths: new Set(operations.map((operation) => operation.path)).size,
    },
    null,
    2,
  ),
);
