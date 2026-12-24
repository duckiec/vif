import { useCallback, useEffect, useRef, useState } from "react";
import { HostApiError } from "../host/api";
import {
  applyCheckCompRequest,
  applyCheckDiscountRequest,
  clearCheckSplitsRequest,
  closeCheckRequest,
  fetchCheckDetail,
  reopenCheckRequest,
  saveCheckSplitsRequest,
  voidCheckItemRequest,
} from "./api";
import type { CheckDetail, CheckSplitConfigInput } from "./types";

export interface UseCheckOptions {
  token: string;
  venueId: string;
  checkId: string;
  onUnauthorized: () => void;
}

export interface UseCheckResult {
  detail: CheckDetail | null;
  loading: boolean;
  error: HostApiError | null;
  pending: boolean;
  refresh: () => Promise<void>;
  voidItem: (
    itemId: string,
    input: { reason: string; approvalId?: string },
  ) => Promise<CheckDetail>;
  applyDiscount: (
    input:
      | { mode: "percent"; percentBps: number; reason: string; approvalId?: string }
      | { mode: "amount"; amountCents: number; reason: string; approvalId?: string },
  ) => Promise<CheckDetail>;
  applyComp: (input: {
    orderItemId?: string;
    reason: string;
    approvalId?: string;
  }) => Promise<CheckDetail>;
  saveSplits: (config: CheckSplitConfigInput) => Promise<CheckDetail>;
  clearSplits: () => Promise<CheckDetail>;
  closeCheck: () => Promise<CheckDetail>;
  reopenCheck: (reason: string) => Promise<CheckDetail>;
}

function toHostError(error: unknown): HostApiError {
  return error instanceof HostApiError
    ? error
    : new HostApiError({ status: 0, code: "internal", detail: "Unexpected check error." });
}

export function useCheck(options: UseCheckOptions): UseCheckResult {
  const { token, venueId, checkId, onUnauthorized } = options;
  const [detail, setDetail] = useState<CheckDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<HostApiError | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const unauthorizedRef = useRef(onUnauthorized);
  const lastUnauthorizedRef = useRef(false);

  unauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    try {
      const next = await fetchCheckDetail(token, venueId, checkId);
      if (!mountedRef.current || seq < appliedSeqRef.current) {
        return;
      }
      appliedSeqRef.current = seq;
      setDetail(next);
      setError(null);
      setLoading(false);
      lastUnauthorizedRef.current = false;
    } catch (caught) {
      if (!mountedRef.current) {
        return;
      }
      const hostError = toHostError(caught);
      if (hostError.status === 401) {
        if (!lastUnauthorizedRef.current) {
          lastUnauthorizedRef.current = true;
          unauthorizedRef.current();
        }
      }
      setError(hostError);
      setLoading(false);
    }
  }, [checkId, token, venueId]);

  useEffect(() => {
    setDetail(null);
    setLoading(true);
    setError(null);
    void refresh();
  }, [refresh]);

  const runAction = useCallback(
    async (action: () => Promise<CheckDetail>): Promise<CheckDetail> => {
      setPendingCount((count) => count + 1);
      try {
        const next = await action();
        if (mountedRef.current) {
          setDetail(next);
          setError(null);
        }
        return next;
      } catch (caught) {
        const hostError = toHostError(caught);
        if (hostError.status === 401) {
          unauthorizedRef.current();
        }
        throw hostError;
      } finally {
        if (mountedRef.current) {
          setPendingCount((count) => Math.max(0, count - 1));
        }
      }
    },
    [],
  );

  const voidItem = useCallback<UseCheckResult["voidItem"]>(
    (itemId, input) =>
      runAction(() => voidCheckItemRequest(token, venueId, checkId, itemId, input)),
    [checkId, runAction, token, venueId],
  );

  const applyDiscount = useCallback<UseCheckResult["applyDiscount"]>(
    (input) => runAction(() => applyCheckDiscountRequest(token, venueId, checkId, input)),
    [checkId, runAction, token, venueId],
  );

  const applyComp = useCallback<UseCheckResult["applyComp"]>(
    (input) => runAction(() => applyCheckCompRequest(token, venueId, checkId, input)),
    [checkId, runAction, token, venueId],
  );

  const saveSplits = useCallback<UseCheckResult["saveSplits"]>(
    (config) => runAction(() => saveCheckSplitsRequest(token, venueId, checkId, config)),
    [checkId, runAction, token, venueId],
  );

  const clearSplits = useCallback<UseCheckResult["clearSplits"]>(
    () => runAction(() => clearCheckSplitsRequest(token, venueId, checkId)),
    [checkId, runAction, token, venueId],
  );

  const closeCheck = useCallback<UseCheckResult["closeCheck"]>(
    () => runAction(() => closeCheckRequest(token, venueId, checkId)),
    [checkId, runAction, token, venueId],
  );

  const reopenCheck = useCallback<UseCheckResult["reopenCheck"]>(
    (reason) => runAction(() => reopenCheckRequest(token, venueId, checkId, reason)),
    [checkId, runAction, token, venueId],
  );

  return {
    detail,
    loading,
    error,
    pending: pendingCount > 0,
    refresh,
    voidItem,
    applyDiscount,
    applyComp,
    saveSplits,
    clearSplits,
    closeCheck,
    reopenCheck,
  };
}
