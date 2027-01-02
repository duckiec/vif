import type { OpenApiDocument } from "./openapi.service.js";

const METHOD_ORDER = ["get", "post", "put", "patch", "delete", "options", "head"] as const;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Renders a small self-contained HTML API reference from the OpenAPI document. */
export function renderOpenApiDocsHtml(document: OpenApiDocument): string {
  const info = (document.info ?? {}) as Record<string, unknown>;
  const paths = (document.paths ?? {}) as Record<string, Record<string, unknown>>;
  const rows: string[] = [];
  for (const path of Object.keys(paths).sort()) {
    const operations = paths[path] ?? {};
    for (const method of METHOD_ORDER) {
      const operation = operations[method] as Record<string, unknown> | undefined;
      if (!operation) {
        continue;
      }
      const tags = Array.isArray(operation.tags) ? operation.tags.join(", ") : "";
      const summary = operation.summary ?? operation.operationId ?? "";
      rows.push(
        `<tr><td><code>${escapeHtml(method.toUpperCase())}</code></td><td><code>${escapeHtml(path)}</code></td><td>${escapeHtml(summary)}</td><td>${escapeHtml(tags)}</td></tr>`,
      );
    }
  }
  const title = escapeHtml(info.title ?? "Vif API");
  const version = escapeHtml(info.version ?? "");
  const description = escapeHtml(info.description ?? "");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} reference</title>
</head>
<body>
<main>
<h1>${title} <small>v${version}</small></h1>
<p>${description}</p>
<p>
<a href="/openapi.json">OpenAPI JSON</a> ·
<a href="/v1/meta">Runtime metadata</a> ·
<a href="/healthz">Liveness</a> ·
<a href="/readyz">Readiness</a>
</p>
<h2>Endpoints (${rows.length})</h2>
<table border="1" cellpadding="6" cellspacing="0">
<thead><tr><th>Method</th><th>Path</th><th>Operation</th><th>Tags</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>
</main>
</body>
</html>
`;
}
