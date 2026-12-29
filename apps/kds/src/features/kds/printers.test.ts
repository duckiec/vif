import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchHubPrintStatus } from "./api";
import { parseHubPrintStatus, printerAlertLabelKey, printerSummaryLabelKey } from "./printers";

const statusPayload = {
  venueId: "ven_test",
  serverTime: "2026-12-29T05:00:00.000Z",
  printer: { printerId: "default", name: "Pass", status: "degraded", online: true },
  printers: [
    {
      id: "printer-hot",
      name: "Chaud",
      vendor: "epson",
      mode: "tcp",
      station: "chaud",
      online: true,
      status: "degraded",
      health: {
        status: "degraded",
        mode: "tcp",
        vendor: "epson",
        online: true,
        queueDepth: 2,
        printed: 4,
        failed: 1,
        dlq: 0,
        lastError: "paper_jam",
      },
    },
    {
      id: "printer-cold",
      name: "Garde-manger",
      vendor: "star",
      mode: "emulator",
      station: "garde-manger",
      online: true,
      status: "ok",
      health: {
        status: "ok",
        mode: "emulator",
        vendor: "star",
        online: true,
        queueDepth: 0,
        printed: 3,
        failed: 0,
        dlq: 0,
        lastError: null,
      },
    },
  ],
  alerts: [
    {
      id: "alert_job_prj_1",
      severity: "warning",
      code: "print_job_failed",
      printerId: "printer-hot",
      printerName: "Chaud",
      station: "chaud",
      jobId: "prj_1",
      attempts: 1,
      nextAttemptAt: "2026-12-29T05:00:01.000Z",
      error: "paper_jam",
      createdAt: "2026-12-29T05:00:00.000Z",
    },
  ],
  routes: [{ station: "chaud", printerId: "printer-hot", fallbackToKds: false }],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KDS printer status and fallback model", () => {
  it("parses hub printer status, per-printer health, and alerts into a visible summary", () => {
    const summary = parseHubPrintStatus(statusPayload);
    expect(summary).toMatchObject({
      available: true,
      overall: "degraded",
      fallbackActive: true,
      updatedAt: "2026-12-29T05:00:00.000Z",
    });
    expect(summary?.printers).toHaveLength(2);
    expect(summary?.printers[0]).toMatchObject({
      id: "printer-hot",
      name: "Chaud",
      vendor: "epson",
      mode: "tcp",
      station: "chaud",
      online: true,
      status: "degraded",
      queueDepth: 2,
      printed: 4,
      failed: 1,
      dlq: 0,
      lastError: "paper_jam",
    });
    expect(summary?.alerts[0]).toMatchObject({
      id: "alert_job_prj_1",
      severity: "warning",
      code: "print_job_failed",
      printerId: "printer-hot",
      station: "chaud",
      jobId: "prj_1",
      error: "paper_jam",
    });
    if (!summary) {
      throw new Error("Expected parsed printer summary");
    }
    expect(printerSummaryLabelKey(summary)).toBe("kds.printerWarning");
    const firstAlert = summary.alerts[0];
    if (!firstAlert) {
      throw new Error("Expected first printer alert");
    }
    expect(printerAlertLabelKey(firstAlert)).toBe("kds.printerWarning");
  });

  it("derives offline/ok states, handles single-printer legacy payloads, and rejects invalid data", () => {
    const offline = parseHubPrintStatus({
      printers: [
        {
          id: "printer-bar",
          name: "Bar",
          vendor: "star",
          mode: "tcp",
          online: false,
          status: "offline",
          health: { status: "offline", online: false, queueDepth: 1 },
        },
      ],
      alerts: [
        {
          id: "alert_printer_printer-bar",
          severity: "warning",
          code: "printer_offline",
          printerId: "printer-bar",
          error: "printer_offline",
        },
        {
          id: "alert_job_prj_2",
          severity: "critical",
          code: "print_job_dlq",
          printerId: "printer-bar",
        },
      ],
    });
    expect(offline).toMatchObject({ overall: "offline", fallbackActive: true });
    if (!offline) {
      throw new Error("Expected offline summary");
    }
    expect(printerSummaryLabelKey(offline)).toBe("kds.printerOffline");
    const offlineAlert = offline.alerts[0];
    if (!offlineAlert) {
      throw new Error("Expected offline alert");
    }
    expect(printerAlertLabelKey(offlineAlert)).toBe("kds.printerOffline");

    const single = parseHubPrintStatus({
      printer: {
        printerId: "default",
        name: "Pass",
        vendor: "epson",
        mode: "emulator",
        online: true,
        status: "ok",
        queueDepth: 0,
        printed: 2,
        failed: 0,
        dlq: 0,
      },
      alerts: [],
    });
    expect(single).toMatchObject({
      overall: "ok",
      fallbackActive: false,
      updatedAt: null,
    });
    expect(single?.printers[0]).toMatchObject({ id: "default", printed: 2 });
    if (!single) {
      throw new Error("Expected single-printer summary");
    }
    expect(printerSummaryLabelKey(single)).toBe("kds.printerOk");
    expect(parseHubPrintStatus(null)).toBeNull();
    expect(parseHubPrintStatus({ foo: "bar" })).toBeNull();
  });

  it("polls the LAN hub print status endpoint and returns null on network failures", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(statusPayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const live = await fetchHubPrintStatus("ven_test", { baseUrl: "http://hub.local:4000/" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://hub.local:4000/v1/venues/ven_test/print/status",
      expect.objectContaining({ method: "GET" }),
    );
    expect(live?.overall).toBe("degraded");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("hub unreachable");
      }),
    );
    expect(await fetchHubPrintStatus("ven_test", { baseUrl: "http://hub.local:4000" })).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 503 })),
    );
    expect(await fetchHubPrintStatus("ven_test", { baseUrl: "http://hub.local:4000" })).toBeNull();
  });
});
