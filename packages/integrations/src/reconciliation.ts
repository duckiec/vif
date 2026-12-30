export const SALES_RECONCILIATION_TOLERANCE_BPS = 100;

export interface SalesTotalsSnapshot {
  netCents: number;
  taxCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface SalesDiscrepancy {
  field: "netCents" | "taxCents" | "tipsCents" | "totalCents";
  localCents: number;
  remoteCents: number;
  deltaCents: number;
  varianceBps: number;
  toleranceBps: number;
  message: string;
}

export interface SalesReconciliationResult {
  status: "matched" | "discrepancy";
  local: SalesTotalsSnapshot;
  remote: SalesTotalsSnapshot;
  varianceBps: number;
  toleranceBps: number;
  discrepancies: SalesDiscrepancy[];
}

export function varianceBps(localCents: number, remoteCents: number): number {
  const delta = Math.abs(remoteCents - localCents);
  if (delta === 0) {
    return 0;
  }
  if (localCents === 0) {
    return 10_000;
  }
  return Math.round((delta * 10_000) / Math.abs(localCents));
}

/**
 * Compares Vif closed-check sales against Lightspeed readback. A field is
 * reconciled when it is within 1% (100 basis points) or exactly equal when the
 * local baseline is zero.
 */
export function reconcileSalesTotals(
  local: SalesTotalsSnapshot,
  remote: SalesTotalsSnapshot,
  toleranceBps: number = SALES_RECONCILIATION_TOLERANCE_BPS,
): SalesReconciliationResult {
  const fields: Array<keyof SalesTotalsSnapshot> = [
    "netCents",
    "taxCents",
    "tipsCents",
    "totalCents",
  ];
  const discrepancies: SalesDiscrepancy[] = [];
  for (const field of fields) {
    const localValue = local[field];
    const remoteValue = remote[field];
    const bps = varianceBps(localValue, remoteValue);
    if (bps > toleranceBps) {
      discrepancies.push({
        field,
        localCents: localValue,
        remoteCents: remoteValue,
        deltaCents: remoteValue - localValue,
        varianceBps: bps,
        toleranceBps,
        message: `${field} differs by ${Math.abs(remoteValue - localValue)} cents (${bps} bps).`,
      });
    }
  }
  return {
    status: discrepancies.length === 0 ? "matched" : "discrepancy",
    local,
    remote,
    varianceBps: varianceBps(local.totalCents, remote.totalCents),
    toleranceBps,
    discrepancies,
  };
}
