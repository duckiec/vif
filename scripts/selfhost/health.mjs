import { DEFAULT_API_URL } from "./constants.mjs";

export function resolveHealthUrl({ env = {}, healthUrl } = {}) {
  const explicit = healthUrl?.trim() || env.VIF_HEALTH_URL?.trim();
  if (explicit) {
    return explicit;
  }
  const apiUrl = env.VIF_PUBLIC_API_URL?.trim() || DEFAULT_API_URL;
  return `${apiUrl.replace(/\/+$/, "")}/readyz`;
}

function interpretHealth(response, bodyText) {
  const status = typeof response?.status === "number" ? response.status : 0;
  const ok = typeof response?.ok === "boolean" ? response.ok : status >= 200 && status < 300;
  let payload = null;
  if (typeof bodyText === "string" && bodyText.trim().length > 0) {
    try {
      payload = JSON.parse(bodyText);
    } catch {
      payload = null;
    }
  }
  if (!ok) {
    const reason =
      payload && typeof payload.status === "string" ? `status=${payload.status}` : `HTTP ${status}`;
    return { healthy: false, status, detail: reason };
  }
  if (payload && typeof payload === "object" && typeof payload.status === "string") {
    if (payload.status !== "ok") {
      return { healthy: false, status, detail: `status=${payload.status}` };
    }
  }
  return { healthy: true, status, detail: "ok" };
}

export async function checkHealthOnce(
  url,
  { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {},
) {
  if (typeof fetchImpl !== "function") {
    return { healthy: false, status: null, detail: "fetch is unavailable" };
  }
  try {
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
    const response = await fetchImpl(url, {
      method: "GET",
      headers: { accept: "application/json" },
      ...(signal ? { signal } : {}),
    });
    let bodyText = "";
    if (typeof response.text === "function") {
      bodyText = await response.text();
    } else if (typeof response.body === "string") {
      bodyText = response.body;
    }
    return interpretHealth(response, bodyText);
  } catch (error) {
    const detail =
      error?.name === "TimeoutError" || error?.name === "AbortError"
        ? "timeout"
        : String(error?.message ?? error);
    return { healthy: false, status: null, detail };
  }
}

export async function pollHealth({
  url,
  timeoutMs = 120_000,
  intervalMs = 2000,
  perAttemptTimeoutMs = 5000,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
  maxAttempts = 500,
} = {}) {
  const deadline = now() + Math.max(0, timeoutMs);
  let attempts = 0;
  let last = { healthy: false, status: null, detail: "not checked" };
  while (attempts < maxAttempts) {
    attempts += 1;
    last = await checkHealthOnce(url, {
      fetchImpl,
      timeoutMs: Math.max(1, Math.min(perAttemptTimeoutMs, Math.max(1, deadline - now()))),
    });
    if (last.healthy) {
      return { healthy: true, url, attempts, status: last.status, detail: last.detail };
    }
    const remaining = deadline - now();
    if (remaining <= 0 || attempts >= maxAttempts) {
      break;
    }
    await sleep(Math.min(intervalMs, remaining));
  }
  return {
    healthy: false,
    url,
    attempts,
    status: last.status,
    detail: last.detail,
  };
}
