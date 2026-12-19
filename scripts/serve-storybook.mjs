import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const root = resolve("packages/ui/storybook-static");
const port = Number(process.env.VIF_STORYBOOK_PORT ?? 6007);
const host = process.env.VIF_STORYBOOK_HOST ?? "127.0.0.1";

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".woff2", "font/woff2"],
  [".woff", "font/woff"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".map", "application/json; charset=utf-8"],
]);

if (!existsSync(join(root, "index.html"))) {
  console.error(
    `Storybook static build missing at ${root}. Run "pnpm --filter @vif/ui build-storybook" first.`,
  );
  process.exit(1);
}

function resolveFile(pathname) {
  const decoded = decodeURIComponent(pathname);
  const filePath = normalize(resolve(root, `.${decoded}`));
  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
    return undefined;
  }
  if (existsSync(filePath) && statSync(filePath).isFile()) {
    return filePath;
  }
  return undefined;
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? host}`);
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = resolveFile(pathname);

  if (!filePath) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "content-type": contentTypes.get(extname(filePath)) ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(filePath).pipe(response);
});

server.listen(port, host, () => {
  console.log(`Storybook static server listening on http://${host}:${port}`);
});
