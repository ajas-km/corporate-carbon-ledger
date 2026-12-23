# Phase 1D verification and review notes

Steps 1–9 were owner verified through `9f1335b` on `feat/phase-1d-green-treasury`. The owner completed the [Step 10 walkthrough](../README.md#phase-1d-step-10-manual-verification).

## Proposed PR — Add simulated Green Treasury and reconcile retirement evidence across reports

Organization administrators configure one fiscal budget. Authorized users can browse illustrative projects and calculate a period-specific quote. Explicit confirmation checks current authority, terms, budget, stock and footprint together. The local provider records a simulated receipt, budget charge, inventory deduction and audit event in one transaction. Retrying the same request returns the existing receipt.

Review the transaction boundary, cross-organization access, immutable price and project snapshots, and scope of exported evidence. Simulations leave gross emissions unchanged. Corrections can make historical simulated retirements exceed gross. In that case the application preserves receipts, displays the excess and prevents additional retirement in that period. Category and vendor filters omit organization-wide balances.

The demo requires a MongoDB replica set. D42–D49 govern this scope. No payment, external registry, real credit ownership, certificate PDF or verified offset claim is included. Production controls remain in [production upgrades](PRODUCTION_UPGRADES.md).

## Repeatable checks

Run from the repository root with local MongoDB available. The integration, benchmark and browser fixtures use disposable databases.

| Command | Evidence |
| --- | --- |
| `npm --prefix backend test` | 49/49 unit tests passed |
| `npm --prefix backend run test:db` | 61/61 passed, including role and organization isolation, ledger review, exports and transaction cases below |
| `npm --prefix frontend run typecheck` | TypeScript passed |
| `npm --prefix backend run benchmark:1d` | 13 paths within target, three export formats downloaded |
| `npm --prefix backend run test:browser` | Production build and Edge end-to-end regression passed |

### Transaction and reporting evidence

- TC-05/16 competing requests hit the budget, stock and footprint limits independently. TC-06 simultaneous identical requests produced one receipt and audit. D45 rejected stale terms and forced audit failure rolled back the transaction.
- TC-15 rejected 50 tonnes against 20.5 remaining and accepted exactly 20.5. D48 exercised concurrent exclusion and retirement.
- TC-07 used a separate fixture with 420.5 gross. Retiring 100 at INR 1,150 left 320.5 tCO₂e and INR 1,385,000 available. Tests cover historical evidence, correction warnings and reconciliation across JSON, direct CSV and ZIP.

### Local performance

Two 15,000-row quarters, 100 vendors, 100 resolved and 100 pending reviews, three projects and twelve 0.01-tonne simulations. History returned two records on page two at a page size of ten. JSON contained all 30,000 transactions and 12 retirements. After one warm-up, p95 is observation 19 of 20 sorted authenticated serial loopback timings including parsing. An owner requested the non-mutating quote and an auditor read the other paths.

| Path | p95 ms |
| --- | ---: |
| Transactions | 76.1 |
| Batches | 11.0 |
| Review queue | 13.7 |
| Review history | 10.8 |
| Overview | 91.8 |
| Categories | 58.2 |
| Vendors | 75.0 |
| Period comparison | 177.7 |
| Export preview | 99.0 |
| Organization and budget | 7.2 |
| Projects | 8.4 |
| Retirement history | 11.6 |
| Quote | 43.8 |

All passed the 500 ms threshold. Comparison was 159.7 ms in the [Phase 1C run](PHASE_1C_VERIFICATION.md) and 177.7 ms here. The changed fixture and single local run limit direct comparisons. Full downloads were timed separately once each, CSV 1445.8 ms, JSON 1403.5 ms and ZIP 1270.9 ms. The database suite measured 10,000-row uploads at 1446.5, 1029.7 and 1033.7 ms, all below 5000 ms. Its separate 30,022-row Overview p95 was 75.8 ms. These measurements do not establish production capacity, concurrent throughput or performance with large receipt histories.

### Browser and usability

Edge exercised the production Next.js proxy, Express and MongoDB. The suite covered mobile role restrictions, quote cancellation, confirmation, a lost response followed by a safe retry, receipt lookup after reload, report downloads and correction warnings. Direct and proxied health checks both returned connected via `node scripts/check-health.mjs`.

The catalog/history, budget editor, blocked quote, confirmation and receipt passed page and dialog overflow and visible control label checks at 360, 390, 768, 1366 and 1920 CSS pixels. Enter opened the quote and focus stayed in the dialog on Tab. Eight existing views also passed their responsive checks. These are focused checks in one browser. Screen-reader testing, full WCAG assessment and physical-device testing remain outside this evidence. The owner confirmed the walkthrough worked as expected.
