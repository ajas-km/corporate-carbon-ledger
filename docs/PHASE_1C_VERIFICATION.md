# Phase 1C verification

**Status** — Automated checks passed. All three owner timings passed. The owner manually verified and approved Step 10. Steps 1–9 were manually verified and pushed through `115cc75` on `feat/phase-1c-review-analytics`. Results include Step 10. Step 10 was pushed at 84dbc31. [Phase 1C PR #4](https://github.com/ajas-km/corporate-carbon-ledger/pull/4) was squash-merged into main at `60a17b3` on 2026-12-23 with owner approval. Its tree matches the verified head 3420357. The owner manually verified D38–D41.

## PR #4 correction checks

The isolated rerun passed 48 unit tests, 47 database tests, TypeScript and the production Edge suite. Eight views were checked at five widths. Two sessions confirmed that a newer upload does not change the period carried into Reports. The headless walkthrough verified the analyst and auditor windows. Use the README walkthrough for manual sign-off.

All nine read p95 values were below 500 ms on 30,000 rows. Transactions 64.8 ms, batches 10.8 ms, queue 11.3 ms, history 10.4 ms, overview 66.8 ms, categories 58.8 ms, vendors 76.1 ms, comparison 159.7 ms and report preview 68.6 ms. Complete CSV, JSON and ZIP requests took 1325.3, 1323.0 and 1170.8 ms respectively. These are local measurements with 100 vendors. Prior Step 10 evidence follows.

## Functional evidence

| Area | Result |
|---|---|
| Unit and model rules | 48/48 unit tests. All five role grants, temporary sessions, input and numerical validation, estimation rules, comparison limits, and CSV escaping. |
| Database and API | 46/46 tests. Isolated MongoDB replica set. Auth, organization boundaries, ingestion, rollback, review, recalculation, read paths and reports. |
| Production build and browser | TypeScript passed. Isolated Next.js production build and Edge suite passed through the API rewrite, Express and temporary replica-set databases. |
| TC-04 | The seven-row sample starts at 836.1695 tCO₂e. INV-1006 at ₹180,400 × 0.09 kg/₹ adds 16.236 tCO₂e. Two unchanged recalculations, Overview, summed hotspot kg, comparison baseline, audit and standard JSON, direct CSV and ZIP transactions agree at 852.4055 tCO₂e. An independent Packaging assignment yields 881.2695 tCO₂e. |
| TC-07 | Fixture-only check passed. Gross 420.5, retired 100, remaining 320.5 tCO₂e. Repeat through the actual Phase 1D simulation. |
| TC-09 and TC-11 | Unauthorized foreign records return 404. Credits cannot be categorized. Exclusion and rationale checks passed. |
| TC-18 and TC-24 | Auditor quote denied with 403 and report generated with 200. Formula-like text is neutralized in CSV and negative numeric amounts remain numeric. Audit exports require separate authorization. |
| Review and traceability | Individual, deferred and bulk decisions, stale preview rejection, rollback, forced reasons, before/after evidence and unchanged manual classifications verified. The 50-invoice rehearsal verified all 50 outcomes and 50 linked history records. |
| Reports | Confirm and cancel, exact contributor scope, filter preservation, historical factors, audit details, blank scopes, independent currency totals and generation events checked. Files disclose illustrative factors, simulation and reporting limits. |

The regression suite includes three 10,000-row CSV uploads (1,020.4, 830.2 and 821.0 ms), a 25,000-row boundary test and an independent 30,022-row Overview read sample (86.3 ms p95). These use separate fixtures from the benchmark below.

## Read performance

Local Windows, Node 24.12.0, npm 11.6.2. Two 15,000-row batches for 2026-Q3 and Q4, 100 vendors, INR. Each started with 100 pending invoices. One bulk decision resolved 100 in Q3, leaving 100 pending in Q4 and 100 history entries. One warm-up and 20 serial authenticated loopback HTTP requests per path, including body parsing. The 19th sorted observation is p95. Reads use all time unless a period pair is required. No concurrent load or public network.

| Read | p95 ms |
|---|---:|
| Transactions | 54.0 |
| Batches | 11.4 |
| Review queue | 12.2 |
| Review history | 8.7 |
| Overview | 64.5 |
| Category hotspots | 52.5 |
| Vendor hotspots | 65.1 |
| Q3 to Q4 comparison | 147.9 |
| Report preview | 68.7 |

All nine passed the engineering PRD p. 49 target of less than 500 ms. The four paginated lists used 25 by default, accepted 100 and rejected 101. Batch history had only two batches. Standard full exports were timed separately once each including transfer. CSV took 1,275.5 ms, JSON 1,192.2 ms and ZIP 1,133.3 ms. These are local observations, not production capacity estimates.

## UI and accessibility

The automated Edge run checked page overflow and control labels at 360×800, 390×844, 768×1024, 1366×768 and 1920×1080 across Overview, Hotspots, Compare periods, Reports, batch history, transaction list, invoice details, Review queue and Review history. Overview also passed a 200% CSS zoom reflow check. Keyboard checks included Enter, Escape, Tab focus in the report dialog and Space to toggle invoice selection. Text labels remained available with a grayscale filter. Sampled status text contrast on white was 6.76:1 for Calculated, 5.96:1 for Excluded and 6.25:1 for Needs review.

These are targeted checks. Native browser zoom, human grayscale readability and screen reader navigation still require manual evaluation. No accessibility certification is claimed.

## Issues resolved

- Review History previously always used 25 rows. It now validates the same 1–100 limit and 25 default as the other lists.
- Clearing a multipage queue previously showed a filter warning because page 1 counted as a filter. The empty state now distinguishes pagination from user filters.
- Overview explains tCO₂e and the spend coverage denominator in context.
- Rehearsal fixes scoped the timer to the Gross estimate card and normalized the custom fixture's line endings.

## Owner verification

Use the [Step 10 walkthrough](../README.md#verify-phase-1c-step-10). The headless rehearsal ran in 0.47 s, 0.51 s and 1.87 s respectively. Automated speeds do not validate the human targets in the standalone PRD pp. 3–4.

| Task | Target | Human result |
|---|---|---|
| Sample to first gross KPI | Under 5 min | 16.22 s · Passed |
| Custom CSV to first gross KPI | Under 15 min | 56.90 s · Passed |
| Resolve 50 flagged invoices | Under 10 min | 227.93 s (3 min 47.93 s) · Passed |

The owner supplied the usability:1c terminal results from one completed run (1 passed, 0 failed). These measurements cover one participant. The owner confirmed everything worked as expected. TC-14 has runtime coverage and remains open for Phase 1E rule creation. The [production backlog](PRODUCTION_UPGRADES.md) tracks deployment, workbook limits and scale.

## Reproduce from the repository root

Run sequentially with the local replica set and Edge available. The tests use temporary databases. The browser build is separate from the regular demo.

```powershell
npm --prefix backend test
npm --prefix backend run test:db
npm --prefix backend run benchmark:1c
npm --prefix frontend run typecheck
npm --prefix backend run test:browser
```
