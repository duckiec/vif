import { createHash, createHmac, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  unlink,
} from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

export class StorageError extends Error {
  readonly code: string;
  readonly statusCode: number | null;
  readonly retryable: boolean;

  constructor(
    code: string,
    message: string,
    options: { statusCode?: number | null; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.statusCode = options.statusCode ?? null;
    this.retryable = options.retryable ?? false;
  }
}

export interface StorageObject {
  key: string;
  size: number;
  lastModified: string;
  etag: string | null;
  contentType: string | null;
}

export interface StoragePutOptions {
  contentType?: string;
}

export interface StorageAdapter {
  readonly driver: string;
  put(key: string, data: Uint8Array | string, options?: StoragePutOptions): Promise<StorageObject>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<boolean>;
  list(prefix?: string): Promise<StorageObject[]>;
}

export interface LocalStorageOptions {
  rootDir?: string;
}

const DEFAULT_STORAGE_LOCAL_DIR = ".vif-storage";
const MAX_KEY_LENGTH = 1024;

function sha256Hex(value: Uint8Array | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeLocalKey(key: string): { key: string; segments: string[] } {
  if (typeof key !== "string" || key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new StorageError("invalid_key", "Storage key is invalid.");
  }
  if (key.includes("\0") || key.includes("\\") || key.startsWith("/") || /^[A-Za-z]:/.test(key)) {
    throw new StorageError("invalid_key", "Storage key is invalid.");
  }
  const segments = key.split("/");
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === "." ||
      segment === ".." ||
      segment.includes("\0") ||
      segment.includes(":")
    ) {
      throw new StorageError("invalid_key", "Storage key is invalid.");
    }
  }
  return { key: segments.join("/"), segments };
}

function normalizeS3Key(key: string): string {
  if (
    typeof key !== "string" ||
    key.length === 0 ||
    key.length > MAX_KEY_LENGTH ||
    key.includes("\0") ||
    key.includes("\\") ||
    key.startsWith("/")
  ) {
    throw new StorageError("invalid_key", "Storage key is invalid.");
  }
  for (const segment of key.split("/")) {
    if (segment.length === 0 || segment === "." || segment === "..") {
      throw new StorageError("invalid_key", "Storage key is invalid.");
    }
  }
  return key;
}

function isWithinRoot(candidate: string, root: string): boolean {
  if (candidate === root) {
    return true;
  }
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  return candidate.startsWith(prefix);
}

/**
 * Local filesystem storage adapter. Keys are relative POSIX-style paths; path
 * traversal, absolute paths, and symlink escapes are rejected. Writes are
 * atomic (temp file + rename) and persist on the configured volume.
 */
export class LocalStorageAdapter implements StorageAdapter {
  readonly driver = "local";
  readonly rootDir: string;
  private readonly root: string;

  constructor(options: LocalStorageOptions | string = {}) {
    const rootDir =
      typeof options === "string" ? options : (options.rootDir ?? DEFAULT_STORAGE_LOCAL_DIR);
    if (!rootDir || rootDir.trim().length === 0 || rootDir.includes("\0")) {
      throw new StorageError("invalid_config", "Local storage directory is invalid.");
    }
    this.rootDir = rootDir;
    this.root = resolve(rootDir);
  }

  private resolveKey(key: string): { key: string; fullPath: string } {
    const normalized = normalizeLocalKey(key);
    const fullPath = resolve(this.root, ...normalized.segments);
    if (!isWithinRoot(fullPath, this.root)) {
      throw new StorageError("invalid_key", "Storage key is invalid.");
    }
    return { key: normalized.key, fullPath };
  }

  private async ensureParent(fullPath: string): Promise<{ realRoot: string; parent: string }> {
    await mkdir(this.root, { recursive: true });
    const parent = dirname(fullPath);
    await mkdir(parent, { recursive: true });
    const realRoot = await realpath(this.root);
    const realParent = await realpath(parent);
    if (!isWithinRoot(realParent, realRoot)) {
      throw new StorageError("invalid_key", "Storage key is invalid.");
    }
    return { realRoot, parent };
  }

  async put(
    key: string,
    data: Uint8Array | string,
    options: StoragePutOptions = {},
  ): Promise<StorageObject> {
    const { key: normalizedKey, fullPath } = this.resolveKey(key);
    const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
    const { parent } = await this.ensureParent(fullPath);
    const tempPath = join(parent, `.vif-tmp-${randomUUID()}`);
    let handle: Awaited<ReturnType<typeof open>> | null = null;
    try {
      handle = await open(tempPath, "wx", 0o600);
      await handle.writeFile(bytes);
      await handle.sync();
      await handle.close();
      handle = null;
      await rename(tempPath, fullPath);
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => undefined);
      }
      await rm(tempPath, { force: true }).catch(() => undefined);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError("storage_write_failed", "Could not write storage object.", {
        retryable: true,
      });
    }
    const info = await stat(fullPath).catch(() => null);
    return {
      key: normalizedKey,
      size: bytes.byteLength,
      lastModified: (info?.mtime ?? new Date()).toISOString(),
      etag: sha256Hex(bytes),
      contentType: options.contentType ?? null,
    };
  }

  async get(key: string): Promise<Uint8Array | null> {
    const { fullPath } = this.resolveKey(key);
    try {
      const realRoot = await realpath(this.root);
      const realFile = await realpath(fullPath);
      if (!isWithinRoot(realFile, realRoot)) {
        throw new StorageError("invalid_key", "Storage key is invalid.");
      }
      return new Uint8Array(await readFile(realFile));
    } catch (error) {
      if (error instanceof StorageError) {
        throw error;
      }
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw new StorageError("storage_read_failed", "Could not read storage object.", {
        retryable: true,
      });
    }
  }

  async delete(key: string): Promise<boolean> {
    const { fullPath } = this.resolveKey(key);
    try {
      const info = await lstat(fullPath);
      if (info.isDirectory()) {
        throw new StorageError("invalid_key", "Storage key refers to a directory.");
      }
      const realRoot = await realpath(this.root);
      const realParent = await realpath(dirname(fullPath));
      if (!isWithinRoot(realParent, realRoot)) {
        throw new StorageError("invalid_key", "Storage key is invalid.");
      }
      await unlink(fullPath);
      return true;
    } catch (error) {
      if (error instanceof StorageError) {
        throw error;
      }
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw new StorageError("storage_delete_failed", "Could not delete storage object.", {
        retryable: true,
      });
    }
  }

  async list(prefix = ""): Promise<StorageObject[]> {
    await mkdir(this.root, { recursive: true });
    const results: StorageObject[] = [];
    const walk = async (directory: string, keyPrefix: string): Promise<void> => {
      let entries: Dirent[];
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return;
        }
        throw error;
      }
      for (const entry of entries) {
        const key = `${keyPrefix}${entry.name}`;
        if (entry.name.startsWith(".vif-tmp-")) {
          continue;
        }
        if (entry.isSymbolicLink()) {
          continue;
        }
        if (entry.isDirectory()) {
          await walk(join(directory, entry.name), `${key}/`);
          continue;
        }
        if (!entry.isFile()) {
          continue;
        }
        if (prefix && !key.startsWith(prefix)) {
          continue;
        }
        try {
          const info = await stat(join(directory, entry.name));
          results.push({
            key,
            size: info.size,
            lastModified: info.mtime.toISOString(),
            etag: null,
            contentType: null,
          });
        } catch {
          // File disappeared while listing; skip it.
        }
      }
    };
    await walk(this.root, "");
    return results.sort((a, b) => a.key.localeCompare(b.key));
  }
}

export interface S3StorageOptions {
  endpoint: string;
  region?: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => {
    return `%${character.charCodeAt(0).toString(16).toUpperCase()}`;
  });
}

function formatAmzDate(date: Date): string {
  const iso = date.toISOString(); // 2027-01-01T12:34:56.789Z
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

function hmacSha256(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function xmlValue(block: string, tag: string): string | null {
  const match = new RegExp(
    `<([A-Za-z0-9_-]+:)?${tag}>([\\s\\S]*?)</([A-Za-z0-9_-]+:)?${tag}>`,
  ).exec(block);
  if (!match || match[2] === undefined) {
    return null;
  }
  return decodeXml(match[2].trim());
}

function canonicalQuery(params: ReadonlyArray<{ name: string; value: string }>): string {
  return params
    .map((param) => ({ name: encodeRfc3986(param.name), value: encodeRfc3986(param.value) }))
    .sort((left, right) => {
      if (left.name !== right.name) {
        return left.name < right.name ? -1 : 1;
      }
      return left.value < right.value ? -1 : left.value > right.value ? 1 : 0;
    })
    .map((param) => `${param.name}=${param.value}`)
    .join("&");
}

/**
 * S3-compatible object storage adapter using SigV4 signed fetch requests and
 * path-style URLs (MinIO friendly). No AWS SDK dependency.
 */
export class S3StorageAdapter implements StorageAdapter {
  readonly driver = "s3";
  readonly bucket: string;
  readonly region: string;
  private readonly endpoint: string;
  private readonly basePath: string;
  private readonly host: string;
  private readonly accessKey: string;
  private readonly secretKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(options: S3StorageOptions) {
    const endpoint = options.endpoint?.trim();
    const bucket = options.bucket?.trim();
    const accessKey = options.accessKey?.trim();
    const secretKey = options.secretKey?.trim();
    const region = options.region?.trim() || "us-east-1";
    if (!endpoint || !bucket || !accessKey || !secretKey) {
      throw new StorageError(
        "invalid_config",
        "S3 endpoint, bucket, access key, and secret key are required.",
      );
    }
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new StorageError("invalid_config", "S3 endpoint must be a valid http(s) URL.");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new StorageError("invalid_config", "S3 endpoint must use http:// or https://.");
    }
    if (parsed.search || parsed.hash) {
      throw new StorageError("invalid_config", "S3 endpoint must not include a query or hash.");
    }
    const basePath = parsed.pathname.replace(/\/+$/, "");
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== "function") {
      throw new StorageError("invalid_config", "Fetch implementation is unavailable.");
    }
    this.endpoint = `${parsed.protocol}//${parsed.host}${basePath}`;
    this.basePath = basePath;
    this.host = parsed.host;
    this.bucket = bucket;
    this.region = region;
    this.accessKey = accessKey;
    this.secretKey = secretKey;
    this.fetchImpl = fetchImpl;
    this.now = options.now ?? (() => new Date());
  }

  private objectPath(key?: string): string {
    const bucketPath = `/${encodeRfc3986(this.bucket)}`;
    if (key === undefined) {
      return `${this.basePath}${bucketPath}`;
    }
    const encodedKey = key
      .split("/")
      .map((segment) => encodeRfc3986(segment))
      .join("/");
    return `${this.basePath}${bucketPath}/${encodedKey}`;
  }

  private signedHeaders(input: {
    method: string;
    path: string;
    query: string;
    payloadHash: string;
    contentType?: string;
  }): Record<string, string> {
    const now = this.now();
    const amzDate = formatAmzDate(now);
    const dateStamp = amzDate.slice(0, 8);
    const headers: Record<string, string> = {
      host: this.host,
      "x-amz-content-sha256": input.payloadHash,
      "x-amz-date": amzDate,
      ...(input.contentType ? { "content-type": input.contentType } : {}),
    };
    const headerNames = Object.keys(headers).sort();
    const canonicalHeaders = headerNames
      .map((name) => `${name}:${(headers[name] ?? "").trim().replace(/\s+/g, " ")}\n`)
      .join("");
    const signedHeaderNames = headerNames.join(";");
    const canonicalRequest = [
      input.method,
      input.path || "/",
      input.query,
      canonicalHeaders,
      signedHeaderNames,
      input.payloadHash,
    ].join("\n");
    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join(
      "\n",
    );
    const signingKey = hmacSha256(
      hmacSha256(hmacSha256(hmacSha256(`AWS4${this.secretKey}`, dateStamp), this.region), "s3"),
      "aws4_request",
    );
    const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${scope}, SignedHeaders=${signedHeaderNames}, Signature=${signature}`;
    const sentHeaders: Record<string, string> = {
      authorization,
      "x-amz-content-sha256": input.payloadHash,
      "x-amz-date": amzDate,
    };
    if (input.contentType) {
      sentHeaders["content-type"] = input.contentType;
    }
    return sentHeaders;
  }

  private async request(input: {
    method: string;
    key?: string;
    query?: string;
    body?: Uint8Array;
    contentType?: string;
  }): Promise<Response> {
    const path = this.objectPath(input.key);
    const query = input.query ?? "";
    const url = `${this.endpoint}${path}${query ? `?${query}` : ""}`;
    const payloadHash = input.body ? sha256Hex(input.body) : sha256Hex("");
    const headers = this.signedHeaders({
      method: input.method,
      path,
      query,
      payloadHash,
      ...(input.contentType ? { contentType: input.contentType } : {}),
    });
    try {
      const response = await this.fetchImpl(url, {
        method: input.method,
        headers,
        ...(input.body !== undefined ? { body: new Uint8Array(input.body) } : {}),
      });
      if (response.status >= 500 || response.status === 429 || response.status === 408) {
        throw new StorageError(
          "storage_unavailable",
          `Object storage request failed (${response.status}).`,
          {
            statusCode: response.status,
            retryable: true,
          },
        );
      }
      return response;
    } catch (error) {
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError("storage_unavailable", "Object storage request failed.", {
        retryable: true,
      });
    }
  }

  private async assertOk(response: Response, operation: string): Promise<void> {
    if (response.ok) {
      return;
    }
    const statusCode = response.status;
    const retryable = statusCode >= 500 || statusCode === 429 || statusCode === 408;
    throw new StorageError(
      retryable ? "storage_unavailable" : "storage_error",
      `Object storage ${operation} failed (${statusCode}).`,
      { statusCode, retryable },
    );
  }

  async put(
    key: string,
    data: Uint8Array | string,
    options: StoragePutOptions = {},
  ): Promise<StorageObject> {
    const normalizedKey = normalizeS3Key(key);
    const bytes =
      typeof data === "string" ? new Uint8Array(Buffer.from(data, "utf8")) : new Uint8Array(data);
    const response = await this.request({
      method: "PUT",
      key: normalizedKey,
      body: bytes,
      ...(options.contentType ? { contentType: options.contentType } : {}),
    });
    try {
      await this.assertOk(response, "PUT");
    } finally {
      await response.body?.cancel().catch(() => undefined);
    }
    return {
      key: normalizedKey,
      size: bytes.byteLength,
      lastModified: this.now().toISOString(),
      etag: response.headers.get("etag") ?? sha256Hex(bytes),
      contentType: options.contentType ?? null,
    };
  }

  async get(key: string): Promise<Uint8Array | null> {
    const normalizedKey = normalizeS3Key(key);
    const response = await this.request({ method: "GET", key: normalizedKey });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    await this.assertOk(response, "GET");
    return new Uint8Array(await response.arrayBuffer());
  }

  async delete(key: string): Promise<boolean> {
    const normalizedKey = normalizeS3Key(key);
    const response = await this.request({ method: "DELETE", key: normalizedKey });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined);
      return false;
    }
    await this.assertOk(response, "DELETE");
    await response.body?.cancel().catch(() => undefined);
    return true;
  }

  async list(prefix = ""): Promise<StorageObject[]> {
    const results: StorageObject[] = [];
    let continuationToken: string | null = null;
    for (let page = 0; page < 100; page += 1) {
      const params: Array<{ name: string; value: string }> = [{ name: "list-type", value: "2" }];
      if (prefix) {
        params.push({ name: "prefix", value: prefix });
      }
      if (continuationToken) {
        params.push({ name: "continuation-token", value: continuationToken });
      }
      const query = canonicalQuery(params);
      const response = await this.request({ method: "GET", query });
      await this.assertOk(response, "LIST");
      const xml = await response.text();
      const contentsPattern =
        /<(?:[A-Za-z0-9_-]+:)?Contents>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?Contents>/g;
      for (const match of xml.matchAll(contentsPattern)) {
        const block = match[1] ?? "";
        const key = xmlValue(block, "Key");
        if (!key) {
          continue;
        }
        const size = Number.parseInt(xmlValue(block, "Size") ?? "0", 10);
        results.push({
          key,
          size: Number.isFinite(size) ? size : 0,
          lastModified: xmlValue(block, "LastModified") ?? "",
          etag: xmlValue(block, "ETag"),
          contentType: null,
        });
      }
      const truncated = (xmlValue(xml, "IsTruncated") ?? "").toLowerCase() === "true";
      const nextToken = xmlValue(xml, "NextContinuationToken");
      if (!truncated || !nextToken) {
        break;
      }
      continuationToken = nextToken;
    }
    return results.sort((left, right) => left.key.localeCompare(right.key));
  }
}

export interface StorageAdapterConfig {
  driver: "local" | "s3";
  localDir?: string;
  s3?: S3StorageOptions | null;
}

export function createStorageAdapter(config: StorageAdapterConfig): StorageAdapter {
  if (config.driver === "local") {
    return new LocalStorageAdapter({ rootDir: config.localDir ?? DEFAULT_STORAGE_LOCAL_DIR });
  }
  if (config.driver === "s3") {
    if (!config.s3) {
      throw new StorageError("invalid_config", "S3 storage configuration is required.");
    }
    return new S3StorageAdapter(config.s3);
  }
  throw new StorageError("invalid_config", "Unsupported storage driver.");
}
