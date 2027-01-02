# Security Policy

## Supported versions

Vif is pre-1.0. Security fixes are made on the latest `main` and the latest published release tag. Older tags may not receive fixes.

## Reporting a vulnerability

**Do not open a public issue for a security vulnerability.** Use GitHub's private vulnerability reporting for this repository (the **Security** tab → **Report a vulnerability** / Security Advisories). If that is unavailable, contact the repository maintainers through a private channel listed on the repository profile.

Please include:

- affected version, commit, or release tag;
- a concise description of the vulnerability and its impact;
- steps to reproduce or a proof-of-concept that does not include real guest/card data;
- whether the issue affects self-hosted deployments, the API, web, tablet, KDS, hub, or integrations;
- any relevant logs with secrets, tokens, card data, and guest PII removed.

**Never include secrets, passwords, API tokens, card numbers, or real guest/staff personal data** in a report or attachment. Use synthetic or redacted data.

## Scope

In scope: the API, manager web, public booking/QR/status pages, tablet app, KDS, Venue Hub, database migrations/RLS, deploy scripts, Docker/self-host configuration, and sandbox integration adapters. The Lightspeed/Moneris/Twilio/Postmark adapters are deterministic sandbox contracts in this repository; live vendor account compromises are not in scope unless caused by a Vif defect.

Out of scope examples: missing security headers on a third-party reverse proxy you control, social engineering, denial-of-service against a third-party host, or issues that require a compromised device/browser with valid credentials (unless Vif fails to limit the impact).

## Our process

- We will acknowledge a report as soon as practical and aim to confirm severity/impact within a few business days.
- We will coordinate a fix and a disclosure timeline with the reporter; please allow time for a fix before public disclosure.
- We will credit reporters in release notes if they wish.
- There is no bug bounty program currently; do not assume a monetary reward.

## Safe harbor

We will not pursue legal action against a reporter who makes a good-faith effort to avoid privacy violations, data destruction, and service disruption while investigating and reporting a vulnerability, and who follows this policy.

## License note

The repository's [MIT NON-AI License](./LICENSE) governs use and redistribution of the software. It is separate from this security reporting policy. Licensing or AI-use permission questions belong in [`SUPPORT.md`](./SUPPORT.md), not in a vulnerability report.
