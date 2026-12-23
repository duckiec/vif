import { Inject, Injectable, Optional } from "@nestjs/common";
import { RealtimeService } from "../realtime/realtime.service.js";
import type { FloorSummary } from "./floor-plan.js";

export interface FloorPublishedEvent {
  type: "floor.published";
  venueId: string;
  floorId: string;
  name: string;
  version: number;
  publishedAt: string;
  summary: FloorSummary;
}

type FloorEventListener = (event: FloorPublishedEvent) => void;

/**
 * In-process venue event fan-out for floor publications. Devices can consume
 * it through the SSE endpoint (`GET /v1/venues/{venueId}/floors/events`) and
 * refresh their published layouts within the 5-second target. STEP-014's
 * real-time layer can bridge this to Socket.IO/Redis without changing the
 * publish contract.
 */
@Injectable()
export class FloorEventsService {
  private readonly listeners = new Map<string, Set<FloorEventListener>>();

  constructor(@Optional() @Inject(RealtimeService) private readonly realtime?: RealtimeService) {}

  subscribe(venueId: string, listener: FloorEventListener): () => void {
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

  publish(venueId: string, event: FloorPublishedEvent): void {
    const set = this.listeners.get(venueId);
    if (set) {
      for (const listener of set) {
        try {
          listener(event);
        } catch {
          // A broken device listener must never fail the publish transaction.
        }
      }
    }
    if (this.realtime) {
      void this.realtime
        .publishForVenue({
          type: event.type,
          venueId,
          aggregateId: event.floorId,
          occurredAt: event.publishedAt,
          idempotencyKey: `floor.published:${event.floorId}:${event.version}`,
          payload: { ...event },
        })
        .catch(() => {
          // Realtime fan-out is best-effort; SSE listeners and the event log keep working.
        });
    }
  }
}
