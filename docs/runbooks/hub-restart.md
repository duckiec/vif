# RB-04 - Hub restart

**Owner:** Vif engineering on-call / Vif pilot lead (hub appliance); manager on duty on site.
**Escalation:** P1 immediately when hub is down during service; P0 to owner/engineering if order/payment data integrity or recovery fails.
**Last tested:** 2027-01-01 tabletop exercise; chaos drill AT-CHAOS-02 (`pnpm test:chaos -- hub-restart`).

## Trigger

Hub `/health` is unreachable, failed, or restarted; hub heartbeat missing on `/observability`; tablets/KDS disconnect; Mac mini/lab PC rebooted, crashed, lost power, or was updated; hub disk full or process killed.

## Symptoms

- `curl http://hub.local:4000/health` fails or shows database/disk/sync/printer degraded; cloud `/observability` hub card offline/stale >120 s; tablets/KDS show offline/reconnecting banners; print spool stalled; events not delivering on LAN.
- Mac mini service logs show crash/restart; SQLite file/disk full or host unavailable.

## Steps

1. **On-site check:** confirm Mac mini/mini PC power, network cable/Wi-Fi, and display/SSH access. Check service logs: macOS `/usr/local/var/log/vif-hub/hub.out.log` / `hub.err.log`; Linux `journalctl -u vif-hub -n 100` (see [`docs/venue-hub.md`](../venue-hub.md)). Check disk space and `HUB_DATA_DIR` permissions.
2. **Restart service:** on macOS `sudo launchctl kickstart -k system/com.vif.hub`; on Linux `sudo systemctl restart vif-hub` (or reinstall/start via `docs/venue-hub.md`). Do **not** delete or reinitialize `<HUB_DATA_DIR>/hub.sqlite` or the spool directory; the outbox/conflict/event queues are durable local state.
3. **Verify hub health:** `curl http://hub.local:4000/health` returns HTTP 200 with database up, disk ok, printer status expected, sync configured/status ok; `/v1/venues/ven_maison_orme/sync/status` shows correct pending/counts; `.well-known/vif-hub` discovery works.
4. **Reconnect clients:** have staff reopen/refresh tablets and KDS; confirm they reconnect to `hub.local:4000` within 30 s and replay missed events/tickets (`lastEventId`). Verify host board/ordering/KDS show the same open tables/orders/tickets; if not, refresh or switch device Wi-Fi.
5. **Drain cloud sync:** when WAN/cloud is healthy, confirm hub sync agent drains pending entries (POST `/sync/flush` or manual retry if needed); verify no duplicates/lost orders/KDS tickets in cloud `/observability` and manager views; resolve any conflicts.
6. **Recover printers/queue:** check spooler jobs printed once, retry failed/DLQ print jobs only after printer online, and confirm KDS printer strip healthy.
7. **If restore fails:** check SQLite integrity/disk, free space, restore latest hub backup only with engineering guidance per `docs/venue-hub.md`; keep broken data dir for investigation. If hub cannot be restored during service, switch to certified POS fallback.
8. **Record incident:** log restart cause, start/end, queued/offline orders, conflicts, duplicates, print/queue results, and hub version/heartbeat recovery.

## Owner

- **Vif engineering on-call / pilot lead:** owns hub service, backup restore, sync replay, and cloud verification.
- **Manager on duty:** on-site hands/eyes, staff communication, decides with pilot lead whether service continues on LAN or falls back to certified POS.
- **Host/kitchen leads:** verify floor/reservations, KDS tickets, printers after reconnect.

## Escalation

- **P1 immediately** when hub is down/restarting during service: pilot lead `514-555-0101` and engineering on-call `514-555-0102`; update every 15 min until healthy.
- **P0:** hub data loss/corruption suspected, orders/payments duplicated or missing, outage prevents kitchen/service, or restore fails >15 min -> call engineering backup `514-555-0103` after 5 min, owner `514-555-0110`; switch to [RB-17](./certified-pos-fallback.md) if needed.
- If cloud heartbeat only is stale while LAN hub works, verify WAN/auth (`HUB_SYNC_TOKEN` session) before rebooting hub.

## Rollback

If hub restart/recovery fails or queue integrity is uncertain, switch the affected service to the **certified POS** ([RB-17](./certified-pos-fallback.md)) and keep the hub data directory untouched for engineering/forensics. After recovery, replay offline entries idempotently, resolve conflicts, verify no duplicate orders/KDS tickets/charges, and reconcile before returning to Vif. Never clear SQLite/files manually or start a fresh data dir in service unless instructed by engineering.

## Evidence and review

- Hub `/health` before/after, logs excerpt (no secrets), service restart command/time, pending/DLQ/conflicts, tablet/KDS reconnect times, cloud `/observability` hub heartbeat, incident log.
- Verify with `pnpm test:chaos -- hub-restart`; review after every restart/power event and before go-live reboot test (AT-SYNC-07).
