import { Inject, Injectable, Optional } from "@nestjs/common";
import { RealtimeService } from "../realtime/realtime.service.js";

export interface MenuPublishedEvent {
  type: "menu.published";
  venueId: string;
  menuId: string;
  name: string;
  version: number;
  publishedAt: string;
  summary: {
    categories: number;
    items: number;
    foodItems: number;
    archivedItems: number;
  };
}

type MenuEventListener = (event: MenuPublishedEvent) => void;

/**
 * In-process venue event fan-out for menu publications. Devices and the QR
 * menu can consume it through `GET /v1/venues/{venueId}/menus/events`; the
 * durable `menu.published` row in `sync_outbox` carries the same payload for
 * POS/QR propagation within the 60 s sandbox target. STEP-014 can bridge this
 * to Socket.IO/Redis without changing the publish contract.
 */
@Injectable()
export class MenuEventsService {
  private readonly listeners = new Map<string, Set<MenuEventListener>>();

  constructor(@Optional() @Inject(RealtimeService) private readonly realtime?: RealtimeService) {}

  subscribe(venueId: string, listener: MenuEventListener): () => void {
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

  publish(venueId: string, event: MenuPublishedEvent): void {
    const set = this.listeners.get(venueId);
    if (set) {
      for (const listener of set) {
        try {
          listener(event);
        } catch {
          // A broken listener must never fail the publish transaction.
        }
      }
    }
    if (this.realtime) {
      void this.realtime
        .publishForVenue({
          type: event.type,
          venueId,
          aggregateId: event.menuId,
          occurredAt: event.publishedAt,
          idempotencyKey: `menu.published:${event.menuId}:${event.version}`,
          payload: { ...event },
        })
        .catch(() => {
          // Realtime fan-out is best-effort; outbox + SSE listeners keep working.
        });
    }
  }
}
