# Hardware and environment sizing

These are **planning estimates** for running the Compose stack, not measured benchmarks. Vif's known service targets (API p95 < 300 ms, order-to-KDS p95 < 2 s on LAN, single-venue scale) are defined in [performance.md](../performance.md) and [reliability.md](../reliability.md); validate on your own hardware with your real menu, device count, and backup schedule.

## Supported hosts

| Platform | Docker path | Recommended for |
| --- | --- | --- |
| **Linux x86_64/arm64** | Docker Engine + Compose v2, or Docker Desktop | Production LAN server/VPS (recommended), evaluation. |
| **macOS (Apple silicon/Intel)** | Docker Desktop (or OrbStack/Colima with Compose v2) | Evaluation, small venue LAN server (keep Mac awake), backup/admin workstation. |
| **Windows 11** | Docker Desktop with **WSL 2 backend** + WSL integration | Evaluation/LAN via WSL 2. Run the CLI and repo inside WSL 2; use the Windows host LAN IP for other devices. |
| **Victoria/venue hub appliance (optional)** | Native Node service on Mac mini (launchd) or Linux mini PC (systemd), or Compose `hub` profile | Dedicated kitchen LAN hub/print spooler; see [venue-hub.md](../venue-hub.md). |

The images are multi-arch (`linux/amd64`, `linux/arm64`) so Apple silicon and ARM mini PCs work. Avoid running production Vif from a desktop that sleeps or auto-restarts; use a always-on host with UPS.

## Sizing tiers

| Tier | Use case | CPU | RAM | Disk (free) | Notes |
| --- | --- | --- | --- | --- | --- |
| **Evaluation / demo** | Laptop/desktop, single admin, local/LAN HTTP, no optional profiles | 2–4 cores | 8 GB | 30–40 GB SSD | Docker Desktop overhead included; don't use sleep mode for shared service. |
| **Single-venue production (core)** | One restaurant, web/KDS/tablets on LAN, public booking/QR, default drivers (no optional profiles) | 4 cores | 8–16 GB (16 GB recommended) | 100–150 GB SSD | Dedicated always-on Linux mini PC/NUC, Mac mini, or small VPS. Add UPS, wired Ethernet, static LAN IP/DHCP reservation. |
| **Core + `s3`/`mail`/`observability`** | Same venue also running MinIO, Mailpit, local telemetry stack on the same host | 6–8 cores | 16 GB | 200–256 GB SSD | MinIO storage and observability data grow over time; monitor disk. For real venues prefer external S3/managed relay if you need durability/retention. |
| **Core + `hub`** | Hub container co-located on the server host | 4 cores | 12–16 GB | 150 GB SSD | Works for evaluation/small venues, but a dedicated hub appliance on the venue LAN is recommended for offline resilience/printing. |
| **Venue Hub appliance** | Mac mini or Linux mini PC running the hub natively | 4 cores | 8 GB | 128–256 GB SSD | Wired LAN, UPS, mDNS/Bonjour (UDP 5353) or fixed `hub.local`/IP, printers on the venue network. |
| **Multi-venue / larger guest volumes** | Several venues or heavier reporting/exports | 8+ cores | 16–32 GB | 250+ GB SSD + external backups | Validate with `pnpm test:load`/perf tooling on comparable hardware; keep one API instance unless rate limiting/realtime scaling is reviewed. |

## Storage planning

- **Database:** small relative to images/logs; a few GB covers a single venue's operational history for a long time, but plan growth for audit, logs, and exports.
- **Local storage (`STORAGE_LOCAL_DIR`):** guest exports, documents, and generated files accumulate; size depends on usage. Monitor and prune per your retention policy (expired exports are purged by the retention job).
- **Docker images/build cache:** expect several GB for the four app images + Postgres/Redis/Caddy and optional MinIO/Mailpit. Keep 15–25% disk free for upgrades and image pulls.
- **Backups:** budget at least **2–3× your database + storage size** for local staging during `pnpm selfhost:backup`/`restore`, plus off-host copies (30 daily + 12 monthly starting policy; see [operations.md](./operations.md)). Encrypted off-host storage (NAS, object storage in Canada, or rotated encrypted drives) is strongly recommended.
- **Backup off-host rule:** never keep the only backup on the same disk as the running stack. Test restore into a fresh stack/volume before relying on it.
- **Observability profile:** if enabled locally, monitor its disk use and retention; Vif's default logging is stdout JSON with bounded in-app log bundles.

## Network

- **LAN:** wired Ethernet for the server and hub is preferred; Wi-Fi is acceptable for tablets/handhelds. Reserve a static IP or DHCP lease for the server so `VIF_PUBLIC_*` URLs do not change.
- **Bandwidth/latency:** a normal restaurant LAN (100 Mbps+ switched, low latency) is more than enough for order/KDS/printing; the 2 s order-to-KDS target assumes healthy LAN/Wi-Fi.
- **Ports:** TCP `8080`/`8082` in local/LAN HTTP mode; TCP `80`/`443` for HTTPS domain mode; TCP `4000` only if using the hub; UDP `5353` for mDNS/hub discovery. Keep Postgres/Redis/MinIO console/Mailpit off the public network.
- **Outbound internet:** not required for core operation with default drivers. Needed only for image pulls/upgrades, optional SMTP/Postmark/Twilio/Lightspeed/Moneris/S3/Sentry/OTLP, ACME certificate issuance (HTTPS mode), and hub cloud sync if enabled. Venue internet outages do not stop LAN service; tables ordering/printing depend on hub placement and LAN connectivity.
- **Windows/WSL specifics:** Docker Desktop publishes container ports on the Windows host; allow `8080`/`8082` (or `80`/`443`) on the **private** firewall profile for LAN devices. Use the Windows host LAN IP, not the WSL internal IP. Avoid storing the repo/volumes on `/mnt/c` if possible.

## Power, availability, and maintenance windows

- Use a **UPS** for the server, network switch/router, and hub so brief power blips don't corrupt writes or drop KDS/printing.
- Enable host auto-restart after power loss; ensure Docker and the Compose stack start at boot (Docker restart policies or a systemd unit wrapping `pnpm selfhost:up`). Verify by rebooting once before go-live.
- Schedule backups and upgrades outside service hours; upgrades stop/restart the API briefly and run migrations before traffic. Keep a pre-upgrade backup.
- Keep the host clock synced (NTP) for TLS, TOTP MFA, sessions, and audit timestamps.
- Consider a spare laptop/mini PC or documented restore procedure to meet the RTO target (<= 60 min in the pilot reliability policy) if the primary host fails.

## Minimal checklist for a production venue host

- Always-on mini PC/NUC or small VPS: 4+ cores, 16 GB RAM, 128–256 GB SSD.
- UPS + wired network + static/reserved IP.
- Encrypted off-host backup destination with enough space for 30 daily + 12 monthly archives.
- Dedicated Venue Hub appliance (Mac mini/Linux mini PC) on the venue LAN if using offline outbox/printing.
- HTTPS domain + certificate automation, or documented trusted-LAN HTTP mode behind a VPN/isolated VLAN.
- Monitoring for disk space, backup success, `/readyz`, certificate expiry, and hub health.

Related: [architecture.md](./architecture.md), [configuration.md](./configuration.md), [operations.md](./operations.md), [venue-hub.md](../venue-hub.md), [performance.md](../performance.md), [reliability.md](../reliability.md).
