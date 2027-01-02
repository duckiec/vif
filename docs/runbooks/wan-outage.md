# RB-03 - WAN outage

**Owner:** Manager on duty + Vif pilot lead (remote); host and kitchen leads run floor/kitchen flow.
**Escalation:** P1 to Vif pilot lead at outage declaration; P0 to engineering on-call + owner for >30 min, data/payment risk, or hub failure.
**Last tested:** 2027-01-01 tabletop exercise; chaos drill AT-CHAOS-01 (`scripts/chaos.mjs`).

## Trigger

Cloud API is unreachable from the venue hub/tablets/manager web; internet/WAN link is down; SyncPill shows offline; `/status` cannot reach API; or LTE failover is activated.

## Symptoms

- Manager web/tablet/KDS show offline/last sync stale; hub `/health` shows `checks.sync.wanOnline: false` (or cloud probe errors); sync pending count grows; queue depth grows; API health calls time out.
- Moneris/Lightspeed live calls may also be affected if they share the WAN; LAN hub, printers, and local tablets/KDS remain reachable.

## Steps

1. **Confirm scope:** check whether it is WAN/ISP (phone hotspot/LTE backup, router status) or cloud API/provider outage (try another network/status page, `curl /health`). Check hub `http://hub.local:4000/health` and `/v1/venues/ven_maison_orme/sync/status`; record outage start time and affected functions.
2. **Notify and stabilize:** tell host, kitchen, and servers to stay on the LAN hub; alert pilot lead (`514-555-0101`) at P1. Confirm tablets/KDS are connected to the venue Wi-Fi/LAN and hub, not guest network; activate LTE backup router as instructed if WAN is down.
3. **Keep LAN service moving:** use Vif floor/ordering/KDS/86 locally on hub cache (orders/seat/table updates/86 queue durably on hub). Server-authoritative mutations (payments, fiscal docs, reservations) are blocked offline by policy; do not try to force them; take reservations via certified POS/paper and reconcile later.
4. **Payments during outage:** use Moneris terminals in standalone/offline mode within Moneris limits/certified POS ([RB-06](./payment-terminal-failure.md), [RB-09](./payment-stuck-unknown.md)); record manual references per policy, never card data. Legal bills come from certified POS/SRS; Vif is non-fiscal. If terminals also fail, follow [RB-06](./payment-terminal-failure.md) / [RB-17](./certified-pos-fallback.md).
5. **Keep records:** log outage start, tables/orders, payments taken on fallback, 86 changes, any conflicts; do not clear browser/hub queues or reset devices. Keep printers working from hub/spooler.
6. **Restore and drain:** when WAN returns, verify hub sync drains (`pendingCount` 0, `dlqCount` 0; no duplicate orders/sends/KDS tickets), flush/retry via hub/manager sync panel if needed, and resolve any sync conflicts (manager/owner) with notes. Confirm `/observability` and `/status` healthy and no new alerts.
7. **Verify and reconcile:** check KDS/host board reflect replayed events; verify payments and legal bills/checks with Moneris/certified POS; ensure no duplicate charges or orders; confirm reservations made offline were entered/reconciled.
8. **Close incident:** if outage exceeded 30 minutes or service was compromised, document fallback period and include in daily close/post-mortem.

## Owner

- **Manager on duty:** on-site incident owner, staff communication, payment fallback decision.
- **Vif pilot lead:** remote incident command, escalation to engineering/owner, decision to switch to certified POS.
- **Camille Tremblay (host) / Marc-Antoine Roy (chef):** reservations/floor and KDS/kitchen continuity.

## Escalation

- **P1 at outage start:** Vif pilot lead (`pilot-lead@vif.example`, 514-555-0101) via WhatsApp/Slack/phone; engineering on-call (`514-555-0102`) if hub queue/sync status looks wrong or outage exceeds 15 min.
- **P0:** outage >30 minutes during service, hub unavailable/failed replay, duplicate/lost orders or charges, or inability to accept payments -> phone engineering on-call (backup `514-555-0103` after 5 min) and owner `514-555-0110`; switch to certified POS fallback if service cannot continue safely.
- Update pilot lead on recovery and reconciliation results.

## Rollback

- The 30-minute WAN outage goal uses the hub as LAN authority; keep Vif/local queue intact. If the hub itself fails or outage extends beyond service tolerance, switch the affected service to the **certified POS** ([RB-17](./certified-pos-fallback.md)): Lightspeed K-Series (or secondary Auphan/Maitre'D) for orders/legal bills/payments. Keep Vif read-only/hub data preserved; do not discard offline outbox.
- After recovery, replay/queue drain on the same idempotency keys, resolve conflicts, and reconcile within **$0.01** before returning fully to Vif. Never present Vif output as a legal bill during or after fallback.

## Evidence and review

- Outage start/end, network path (WAN/LTE), hub health/sync before/after, replay duration, pending/DLQ counts, conflict resolutions, duplicate/payment checks, fallback log.
- Verify with `pnpm test:chaos -- wan-outage` and `pnpm test:chaos -- hub-restart`; add regression tests/runbook updates after incidents.
- Related: [RB-04 hub restart](./hub-restart.md), [RB-06 terminal failure](./payment-terminal-failure.md), [RB-17 certified POS fallback](./certified-pos-fallback.md).
