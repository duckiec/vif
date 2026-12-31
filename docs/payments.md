# Payment and check presentment (STEP-024)

Vif presents the check, takes split tender across card terminals and cash,
computes neutral pre-tax tips, resolves failure/readback states, and closes
the check only at zero balance. STEP-024 builds on the Moneris terminal
integration from STEP-023 and the check/split model from STEP-016.

**No card data is collected, logged, or stored.** Terminal intents use the
semi-integrated Moneris boundary; Vif stores only provider references,
authorization codes, a non-sensitive masked `last4`, amounts, and terminal IDs.
Manual and cash payments accept only a reference. Vif never prints a legal
Quebec bill; the payment confirmation is explicitly non-fiscal and points to
the certified POS for the official invoice.

## Data model

No migration is required: STEP-024 reuses `payment`, `payment_intent`,
`payment_terminal`, `check`, and `audit_event` from migrations `0007`-`0013`
(63 tables). Payment method, cash tender/change, masked `last4`, and the
non-fiscal receipt channel are stored in `payment_intent.metadata` JSONB;
`payment.provider` distinguishes `moneris` card, `cash`, and
`moneris_manual` standalone tenders. `check.tip_cents` remains the sum of
approved tender tips and `check.total_cents` remains tax + service charge (tips
are separate). `recordPayment` and `closeCheck` keep the existing invariant:
`sum(approved payment.amount_cents) = check.total_cents` at close.

## Pure rules

`packages/domain/src/payments.ts` (shared/canonical) and
`apps/tablet/src/features/payments/model.ts` (React Native-safe mirror) own:

- **Pre-tax tip basis**: `max(0, subtotal - discounts)`, never tax, service
  charge, or already-paid amounts. Equal-weight presets are 15 %, 18 %, and
  20 %; there is no default/recommended selection.
- **Custom tip**: integer-cent parsing, live percentage in basis points
  (`tip x 10000 / pre-tax subtotal`), and exact charge = amount + tip.
- **Cash**: integer-cent change calculation, insufficient-tender validation,
  and quick amounts (exact plus rounded-up $5/$10/$20/$50).
- **Split tender**: summarizes multiple card/cash entries against the check
  total with exact integer-cent sums; partial tenders leave a remaining
  balance and only an exact sum is balanced. Overpayment is rejected.
- **Payload guards**: strict non-card request builders for terminal, cash, and
  standalone methods; email/SMS destination validation for receipt choices.

## API

All routes require auth, venue access, tenant RLS, and `take_payment` RBAC
(owner/manager/server/bartender). `GET`/context/list are read-only for the
role matrix; host/kitchen/accountant are denied.

- `GET /v1/venues/:venueId/payments/context` - returns Moneris connection
  state, paired terminals with effective health, and the offline limit. Used
  by the payment sheet to show terminal selection, offline explanations, and
  manual fallback without exposing credentials.
- `POST /v1/venues/:venueId/payments/intent` - requires an idempotency key
  and strict body. New optional fields:
  - `method`: `terminal` (default), `cash`, or `standalone`;
  - `cashTenderedCents` for cash (must cover amount + tip; defaults to exact);
  - `standaloneReference` remains the manual fallback reference.
  Terminal/card fields (`pan`, `cvv`, expiry, track) are still rejected with
  `422 validation` and never stored or audited. Cash records a `cash` payment
  with provider reference `cash:<ref>`, stores tender/change metadata, updates
  check tips, and returns `changeCents`. Standalone records a
  `moneris_manual` payment (`manual:<ref>`) and works even when the terminal
  is offline or paired/unpaired (no Moneris connection required). Card
  responses include sandbox masked `last4` (`4242`) alongside provider ref
  and auth code.
  **Concurrency-safe idempotency**: the intent insert reserves the unique
  `(venue, provider, idempotency_key)` before side effects, and both preflight
  and the locked transaction re-read the key after acquiring the check row
  lock. Replays return the committed intent with `duplicate: true`; five
  concurrent identical requests create one intent, one charge, and one
  payment.
- `POST /v1/venues/:venueId/payments/intent/:id/receipt` - records a
  non-fiscal receipt choice (`none`/`email`/`sms`/`print`) on an approved
  intent. Email/SMS destinations are validated in transit but never persisted
  or audited; only the channel is stored in metadata and audited as
  `payment.receipt.selected`.
- `GET /v1/venues/:venueId/payments?checkId=` - server readback used by the
  payment sheet after timeouts, retries, and app restarts; returns payments,
  recent intents with status timelines, and summary totals.
- Close remains `POST /v1/venues/:venueId/checks/:checkId/close`, which returns
  `409 balance_outstanding` unless approved tender amounts equal the check
  total; successful close audits `check.closed`.

Offline terminals keep STEP-023 store-and-forward behavior: under
`MONERIS_OFFLINE_LIMIT_CENTS` the intent is queued as `queued_offline`; above
the limit the API returns `409 terminal_offline`/`manual_reference_required`
so the client can use the standalone reference fallback. The tablet explains
offline terminals up front and exposes the manual reference field.

## Tablet payment sheet

`apps/tablet/src/components/check/payment-sheet.tsx` opens from the check's
`Encaisser` action (DESIGN 9.9):

- **Header/summary**: check reference/table, large tabular amount due,
  subtotal, discounts, GST, QST, service charge as its own line (treated as a
  tip, not taxed), total, paid, tip, and remaining balance.
- **Tip selector (DESIGN 7.23)**: `Aucun`, `15 %`, `18 %`, `20 %`, `Autre`
  equal-weight buttons with `aria-selected`; none selected initially. Always
  visible `Calculé avant taxes — {tip} sur {pre-tax}` basis, live custom tip
  amount and percentage, and charge summary.
- **Split tender**: the payment amount is editable (default remaining
  balance). After each approved tender, `Continuer` refreshes check/server
  truth, resets the tip selector to neutral, and prefills the new remaining
  balance. Payment history lists each tender method/amount/tip/status.
- **Methods**: `Terminal` (default) with paired terminal selection and health
  labels, `Espèces` with tendered amount, quick amounts and change, and
  `Autre` for standalone manual reference. Offline/unconnected terminals show
  a warning plus an inline manual-reference fallback; no card fields exist.
- **Status states (DESIGN 7.24)**: `sent -> waiting` with terminal name and
  elapsed seconds plus cancel; `approved` with moss check, amounts, masked
  last 4, auth code/reference and `Continuer`; `declined` with plain-language
  reason and `Réessayer` (fresh key) / `Autre méthode`; `timeout`/`cancelled`/
  `queued_offline` amber state with no automatic retry and
  `Vérifier le statut` (server readback) / `Autre méthode`; network errors
  land in safe verification state. A declined retry uses a new key; retries
  of the same in-flight request reuse the key and never double-charge.
- **Readback**: opening/reopening the sheet fetches context + payment list and
  restores the latest unresolved or recent approved intent from server truth,
  so app restarts/timeout webhooks resolve with no duplicate.
- **Receipt options**: after approval/confirmation, non-fiscal receipt choice
  (`Aucun`/`Courriel`/`SMS`/`Imprimer`) records only the channel. The
  confirmation copy is explicitly non-fiscal and never styled like an
  invoice.
- **Close**: In the payment sheet, `Fermer l'addition` stays disabled until
  balance is zero; it then asks for confirmation (`Confirmer la fermeture`)
  and calls close, which audits and publishes the table-dirty transition.
  The CheckSheet close action remains available only at zero balance and
  keeps the existing direct close behavior for check-only adjustments.
- All copy lives in `@vif/i18n` `payments.*` + `checks.pay` FR/EN catalogs;
  touch targets use 44 px minimums and tokens only.

## Acceptance mapping

- AT-PAY-01/02/03: `payments.test.ts` unit tests + `pay-split.spec.ts` tip
  selector assertions (15/18/20/Autre none selected, pre-tax basis, custom
  12,50 $ -> 14,9 %, total update).
- AT-PAY-04/05/08: sandbox <5 s timing, idempotent sequential + concurrent
  replay tests, declined retry/method-switch e2e.
- AT-PAY-06/07/17: timeout UI without retry, webhook approval + server
  readback, reopen sheet resolves approved intent with one payment.
- AT-PAY-09: two cards + cash split totals exact to the cent, zero-balance
  close gate, confirmation, and audit.
- AT-PAY-10/11: offline warning + manual reference fallback, strict schema
  card-field rejection, no card inputs/storage.
- AT-PAY-14/16: explicit non-fiscal confirmation copy, service charge line
  separate from pre-tax tip basis.

## Verification

```bash
pnpm test -- payments
pnpm test:e2e -- pay-split
```

Additional coverage:

```bash
pnpm test:integration -- payments
pnpm test:integration -- moneris
pnpm lint
pnpm typecheck
pnpm build
```
