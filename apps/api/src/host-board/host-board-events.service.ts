import { Inject, Injectable, Optional } from "@nestjs/common";
import { RealtimeService } from "../realtime/realtime.service.js";

export type HostBoardEventAction =
  | "seat"
  | "transfer"
  | "merge"
  | "block"
  | "unblock"
  | "reservation"
  | "reservation.seated"
  | "reservation.moved"
  | "reservation.cancelled"
  | "reservation.no_show"
  | "waitlist"
  | "guest";

export interface HostBoardUpdatedEvent {
  type: "host_board.updated";
  venueId: string;
  action: HostBoardEventAction;
  tableId: string;
  occurredAt: string;
}

type HostBoardEventListener = (event: HostBoardUpdatedEvent) => void;

/**
 * In-process venue fan-out for host board mutations. Connected tablets read it
 * through `GET /v1/venues/{venueId}/host-board/events` with an authenticated
 * fetch stream (so the bearer token stays in a header) and reconcile their
 * optimistic state immediately; STEP-014 can bridge the same contract to
 * Socket.IO/Redis.
 */
@Injectable()
export class HostBoardEventsService {
  private readonly listeners = new Map<string, Set<HostBoardEventListener>>();

  constructor(@Optional() @Inject(RealtimeService) private readonly realtime?: RealtimeService) {}

  subscribe(venueId: string, listener: HostBoardEventListener): () => void {
    let set = this.listeners.get(venueId);
    if (!set) {
      set = new Set();
      this.listeners.set(venueId, set);
    }
    set.add(listener);
    return () => {
      const current = this.listeners.get(venueId);
      if (!current) {
        return;
      }
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(venueId);
      }
    };
  }

  publish(venueId: string, event: HostBoardUpdatedEvent): void {
    const set = this.listeners.get(venueId);
    if (set) {
      for (const listener of set) {
        try {
          listener(event);
        } catch {
          // A broken device listener must never fail the committed mutation.
        }
      }
    }
    if (this.realtime) {
      void this.realtime
        .publishForVenue({
          type: event.type,
          venueId,
          aggregateId: event.tableId || null,
          occurredAt: event.occurredAt,
          payload: { ...event },
        })
        .catch(() => {
          // Realtime fan-out is best-effort; committed mutations are never rolled back.
        });
    }
  }
}
