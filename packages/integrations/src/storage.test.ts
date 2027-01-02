import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalStorageAdapter, S3StorageAdapter, StorageError } from "./storage.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("local filesystem storage adapter", () => {
  it("persists objects with atomic put/read/list/delete and blocks path traversal", async () => {
    const dir = await mkdtemp(join(tmpdir(), "vif-storage-test-"));
    tempDirs.push(dir);
    const adapter = new LocalStorageAdapter({ rootDir: dir });
    expect(adapter.driver).toBe("local");

    const put = await adapter.put("reports/2027/summary.json", '{"ok":true}', {
      contentType: "application/json",
    });
    expect(put.key).toBe("reports/2027/summary.json");
    expect(put.size).toBe(11);
    expect(put.contentType).toBe("application/json");
    expect(put.etag).toMatch(/^[a-f0-9]{64}$/);

    const bytes = await adapter.get("reports/2027/summary.json");
    expect(bytes).not.toBeNull();
    expect(Buffer.from(bytes ?? []).toString("utf8")).toBe('{"ok":true}');

    // A second adapter instance sees the same persisted object.
    const reopened = new LocalStorageAdapter(dir);
    expect(Buffer.from((await reopened.get("reports/2027/summary.json")) ?? []).toString()).toBe(
      '{"ok":true}',
    );

    await adapter.put("notes/a.txt", "first");
    await adapter.put("notes/a.txt", "second");
    expect(Buffer.from((await adapter.get("notes/a.txt")) ?? []).toString()).toBe("second");

    const all = await adapter.list();
    expect(all.map((entry) => entry.key)).toEqual(["notes/a.txt", "reports/2027/summary.json"]);
    expect(all.every((entry) => !entry.key.includes(".vif-tmp-"))).toBe(true);
    expect((await adapter.list("reports/")).map((entry) => entry.key)).toEqual([
      "reports/2027/summary.json",
    ]);
    expect(await adapter.delete("notes/a.txt")).toBe(true);
    expect(await adapter.delete("notes/a.txt")).toBe(false);
    expect(await adapter.get("notes/a.txt")).toBeNull();

    for (const badKey of [
      "",
      "../escape",
      "/absolute/path",
      "reports/../../escape",
      "reports/./escape",
      "reports\\escape",
      "reports/escape\0.txt",
      "C:/escape",
    ]) {
      await expect(adapter.put(badKey, "x"), badKey).rejects.toMatchObject({
        code: "invalid_key",
      });
      await expect(adapter.get(badKey), badKey).rejects.toBeInstanceOf(StorageError);
    }
    expect(await adapter.list("../")).toEqual([]);
  });
});

interface CapturedRequest {
  method: string | undefined;
  url: string | undefined;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

async function createFakeS3Server() {
  const objects = new Map<string, Buffer>();
  const requests: CapturedRequest[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      requests.push({
        method: request.method,
        url: request.url,
        headers: request.headers,
        body,
      });
      const path = decodeURIComponent(url.pathname);
      if (request.method === "PUT") {
        objects.set(path, body);
        response.writeHead(200, { etag: '"fake-etag"' });
        response.end();
        return;
      }
      if (request.method === "GET" && url.searchParams.get("list-type") === "2") {
        const prefix = url.searchParams.get("prefix") ?? "";
        const bucketPrefix = "/vif-test/";
        const entries = [...objects.entries()]
          .filter(([key]) => key.startsWith(bucketPrefix))
          .map(([key, data]) => ({ key: key.slice(bucketPrefix.length), data }))
          .filter((entry) => entry.key.startsWith(prefix));
        const contents = entries
          .map(
            (entry) =>
              `<Contents><Key>${entry.key.replace(/&/g, "&amp;")}</Key><Size>${entry.data.length}</Size><LastModified>2027-01-01T00:00:00.000Z</LastModified><ETag>&quot;abc&quot;</ETag></Contents>`,
          )
          .join("");
        response.writeHead(200, { "content-type": "application/xml" });
        response.end(
          `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>vif-test</Name><Prefix>${prefix}</Prefix><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`,
        );
        return;
      }
      if (request.method === "GET") {
        const object = objects.get(path);
        if (!object) {
          response.writeHead(404);
          response.end();
          return;
        }
        response.writeHead(200, { "content-type": "application/octet-stream" });
        response.end(object);
        return;
      }
      if (request.method === "DELETE") {
        if (objects.delete(path)) {
          response.writeHead(204);
        } else {
          response.writeHead(404);
        }
        response.end();
        return;
      }
      response.writeHead(405);
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    port,
    requests,
    close: async () =>
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

describe("S3-compatible storage adapter", () => {
  it("signs SigV4 requests and supports path-style put/get/list/delete against a fake S3 server", async () => {
    const server = await createFakeS3Server();
    try {
      const adapter = new S3StorageAdapter({
        endpoint: `http://127.0.0.1:${server.port}`,
        bucket: "vif-test",
        region: "ca-central-1",
        accessKey: "AKIATEST",
        secretKey: "super-secret-key",
      });
      expect(adapter.driver).toBe("s3");

      const body = '{"report":1}';
      const put = await adapter.put("reports/2027 a.json", body, {
        contentType: "application/json",
      });
      expect(put.key).toBe("reports/2027 a.json");
      expect(put.etag).toBe('"fake-etag"');
      expect(await adapter.get("reports/2027 a.json")).toEqual(new Uint8Array(Buffer.from(body)));
      expect(await adapter.get("reports/missing.json")).toBeNull();

      const listed = await adapter.list("reports/");
      expect(listed).toHaveLength(1);
      expect(listed[0]).toMatchObject({
        key: "reports/2027 a.json",
        size: Buffer.byteLength(body),
        lastModified: "2027-01-01T00:00:00.000Z",
        etag: '"abc"',
      });

      expect(await adapter.delete("reports/2027 a.json")).toBe(true);
      expect(await adapter.delete("reports/2027 a.json")).toBe(false);

      const putRequest = server.requests.find((request) => request.method === "PUT");
      expect(putRequest?.url).toBe("/vif-test/reports/2027%20a.json");
      expect(putRequest?.headers.authorization).toMatch(
        /^AWS4-HMAC-SHA256 Credential=AKIATEST\/\d{8}\/ca-central-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[a-f0-9]{64}$/,
      );
      expect(putRequest?.headers["x-amz-content-sha256"]).toBe(
        createHash("sha256").update(body).digest("hex"),
      );
      expect(putRequest?.headers["x-amz-date"]).toMatch(/^\d{8}T\d{6}Z$/);
      expect(putRequest?.headers.host).toBe(`127.0.0.1:${server.port}`);

      const listRequest = server.requests.find((request) =>
        String(request.url).includes("list-type=2"),
      );
      expect(listRequest?.url).toBe("/vif-test?list-type=2&prefix=reports%2F");
      expect(listRequest?.headers["x-amz-content-sha256"]).toBe(
        createHash("sha256").update("").digest("hex"),
      );
    } finally {
      await server.close();
    }
  });
});
