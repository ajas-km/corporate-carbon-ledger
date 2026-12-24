# Phase 1D verification and review notes

Steps 1–9 were owner verified through `9f1335b` on `feat/phase-1d-green-treasury`. The owner completed the [Step 10 walkthrough](../README.md#phase-1d-step-10-manual-verification).

## Correction review

The owner verified 1D-R1 (`1ad9119`), 1D-R2 (`aa8ea16`) and 1D-R3 (`363338b`). The 1D-R4 suite passed and the owner verified the [two-tab walkthrough](../README.md#phase-1d-correction-1d-r4-manual-verification). [PR #6](https://github.com/ajas-km/corporate-carbon-ledger/pull/6) was approved for squash merge after the owner verified the final refresh fix.

- R1 checks the quoted project identity after a catalog rename, the populated period fallback and the quantity and beneficiary limits.
- R2 checks that only authorized readers see scoped audit evidence, including balances recorded before a later correction.
- R3 checks the single Treasury snapshot and export schema 1.3.0, including filtered, unavailable and above-100% coverage.
- R4 exercises the production UI through the local API. After review, each change below triggered a fresh-quote explanation. The prior confirmation and retry controls disappeared. Each rejected attempt preserved the budget, stock, receipt count and retirement audit count measured immediately after the independent edit.

| Change during confirmation | Observed response |
| --- | --- |
| Price increased from INR 1,150 to 1,200 | 409 STALE_QUOTE, then a new quote at INR 12 for 0.01 tonnes |
| Project deactivated | 422 PROJECT_UNAVAILABLE |
| Allocation changed while still affordable | 409 STALE_QUOTE |
| Allocation reduced to existing spend | 422 INSUFFICIENT_BUDGET |
| First invoice exclusion reduced available footprint | 409 STALE_QUOTE |
| Second exclusion exhausted the footprint | 422 OFFSET_EXCEEDS_FOOTPRINT |

The test restored project and budget eligibility, recalculated and recorded exactly one additional 0.01-tonne receipt before the two exclusions. The browser fixture includes an earlier bulk review and differs from the fresh manual preview. The combined TC-08 factor update scenario remains in Phase 1E.

## PR #6 — Add simulated Green Treasury and reconcile retirement evidence across reports

Organization administrators configure one fiscal budget. Authorized users can browse illustrative projects and calculate a period-specific quote. Explicit confirmation checks current authority, terms, budget, stock and footprint together. The local provider records a simulated receipt, budget charge, inventory deduction and audit event in one transaction. Retrying the same request returns the existing receipt.

Review the transaction boundary, cross-organization access, immutable price and project snapshots, and scope of exported evidence. Simulations leave gross emissions unchanged. Corrections can make historical simulated retirements exceed gross. In that case the application preserves receipts, displays the excess and prevents additional retirement in that period. Category and vendor filters omit organization-wide balances.

The demo requires a MongoDB replica set. D42–D49 govern this scope. No payment, external registry, real credit ownership, certificate PDF or verified offset claim is included. Production controls remain in [production upgrades](PRODUCTION_UPGRADES.md).

## Repeatable checks

Run from the repository root with local MongoDB available. The integration, benchmark and browser fixtures use disposable databases.

| Command | Evidence |
| --- | --- |
| `npm --prefix backend test` | 53/53 unit tests passed |
| `npm --prefix backend run test:db` | 61/61 passed, including role and organization isolation, ledger review, exports and transaction cases below |
| `npm --prefix frontend run typecheck` | TypeScript passed |
| `npm --prefix backend run benchmark:1d` | 13 paths within target, three export formats downloaded |
| `npm --prefix backend run test:browser` | Production build and Edge end-to-end regression passed |

### Transaction and reporting evidence

- TC-05/16 competing requests hit the budget, stock and footprint limits independently. TC-06 simultaneous identical requests produced one receipt and audit. D45 rejected stale terms and forced audit failure rolled back the transaction.
- TC-15 rejected 50 tonnes against 20.5 remaining and accepted exactly 20.5. D48 exercised concurrent exclusion and retirement.
- TC-07 used a separate fixture with 420.5 gross. Retiring 100 at INR 1,150 left 320.5 tCO₂e and INR 1,385,000 available. Tests cover historical evidence, correction warnings and reconciliation across JSON, direct CSV and ZIP.

### Local performance after 1D-R3

Two 15,000-row quarters, 100 vendors, 100 resolved and 100 pending reviews, three projects and twelve 0.01-tonne simulations. History returned two records on page two at a page size of ten. JSON contained all 30,000 transactions and 12 retirements. After one warm-up, p95 is observation 19 of 20 sorted authenticated serial loopback timings including parsing. An owner requested the non-mutating quote and an auditor read the other paths.

| Path | p95 ms |
| --- | ---: |
| Transactions | 56.6 |
| Batches | 11.4 |
| Review queue | 11.1 |
| Review history | 10.8 |
| Overview | 96.1 |
| Categories | 58.7 |
| Vendors | 72.3 |
| Period comparison | 185.6 |
| Export preview | 95.5 |
| Organization and budget | 14.4 |
| Projects | 8.4 |
| Retirement history | 11.3 |
| Quote | 43.1 |

All passed the 500 ms threshold. Comparison was 159.7 ms in the [Phase 1C run](PHASE_1C_VERIFICATION.md) and 185.6 ms here. The changed fixture and single local run limit direct comparisons. Full downloads were timed separately once each, CSV 1374.0 ms, JSON 1436.0 ms and ZIP 1341.5 ms. The database suite measured 10,000-row uploads at 1179.1, 888.6 and 1029.6 ms, all below 5000 ms. Its separate 30,022-row Overview p95 was 71.6 ms. These measurements do not establish production capacity, concurrent throughput or performance with large receipt histories.

### Browser and usability

Edge exercised the production Next.js proxy, Express and MongoDB. The suite covered mobile role restrictions, quote cancellation, confirmation, a lost response followed by a safe retry, receipt lookup after reload, report downloads and correction warnings. Direct and proxied health checks both returned connected via `node scripts/check-health.mjs`.

The catalog/history, budget editor, blocked quote, confirmation and receipt passed page and dialog overflow and visible control label checks at 360, 390, 768, 1366 and 1920 CSS pixels. Enter opened the quote and focus stayed in the dialog on Tab. Eight existing views also passed their responsive checks. These are focused checks in one browser. Screen-reader testing, full WCAG assessment and physical-device testing remain outside this evidence. The owner confirmed the walkthrough worked as expected.
