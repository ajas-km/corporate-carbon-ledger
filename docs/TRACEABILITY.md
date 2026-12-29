# Phase 1 verification matrix

[Phase 1E Step 1](PHASE_1E_VERIFICATION.md) provides partial PR-UX-01/02, PR-ACC-02/03, PR-SEC-07 and FR-OAD-04 evidence for permission-based navigation and scoped directory reads. Owner verified Step 1. The owner verified all 14 checkpoints through local acceptance. TC-14 passed Step 8 automated and owner checks. Combined TC-08 passed the Step 13 automated rehearsal and owner verification.

[Phase 1B PR #2](https://github.com/ajas-km/corporate-carbon-ledger/pull/2) was squash-merged into main at `35d6894` on 2026-12-22 with owner approval. TC-11 passed for individual decisions. TC-18 export passed in Phase 1C Step 9. TC-14 creation and runtime are covered by the Phase 1E Step 8 API checks.

[Phase 1C PR #4](https://github.com/ajas-km/corporate-carbon-ledger/pull/4) was squash-merged into main at `60a17b3` on 2026-12-23 with owner approval. TC-07 repeated successfully through simulated retirement in Phase 1D Step 9. [Step 10 evidence](PHASE_1D_VERIFICATION.md) covers TC-05/06/07/15/16, access isolation, exports, responsive layouts and performance. Owner verified Step 10.

Each **page + ID** identifies one check. S refers to the 49-page standalone PRD and E to the 60-page consolidated v4.0. Page numbers use the printed page where the entry begins. The standalone catalogue reuses 16 functional IDs from pages 11–14 on pages 33–37. Test both meanings independently.

The table covers 254 source entries. Seven P2 entries are deferred. The remaining 247 include overlapping goals, requirements, scenarios and tests. They are not 247 separate features. A dash indicates no assigned priority. The approved plan includes P0 and P1 despite the narrower minimum release language on S30.

## How to verify

Use the [build checklist](../IMPLEMENTATION_PLAN.md#build-sequence-and-exit-tests). Each row gives the primary task, test action and expected result. Run dependent checks again at 1E. Replace Pending with a link to sanitized evidence and the tested commit. Use assertions and database comparisons for API work, screen recordings or screenshots for UI work and timed logs for benchmarks. The [local acceptance run](RUN_LOG.md#phase-1e-step-14--local-acceptance) passed. Production approval remains separate.

| Task | Work and verification |
| --- | --- |
| 1A | Identity, model safeguards, tenant isolation and shared navigation. Try each role and a second tenant. |
| 1B | Ingestion, cleaning, classification and arithmetic. Reconcile source rows and stored snapshots. |
| 1C | Review, reports and analytics. Compare before and after totals, exports and history. |
| 1D | Treasury. Compare inventory, funds, receipt and emissions under success, failure and concurrency. |
| 1E | Governance and release. Check permissions, audit records and full regression. |

## Decision record

See [D1–D6](DECISIONS.md) for the approved interpretation of S23–24, S36–39, S43, E5, E21–24 and E48. Include the extra checks for first-login password changes and per-row reasons in 1A and 1C. Confirm detailed administration API contracts and audit export fields before their implementation.

## Reference calculations

Use a clean test organization per scenario. E53–54 gives the seven-row fixture. Five calculated rows total 836.1695 tCO₂e, with ₹15,41,650 calculated out of ₹17,22,050 eligible spend (89.52%). One row is excluded and INV-1006 awaits review.

- **Demo path (S10, E54)** — Professional services adds ₹1,80,400 × 0.09 kg/₹ = 16,236 kg. Expect 852.4055 tCO₂e.
- **TC-04 (E50)** — Use a fresh copy for packaging. With the E54 sample packaging factor of 0.25 kg/₹, expect an additional 45.1 tCO₂e and a total of 881.2695 tCO₂e. This is a derived check. Do not apply both outcomes to the same run.

## Cross-cutting checks without individual source IDs

| Source | Task | Test and expected result | Evidence |
| --- | --- | --- | --- |
| S3–4 | 1C | Time first baseline from login. Sample under 5 minutes and custom CSV under 15 minutes. Resolve a 50-row queue in under 10 minutes. | [All three owner timings passed](PHASE_1C_VERIFICATION.md#owner-verification) |
| S4 | 1B | Measure initial spend coverage against 80% on representative data. Record fixture results separately from business validation. | 89.52% sample. Representative ledger validation remains open. |
| E48–49 | 1B | Process 10,000 rows in under 5 seconds. Retain six decimals internally and verify money to two and displayed tonnes to four. | [Step 8 passed](RUN_LOG.md#phase-1b-step-8-integration-testing), median 920.1 ms on local synthetic CSV |
| E49 | 1C | Measure dashboard and list read p95 below 500 ms on a documented typical dataset. Verify default page size 25 and maximum 100. | [Nine reads passed on 30,000 rows, including pagination](PHASE_1C_VERIFICATION.md#read-performance) |
| S4, E49 | 1E | Match every mutation to actor and before/after audit evidence. Trace request IDs end to end without secrets in logs. | [Event and trace checks](LOCAL_ACCEPTANCE.md#evidence-guide). No independent completeness certification. |
| S26, S40–43, E49 | 1E | Walk upload, review, overview and checkout on desktop and tablet. Verify feedback, recovery, focus, labels, contrast and non-color status cues. | Edge accessibility and treasury layout checks. [Owner walkthrough](LOCAL_ACCEPTANCE.md) passed. |
| S30, S44–47 | 1E | Rehearse role-specific handoff, disclose illustrative values and retention limits, and show that suspension preserves history. | [Step 4 automated preservation](PHASE_1E_VERIFICATION.md). Five-role rehearsal and owner walkthrough passed |
| S10, E48–51 | 1E | Verify health, origin checks, rate limits and security controls. Run all 25 tests on a replica set with zero skips and zero critical dependency findings. | [Step 14 run](RUN_LOG.md#phase-1e-step-14--local-acceptance) |
| E49, E51–52 | Later | Verify daily snapshots, recovery and hosting configuration before cloud release. | Deferred |

## Product goals

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S3 | PG-01 | - | 1B | Import spend → see a Scope 3 estimate tied to the period | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S3 | PG-02 | - | 1B | Inspect cleaned spend → tax and exclusions reconcile to source | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S3 | PG-03 | - | 1C | Resolve an ambiguous row → reviewer and outcome remain traceable | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S3 | PG-04 | - | 1C | Rank vendors and categories → highest emissions appear first | Step 7 implemented and owner verified |
| S3 | PG-05 | - | 1D | Simulate retirement → enforce budget and preserve gross | Step 9 owner verified. |

## Core functional requirements

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S11 | FR-ING-01 | P0 | 1B | Submit CSV, JSON and sample → accept valid inputs up to 10 MB and 25,000 rows | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-ING-02 | P0 | 1B | Submit two batches → distinct codes and traceable metadata | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-ING-03 | P0 | 1B | Omit date, vendor or amount or corrupt a number → explain failure and preserve prior batches | Passed including [numeric overflow, precision and no-write regressions](RUN_LOG.md#phase-1b-numeric-validation-fixes) |
| S11 | FR-ING-04 | P0 | 1B | Repeat a row within and across uploads → SHA-256 distinguishes occurrences and flags replay | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-ING-05 | P1 | 1B | Load bundled sample → same processing path as upload | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-CLN-01 | P0 | 1B | Toggle tax exclusion → subtract tax only when enabled and floor at zero | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-CLN-02 | P0 | 1B | Submit standalone remittance → exclude with reason and zero contribution | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-CLN-03 | P0 | 1B | Upload credit and zero → review required without emissions | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-CLN-04 | P0 | 1B | Supply currency or leave blank → use row then batch default, never convert | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S11 | FR-CLN-05 | P0 | 1B | Combine overlapping conditions → duplicate, exclusion, nonpositive, tax, mapping and factor checks run in order | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S12 | FR-CLS-01 | P0 | 1B | Tie rule priorities → tenant wins tie and first active match wins | [Step 5 backend passed](../backend/test/classification.test.js) |
| S12 | FR-CLS-02 | P0 | 1B | Try phrases and substrings → normalized whole words match without partial hits | [Step 5 backend passed](../backend/test/classification.test.js) |
| S12 | FR-CLS-03 | P0 | 1B | Compare 0.75, lower and absent matches → only first qualifies automatically | [Step 5 backend passed](../backend/test/classification.test.js) |
| S12 | FR-CAL-01 | P0 | 1B | Vary region, category, currency and period end → latest applicable active factor wins | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S12 | FR-CAL-02 | P0 | 1B | Multiply cleaned spend by factor → snapshot calculation and convert kg to tonnes | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S12 | FR-CAL-03 | P0 | 1B | Sum fixture rows → counts, spend and emissions reconcile to Appendix A.3 | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S12 | FR-REV-01 | P0 | 1C | Filter by batch, status, category, vendor and text → only matching transactions appear | Step 1 pending queue uses fixed NEEDS_REVIEW with batch code, period, category, currency, vendor and search. Owner verified |
| S12 | FR-REV-02 | P0 | 1C | Categorize or exclude a pending row → update result and batch | Step 2 owner verified. See RUN_LOG |
| S13 | FR-REV-03 | P0 | 1C | Inspect edited row → manual source, actor, timestamp and audit retained | Step 2 owner verified. See RUN_LOG |
| S13 | FR-REV-04 | P0 | 1C | Include credit in bulk categorization → reject whole set, permit exclusion | Step 3 API passed. Owner verified |
| S13 | FR-REV-05 | P1 | 1C | Recalculate → refresh factors, preserve manual mappings unless explicitly forced and retain exclusions | Step 4 automated checks passed. Owner verified |
| S13 | FR-ANL-01 | P0 | 1C | Compare before and after retirement → gross, retired and remaining stay distinct | Step 5 API owner verified. Step 6 dashboard owner verified |
| S13 | FR-ANL-02 | P0 | 1C | Rank categories → descending totals with shares and cumulative percentages | Step 7 implemented and owner verified |
| S13 | FR-ANL-03 | P1 | 1C | Vary vendor spelling and case → normalized totals include counts and spend | Step 7 implemented and owner verified |
| S13 | FR-ANL-04 | P1 | 1C | Export as each role → scoped CSV and JSON reconcile to results | Step 9 implemented and owner verified |
| S13 | FR-TRS-01 | P0 | 1D | Set allocation, currency and fiscal year → remaining equals allocation less spent, floored at zero | Step 1 API owner verified. Step 2 UI owner verified. |
| S13 | FR-TRS-02 | P0 | 1D | Filter eligible projects and request quote → correct cost with no inventory or budget change | Step 3 catalog API owner verified. Step 4 filters owner verified. Step 5 quote API owner verified. Step 6 preview owner verified. |
| S13 | FR-TRS-03 | P0 | 1D | Confirm eligible purchase → atomic deductions, simulated certificate and audit | Step 7 isolated API tests passed. Owner verified. |
| S14 | FR-TRS-04 | P1 | 1D | Trace catalog and retirement calls → simulated provider adapter handles both | Step 3 catalog adapter owner verified. Step 7 execution adapter owner verified. |
| S14 | FR-ADM-01 | P0 | 1E | Publish replacement factor → preserve historical snapshots | [Step 6 API](PHASE_1E_VERIFICATION.md), owner verified, [Step 7 UI](PHASE_1E_VERIFICATION.md) owner verified |
| S14 | FR-ADM-02 | P1 | 1E | Edit scoped category and exclusion rules → validate patterns and priority | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified |
| S14 | FR-ADM-03 | P1 | 1E | Change simulated catalog as system admin → eligible listings update | [Step 10 project API](PHASE_1E_VERIFICATION.md), owner verified, [Step 11 UI and checkout](PHASE_1E_VERIFICATION.md) owner verified |
| S14 | FR-ADM-04 | P0 | 1E | Create and change user roles → enforce tenant and last-admin limits | [Steps 2–3 access and provisioning](PHASE_1E_VERIFICATION.md), Step 3 owner verified |
| S14 | FR-ADM-05 | P1 | 1E | Inspect change history → scoped immutable events show before and after | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |

## Role and workflow stories

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S15 | US-101 | P0 | 1A | Register → create organization, first ORG_ADMIN and signed-in session | [API and UI passed](RUN_LOG.md#step-6-authentication-screens) |
| S15 | US-102 | P0 | 1A | Sign in and reload → session restores identity and permissions | [Identity, permissions and UI passed](RUN_LOG.md#step-6-authentication-screens) |
| S15 | US-103 | P0 | 1A | Suspend signed-in account → login and old cookie return 403 | [Passed at Step 4](RUN_LOG.md#step-4-authentication-api) |
| S15 | US-104 | P0 | 1A | Analyst attempts retirement and factor creation → both denied before write | [Passed at Step 5](RUN_LOG.md#step-5-role-based-access-control) |
| S15 | US-105 | P0 | 1A | Fetch another tenant’s batch or row → 404 without details | [Passed at Step 5](RUN_LOG.md#step-5-role-based-access-control) |
| S15 | US-106 | P0 | 1A | Auditor reads reports and attempts changes → reads succeed and writes fail | [Passed in Step 9](RUN_LOG.md#phase-1c-step-9--reports-and-exports) |
| S15 | US-107 | P1 | 1A | Remove sole active org admin → reject without changing membership | [Passed at Step 5](RUN_LOG.md#step-5-role-based-access-control) |
| S15 | US-201 | P0 | 1B | Upload valid ledger as analyst → return batch and counts | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S16 | US-202 | P0 | 1B | Mix taxed invoice and remittance → strip invoice tax and exclude remittance | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S16 | US-203 | P0 | 1B | Re-upload identical file → mark duplicates without increasing gross | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S16 | US-204 | P0 | 1B | Categorize credit → reject and allow exclusion only | [Step 14](LOCAL_ACCEPTANCE.md) · TC-11 credit rejection and exclusion |
| S16 | US-205 | P0 | 1B | Use USD with INR-only factors → review without conversion | TC-12 passed |
| S16 | US-206 | P1 | 1B | Load sample → seven rows and one pending | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S16 | US-301 | P0 | 1B | Match multiple rules → first priority match determines confidence outcome | [Step 5 backend passed](../backend/test/classification.test.js) |
| S16 | US-302 | P0 | 1C | Resolve one row → recalculate and record reviewer | Step 2 owner verified. See RUN_LOG |
| S16 | US-303 | P1 | 1C | Bulk review 15 rows → atomic update, one rollup and one bulk event | Step 3 isolated 15-row case and injected rollback passed. Owner verified |
| S16 | US-304 | P1 | 1C | Recalculate after rule update → refresh automatic decisions and respect manual override flag | Step 4 automated checks passed. Owner verified |
| S17 | US-401 | P0 | 1C | Enter 420.5 gross and 100 retired → display 320.5 remaining separately | Step 5 API owner verified. Step 6 dashboard owner verified |
| S17 | US-402 | P0 | 1C | Drill into Pareto chart → source rows reconcile with selected share | Step 7 implemented and owner verified |
| S17 | US-403 | P1 | 1C | Export selected period → scoped downloadable results | Step 9 implemented and owner verified |
| S17 | US-501 | P0 | 1D | Set budget as treasury manager → show available balance | Step 1 API owner verified. Step 2 UI owner verified. |
| S17 | US-502 | P0 | 1D | Confirm permitted retirement → unique receipt and atomic accounting | Step 7 isolated API tests passed. Owner verified. |
| S17 | US-503 | P0 | 1D | Exceed funds or stock → reject without partial changes | Step 7 isolated API tests passed. Owner verified. |
| S17 | US-504 | P0 | 1D | Exceed remaining footprint → block retirement | Step 7 isolated API tests passed. Owner verified. |
| S18 | US-601 | P0 | 1E | Publish next factor version → historical rows retain original basis | [Step 6 API](PHASE_1E_VERIFICATION.md), owner verified, [Step 7 UI](PHASE_1E_VERIFICATION.md) owner verified |
| S18 | US-602 | P1 | 1E | Edit rules and project catalog → enforce scope and log changes | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified, [Step 10 project API](PHASE_1E_VERIFICATION.md) owner verified, [Step 11 UI and checkout](PHASE_1E_VERIFICATION.md) owner verified |
| S18 | US-603 | P1 | 1E | Submit backreference or pattern over 120 characters → 400 without saving | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified |

## Product catalogue

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S23 | PR-ACC-01 | P0 | 1A | Open protected page anonymously → no organization data exposed | [Step 14](LOCAL_ACCEPTANCE.md) · TC-01 and anonymous Edge redirect |
| S23 | PR-ACC-02 | P0 | 1A | Switch tenant identifiers → data, actions and reports stay scoped | [Step 14](LOCAL_ACCEPTANCE.md) · TC-09, TC-18 and scoped export tests |
| S23 | PR-ACC-03 | P0 | 1A | Attempt restricted action → useful denial without sensitive detail | [Step 14](LOCAL_ACCEPTANCE.md) · TC-02 and TC-18 role denials |
| S23 | PR-ACC-04 | P0 | 1A | Suspend or demote final administrator → blocked | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S23 | PR-ACC-05 | P1 | 1E | Provision, activate and suspend tenant users → scoped roles and audited changes | [Steps 2–3 access and provisioning](PHASE_1E_VERIFICATION.md), Step 3 owner verified |
| S23 | PR-LED-01 | P0 | 1B | Submit supported ledger for a period → see scoped batch | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S23 | PR-LED-02 | P0 | 1B | Supply invalid required field → identify row and correction | Step 8 HTTP validation passed |
| S23 | PR-LED-03 | P0 | 1B | Mix row outcomes → show each status separately | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S24 | PR-LED-04 | P0 | 1B | Inspect processed row → compare original and cleaned values | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S24 | PR-LED-05 | P1 | 1B | Replay input → visible duplicate warning | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S24 | PR-CAL-01 | P0 | 1B | Process eligible spend → show category or explicit review reason | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S24 | PR-CAL-02 | P0 | 1B | Inspect estimate → show factor source, version and unit | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S24 | PR-CAL-03 | P0 | 1B | Update factor → past basis preserved until deliberate recalculation | TC-20 and Step 4 factor refresh with historical snapshots passed |
| S24 | PR-CAL-04 | P0 | 1C | Compare estimates and offsets → three distinct totals | Step 5 API owner verified. Step 6 dashboard owner verified |
| S24 | PR-CAL-05 | P1 | 1C | Correct mapping → retain explanation and revised outcome | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S24 | PR-GOV-01 | P0 | 1C | Switch period → KPIs, coverage and backlog update together | Step 5 API owner verified. Step 6 dashboard owner verified |
| S24 | PR-GOV-02 | P0 | 1D | View simulation → distinguish from emissions calculation | Step 9 owner verified. |
| S24 | PR-GOV-03 | P0 | 1E | Change platform factors → system role required | [Step 6 API](PHASE_1E_VERIFICATION.md), owner verified, [Step 7 UI](PHASE_1E_VERIFICATION.md) owner verified |
| S24 | PR-GOV-04 | P0 | 1E | Manage tenant users → no global privileges | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S25 | PR-GOV-05 | P1 | 1E | Edit mapping → show scope and audit change | [Step 14](LOCAL_ACCEPTANCE.md) · Steps 8–9 scoped rules and audit history |
| S25 | PR-UX-01 | P0 | 1A | Navigate pages → organization, period and role remain clear | [Step 14](LOCAL_ACCEPTANCE.md) · Five-role headers and period navigation |
| S25 | PR-UX-02 | P0 | 1A | Inspect each primary page → next permitted action obvious | [Step 14](LOCAL_ACCEPTANCE.md) · Role-specific controls in Edge |
| S25 | PR-UX-03 | P0 | 1C | Compare statuses across views → consistent names and cues | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S25 | PR-UX-04 | P0 | 1A | Exercise empty, loading, success, warning and failure states → clear next action | [Step 14](LOCAL_ACCEPTANCE.md) · Empty period, invalid upload, 503 retry and receipt recovery |
| S25 | PR-UX-05 | P0 | 1A | Use keyboard and screen reader → controls labeled and reachable | [Keyboard and label checks](PHASE_1C_VERIFICATION.md#ui-and-accessibility). Step 14 owner verified. No separate screen-reader report recorded |
| S25 | PR-UX-06 | P1 | 1C | Open details and return → retain filters | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S25 | PR-UX-07 | P1 | 1C | Inspect ambiguous terms → contextual guidance available | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S26 | PR-RPT-01 | P0 | 1C | Compare dashboard and export → same selected scope | Step 9 implemented and owner verified |
| S27 | PR-RPT-02 | P0 | 1C | Leave pending rows → report coverage and unresolved count | Step 9 implemented and owner verified |
| S27 | PR-RPT-03 | P0 | 1C | Inspect downloaded report → method and limitations present | Step 9 implemented and owner verified |
| S27 | PR-RPT-04 | P0 | 1D | Inspect treasury UI and export → simulated label on both | Step 9 owner verified. |
| S27 | PR-RPT-05 | P1 | 1C | Compare periods → warn about incompatible bases | Step 8 implemented and owner verified |
| S27 | PR-RPT-06 | P1 | 1C | Read operational report → external use limitations visible | Step 9 implemented and owner verified |

## Standalone acceptance scenarios

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S28 | AC-01 | - | 1B | Upload valid file → scoped summary appears | [Step 14](LOCAL_ACCEPTANCE.md) · TC-03 and sample UI |
| S28 | AC-02 | - | 1B | Omit required value → actionable validation | Step 8 HTTP validation passed |
| S28 | AC-03 | - | 1B | Submit ambiguous description → review without estimated contribution | [Step 14](LOCAL_ACCEPTANCE.md) · TC-03 unresolved INV-1006 and TC-13 |
| S29 | AC-04 | - | 1B | Open calculated row → inspect factor and unit | [Step 14](LOCAL_ACCEPTANCE.md) · INV-1001 rate, effective dates and kg in Edge |
| S29 | AC-05 | - | 1B | Publish later factor → prior result remains explainable | [Step 14](LOCAL_ACCEPTANCE.md) · TC-20 historic v1 and new v2 snapshots |
| S29 | AC-06 | - | 1C | Exclude transaction → reason and actor recorded | Step 2 owner verified. See RUN_LOG |
| S29 | AC-07 | - | 1C | Change period → only permitted organization data shown | Scoped API and Step 6 period navigation tested |
| S29 | AC-08 | - | 1C | Open category → underlying rows match total | Step 7 implemented and owner verified |
| S29 | AC-09 | - | 1C | Export incomplete batch → disclose incomplete coverage | Step 9 implemented and owner verified |
| S29 | AC-10 | - | 1C | Read methodology → identify spend estimate limits | Step 12 disclosure owner verified and included in Step 14 |
| S29 | AC-11 | - | 1C | Compare compatible periods → consistent metrics and scope | Step 8 implemented and owner verified |
| S29 | AC-12 | - | 1C | Navigate in grayscale by keyboard → statuses understandable | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S29 | AC-13 | - | 1D | Open treasury → simulation warning visible | Step 8 owner verified. |
| S29 | AC-14 | - | 1D | Request above available funds → unchanged balance | Step 7 isolated API tests passed. Owner verified. |
| S29 | AC-15 | - | 1D | Add simulated retirement → gross unchanged | Step 7 isolated API tests passed. Owner verified. |
| S29 | AC-16 | - | 1E | Edit tenant user → enforce scope and log actor | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S30 | AC-17 | - | 1E | Change global configuration → system action visible in audit | [Step 14](LOCAL_ACCEPTANCE.md) · TC-08 and Step 11 project evidence |
| S30 | AC-18 | - | 1E | Remove last administrator → refused | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |

## Detailed feature controls

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S33 | FR-ING-01 | P0 | 1B | Omit period → require selection before upload | HTTP omission rejected in Step 8 |
| S33 | FR-ING-02 | P0 | 1B | Inspect batch → submitter, file, time, period and status visible | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S33 | FR-ING-03 | P0 | 1B | Open each rejected record → identify failed field or condition | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S33 | FR-ING-04 | P0 | 1B | Inspect row → authorized users can trace original values | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S33 | FR-ING-05 | P0 | 1B | Fail processing → no completed status or misleading total | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S33 | FR-ING-06 | P0 | 1B | Count all outcomes → summary reconciles to submitted rows | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S33 | FR-ING-07 | P1 | 1C | Request reprocessing → explicit authorized action with trace | Step 4 automated checks passed. Owner verified |
| S33 | FR-ING-08 | P1 | 1B | Repeat submission in same scope → flag suspected duplicate | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S33 | FR-ING-09 | P1 | 1B | Open upload form → show format and quality rules before submission | Owner verified Step 1 at e47f3cb |
| S33 | FR-ING-10 | P2 | Later | Reusable finance templates | Deferred |
| S34 | FR-CLS-01 | P0 | 1B | Compare equivalent inputs → same category and visible rationale | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S34 | FR-CLS-02 | P0 | 1B | Remove match or lower confidence → explain unresolved state | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S34 | FR-CLS-03 | P0 | 1C | Review row → allow valid classification, reasoned exclusion or deferral with impact summary | Step 2 owner verified. See RUN_LOG |
| S34 | FR-CLS-04 | P0 | 1C | Reprocess edited row → manual decision retained by default | Step 4 automated checks passed. Owner verified |
| S34 | FR-CLS-05 | P0 | 1C | Open queue → explain why each item needs attention | Step 1 inspection owner verified |
| S34 | FR-CLS-06 | P1 | 1E | Manage tenant rules → administrator scope enforced | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified |
| S34 | FR-CLS-07 | P1 | 1E | Deactivate rule → history remains available | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified |
| S34 | FR-CLS-08 | P1 | 1C | Age pending items → visible queue age and volume | Step 1 import age and pending count owner verified. Step 12 filtered overdue warnings owner verified |
| S34 | FR-CLS-09 | P2 | Later | Related rule suggestions | Deferred |
| S34 | FR-FAC-01 | P0 | 1B | Remove amount, mapping or factor → no unsupported estimate | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S34 | FR-FAC-02 | P0 | 1B | Inspect calculation → factor basis traceable | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S34 | FR-FAC-03 | P0 | 1B | Change active factor → previous calculation remains intact | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S35 | FR-FAC-04 | P0 | 1B | Compare views → kg and tonnes labeled consistently | [Step 14](LOCAL_ACCEPTANCE.md) · TC-03 and invoice detail versus dashboard |
| S35 | FR-FAC-05 | P0 | 1B | Use zero, credit or incompatible basis → prevent unsupported calculation | [Step 14](LOCAL_ACCEPTANCE.md) · TC-11, TC-12 and cleaning tests |
| S35 | FR-FAC-06 | P1 | 1E | Schedule future factor → inactive before effective period | [Step 6 API](PHASE_1E_VERIFICATION.md), owner verified, [Step 7 UI](PHASE_1E_VERIFICATION.md) owner verified |
| S35 | FR-FAC-07 | P1 | 1C | Open aggregate → explain estimation method | Step 6 overview discloses calculation basis. Step 7 source rows expose factor detail |
| S35 | FR-FAC-08 | P2 | Later | Activity-based overrides | Deferred |
| S35 | FR-ANL-01 | P0 | 1C | Load overview → show gross, coverage, review and mitigation context | Step 5 API owner verified. Step 6 dashboard owner verified |
| S35 | FR-ANL-02 | P0 | 1C | Select top supplier or category → drill through to supporting rows | Step 7 implemented and owner verified |
| S35 | FR-ANL-03 | P0 | 1C | Compare empty scope with zero result → distinct labels | Step 5 API owner verified. Step 6 dashboard owner verified |
| S35 | FR-ANL-04 | P0 | 1C | Switch scope → visible organization and period | Step 7 implemented and owner verified |
| S35 | FR-ANL-05 | P0 | 1C | Leave data unresolved → material limitations displayed | Step 7 implemented and owner verified |
| S35 | FR-ANL-06 | P1 | 1C | Apply approved filters → charts and totals agree | Step 7 implemented and owner verified |
| S36 | FR-ANL-07 | P1 | 1C | Compare dissimilar periods → show comparability limits | Step 8 implemented and owner verified |
| S36 | FR-ANL-08 | P1 | 1C | Rank contributors → explain basis without implying causation | Step 7 implemented and owner verified |
| S36 | FR-ANL-09 | P2 | Later | Saved report views | Deferred |
| S36 | FR-EXP-01 | P0 | 1C | Export filtered results → include tenant, period, timestamp, method and limitations | Step 9 implemented and owner verified |
| S36 | FR-EXP-02 | P0 | 1C | Export mixed outcomes → distinguish gross, exclusions, pending and simulation | Step 9 implemented and owner verified |
| S36 | FR-EXP-03 | P0 | 1C | Export sample → warn that factors require replacement | Step 9 implemented and owner verified |
| S36 | FR-EXP-04 | P0 | 1C | Inspect report labels → no assurance or certification claim | Step 9 implemented and owner verified |
| S36 | FR-EXP-05 | P1 | 1C | Request audit export → enforce governance permissions | Step 9 implemented and owner verified |
| S36 | FR-EXP-06 | P1 | 1C | Export sensitive data → trace scope and actor in audit | Step 9 implemented and owner verified |
| S36 | FR-EXP-07 | P2 | Later | Report templates | Deferred |
| S36 | FR-TRS-01 | P0 | 1D | Inspect budget → separate governance from gross emissions | Step 9 owner verified. |
| S36 | FR-TRS-02 | P0 | 1D | Browse catalog → simulated status apparent | Step 4 UI owner verified |
| S37 | FR-TRS-03 | P0 | 1D | Cancel confirmation → no retirement recorded | Step 6 owner verified. Step 8 cancellation owner verified. |
| S37 | FR-TRS-04 | P0 | 1D | Exceed permitted balance or quantity → block execution | Step 7 isolated API tests passed. Owner verified. |
| S37 | FR-TRS-05 | P0 | 1D | Retrieve receipt → unique reference linked to audit | Step 8 owner verified. |
| S37 | FR-TRS-06 | P0 | 1D | Record mitigation → original gross remains visible | Step 9 owner verified. |
| S37 | FR-TRS-07 | P1 | 1D | Filter history → retrieve scoped past simulations | Step 8 owner verified. |
| S37 | FR-TRS-08 | P2 | Later | Verified provider integration | Deferred |
| S37 | FR-SAD-01 | P0 | 1E | Manage organizations and users → platform-only access with audit | [Step 4 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S37 | FR-SAD-02 | P0 | 1E | Edit global factor metadata → governed availability and history | [Step 6 API](PHASE_1E_VERIFICATION.md), owner verified, [Step 7 UI](PHASE_1E_VERIFICATION.md) owner verified |
| S37 | FR-SAD-03 | P0 | 1E | Change global rules and catalog → tenant roles cannot override platform settings | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified, [Step 10 project API](PHASE_1E_VERIFICATION.md) owner verified, [Step 11 UI and checkout](PHASE_1E_VERIFICATION.md) owner verified |
| S37 | FR-SAD-04 | P0 | 1E | Investigate platform event → authorized cross-tenant audit access | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| S37 | FR-SAD-05 | P0 | 1E | Change platform setting → controlled and recorded | [Step 12](PHASE_1E_VERIFICATION.md) owner verified |
| S37 | FR-SAD-06 | P1 | 1E | Suspend organization → block access and retain history | [Step 4 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S37 | FR-SAD-07 | P1 | 1E | Inspect expiring settings → identify items due for review | [Step 12](PHASE_1E_VERIFICATION.md) owner verified |
| S38 | FR-OAD-01 | P0 | 1E | Attempt global role grant as org admin → denied | [Steps 2–3 access and provisioning](PHASE_1E_VERIFICATION.md), Step 3 owner verified |
| S38 | FR-OAD-02 | P0 | 1E | Edit reporting settings → changes restricted to own organization | [Step 5 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S38 | FR-OAD-03 | P0 | 1E | Edit local rule → other tenants unaffected | [Step 8 rule API](PHASE_1E_VERIFICATION.md), owner verified. Step 9 UI owner verified |
| S38 | FR-OAD-04 | P0 | 1E | Inspect organization audit → no foreign records | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| S38 | FR-OAD-05 | P0 | 1E | Demote last active org admin → no change | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S38 | FR-OAD-06 | P1 | 1C | View tenant quality indicators → backlog matches review queue | Step 5 API owner verified. Step 6 dashboard owner verified |
| S38 | FR-AUD-01 | P0 | 1E | Perform material actions → identify actor, target and changes | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| S38 | FR-AUD-02 | P0 | 1E | Inspect event → readable description of impact | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| S38 | FR-AUD-03 | P0 | 1E | Inspect routine audit → mask unnecessary sensitive values | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| S38 | FR-AUD-04 | P1 | 1E | Filter by period, actor, action and target → matching events only | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| S38 | FR-AUD-05 | P1 | 1E | Compare manual, configuration and automated actions → provenance distinguishable | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |

## Business rules

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S38 | BR-01 | - | 1B | Omit period → no contribution to period totals | [Step 14](LOCAL_ACCEPTANCE.md) · Required period validation in ledger.js and ingestion tests |
| S39 | BR-02 | - | 1B | Mix eligible and unsupported rows → only calculated amounts count | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| S39 | BR-03 | - | 1B | Submit weak match → hold for review | [Step 14](LOCAL_ACCEPTANCE.md) · Below-threshold classification and queue tests |
| S39 | BR-04 | - | 1C | Exclude row → require and preserve reason | Step 2 owner verified. See RUN_LOG |
| S39 | BR-05 | - | 1C | Manually classify → retain reviewer and rationale | Step 2 owner verified. See RUN_LOG |
| S39 | BR-06 | - | 1C | Change rules → no retroactive changes without explicit reprocessing | Step 4 automated checks passed. Owner verified |
| S39 | BR-07 | - | 1C | Inspect and export calculation → factor basis available | Step 9 implemented and owner verified |
| S39 | BR-08 | - | 1A | Request foreign records → no access | [Step 14](LOCAL_ACCEPTANCE.md) · TC-09 foreign batch and transaction checks |
| S39 | BR-09 | - | 1A | Attempt final admin removal → organization retains administrator | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S39 | BR-10 | - | 1D | Exceed budget or footprint → reject | Step 7 isolated API tests passed. Owner verified. |
| S39 | BR-11 | - | 1D | Inspect receipt → no real credit ownership claim | Step 8 owner verified. |
| S39 | BR-12 | - | 1D | Retire simulated tonnes → gross unchanged | Step 7 isolated API tests passed. Owner verified. |
| S39 | BR-13 | - | 1C | Open report → scope, period, methodology and coverage present | Step 9 implemented and owner verified |
| S39 | BR-14 | - | 1C | Inspect demo data → illustrative status prevents external-use confusion | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S39 | BR-15 | - | 1E | Review scope and consequences before confirming a high-impact admin action. Cancel without applying changes. | [Step 2 user access](PHASE_1E_VERIFICATION.md#step-2--existing-user-access) and Edge cancellation checks for [password reissue](../backend/integration/phase1e.provision.js), [suspension](../backend/integration/phase1e.organizations.js), [reporting settings](../backend/integration/phase1e.settings.js), [factors](../backend/integration/phase1e.registry.js), [rules](../backend/integration/phase1e.mapping.js), [catalog](../backend/integration/phase1e.catalog.js) and [platform settings](../backend/integration/phase1e.governance.js). |
| S39 | BR-16 | - | 1A | Trigger error → safe explanation and recovery step | [Step 14](LOCAL_ACCEPTANCE.md) · Invalid file and Overview retry checks |

## Additional user stories

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S39 | US-01 | - | 1B | Choose period before upload → batch uses selection | [Step 14](LOCAL_ACCEPTANCE.md) · Period selection and persisted Q3 sample |
| S39 | US-02 | - | 1C | Open pending transaction → show cause | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S40 | US-03 | - | 1C | Exclude non-emission spend → preserve stated reason | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S40 | US-04 | - | 1C | Select major vendor → trace contributing rows | Step 7 implemented and owner verified |
| S40 | US-05 | - | 1C | View summary → baseline includes coverage | Step 5 API owner verified. Step 6 dashboard owner verified |
| S40 | US-06 | - | 1B | Inspect estimate → identify applicable factor | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S40 | US-07 | - | 1E | Manage team → restrict to own tenant | [Step 14](LOCAL_ACCEPTANCE.md) · Step 2 and scoped access tests |
| S40 | US-08 | - | 1E | Replace global factor → effective dates protect history | [Step 6 API](PHASE_1E_VERIFICATION.md), owner verified, [Step 7 UI](PHASE_1E_VERIFICATION.md) owner verified |
| S40 | US-09 | - | 1D | View confirmation → simulation disclosure visible | Step 6 owner verified. |
| S40 | US-10 | - | 1C | Open download → estimation limits understandable | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S40 | US-11 | - | 1A | Navigate by keyboard → text explains every status | [Step 14](LOCAL_ACCEPTANCE.md) · Keyboard and grayscale Edge checks, owner walkthrough verified |
| S40 | US-12 | - | 1E | Review methodology → unresolved approval questions visible | [Step 12](PHASE_1E_VERIFICATION.md) owner verified |

## Security and claims

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| S45 | PR-SEC-01 | P0 | 1A | Access tenant data → require valid role and identity | [Step 14](LOCAL_ACCEPTANCE.md) · TC-01, TC-02, TC-19 |
| S45 | PR-SEC-02 | P0 | 1A | Request another scope → deny disclosure | [Step 14](LOCAL_ACCEPTANCE.md) · TC-09 and scoped audit checks |
| S45 | PR-SEC-03 | P0 | 1A | Sign out → clear session and show confirmation | [Step 14](LOCAL_ACCEPTANCE.md) · Edge sign-out notice and cookie removal |
| S45 | PR-SEC-04 | P0 | 1A | Disable account → clear access notice | [Step 14](LOCAL_ACCEPTANCE.md) · TC-19 suspension and Step 4 access notice |
| S45 | PR-SEC-05 | P0 | 1A | Inspect lists and errors → minimize sensitive fields | [Step 14](LOCAL_ACCEPTANCE.md) · Auth response assertions and audit privacy projections |
| S46 | PR-SEC-06 | P0 | 1E | Inspect governance history → material access events recorded | [Access and credential events](PHASE_1E_VERIFICATION.md), Step 13 inspector owner verified |
| S46 | PR-SEC-07 | P1 | 1E | Review memberships → roles and active status visible | [Step 2 automated and owner verified](PHASE_1E_VERIFICATION.md) |
| S46 | PR-SEC-08 | P1 | 1C | Export sensitive scope → show privacy warning before download | Step 9 implemented and owner verified |
| S46 | PR-CMP-01 | P0 | 1C | Inspect estimates → no automatic assurance claim | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S46 | PR-CMP-02 | P0 | 1C | View sample factors → illustrative status visible | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S46 | PR-CMP-03 | P0 | 1B | Trace estimate → source and decision basis preserved | [Step 7 views](RUN_LOG.md#phase-1b-step-7-ledger-views), owner verified f63eac5 |
| S46 | PR-CMP-04 | P0 | 1D | Read simulation text → no verified impact claim | Step 8 owner verified. |
| S46 | PR-CMP-05 | P0 | 1C | Download results → identify decision-support purpose | [Step 10 checks](PHASE_1C_VERIFICATION.md). Checkpoint owner verified |
| S46 | PR-CMP-06 | P1 | 1E | Apply approved disclosure copy → controlled consistent wording | [Step 12](PHASE_1E_VERIFICATION.md) owner verified |
| S46 | PR-CMP-07 | P2 | Later | Jurisdiction-specific guidance | Deferred |

## Engineering regression suite

| Page | ID | Priority | Task | Test and expected result | Evidence |
| --- | --- | --- | --- | --- | --- |
| E50 | TC-01 | - | 1A | Anonymous batch request → 401 UNAUTHORIZED | [Passed in Step 7](RUN_LOG.md#step-7-integration-review) |
| E50 | TC-02 | - | 1A | Auditor or analyst creates factor → 403 and no write | [Passed in Step 7](RUN_LOG.md#step-7-integration-review) |
| E50 | TC-03 | - | 1B | Upload Q3 fixture → 7 rows, 5 calculated, 1 excluded, 1 pending and 836.1695 tCO₂e | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| E50 | TC-04 | - | 1C | Assign PACKAGING on isolated fixture → calculated row, revised total and audit | Step 2 owner verified. See RUN_LOG |
| E50 | TC-05 | - | 1D | Exceed inventory or funds → neither changes | Step 7 isolated API tests passed. Owner verified. |
| E50 | TC-06 | - | 1D | Retire valid quantity → stock, budget, receipt and audit commit together with unchanged gross | Step 7 isolated API tests passed. Owner verified. |
| E50 | TC-07 | - | 1C | Query overview after retirement → gross, retired and remaining reconcile | Step 9 API execution passed with 420.5 gross, 100 retired, 320.5 remaining and INR 1,385,000 left. Owner verified |
| E50 | TC-08 | - | 1E | Update factor and retire → both events have actor and snapshots | [Step 13](PHASE_1E_VERIFICATION.md) owner verified |
| E50 | TC-09 | - | 1C | Request foreign batch or row → 404 without disclosure | [Passed at Step 5](RUN_LOG.md#step-5-role-based-access-control) |
| E50 | TC-10 | - | 1B | Replay CSV → all duplicates. Repeat row twice within fresh file → two distinct calculations | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| E50 | TC-11 | - | 1B | Categorize −5000 → reject. Exclude → permitted | Passed individual categorization rejection and exclusion. Bulk categorization rejection and exclusion passed in Step 3 |
| E50 | TC-12 | - | 1B | Submit USD with INR-only factors → CURRENCY_MISMATCH and pending | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| E50 | TC-13 | - | 1B | Test environment compliance fee and protective mailers → no metals false positive and correct packaging match | Step 8 passed via HTTP |
| E50 | TC-14 | - | 1B | Reject backreference with 400. Evaluate accepted nested repetition over 100 KB in under 50 ms | [Phase 1E Step 8 automated checks passed](PHASE_1E_VERIFICATION.md), owner verified |
| E50 | TC-15 | - | 1D | With 420.5 gross and 400 retired request above 20.5 → 422 OFFSET_EXCEEDS_FOOTPRINT without deductions | Step 7 isolated API tests passed. Owner verified. |
| E50 | TC-16 | - | 1D | Race two buyers for final 10 tonnes → one success, one 422 INSUFFICIENT_INVENTORY | Step 7 isolated API tests passed. Owner verified. |
| E50 | TC-17 | - | 1A | Demote or suspend last admin → 409 LAST_ADMIN_PROTECTED | [Passed in Step 7](RUN_LOG.md#step-7-integration-review) |
| E50 | TC-18 | - | 1A | Auditor quotes then exports → 403 then 200 | [Passed in Step 9](RUN_LOG.md#phase-1c-step-9--reports-and-exports) |
| E51 | TC-19 | - | 1A | Foreign origin and suspended session → respective 403 origin and suspension errors | [Passed in Step 7](RUN_LOG.md#step-7-integration-review) |
| E51 | TC-20 | - | 1B | Publish v2 and upload new batch → v1 retained on old batch and v2 applied to new batch | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| E51 | TC-21 | - | 1A | Exceed login window → 429 then recovery after expiry | [Passed in Step 7](RUN_LOG.md#step-7-integration-review) |
| E51 | TC-22 | - | 1B | Exceed 10 MB or submit 25,001 rows → 413 FILE_TOO_LARGE and no writes | [Step 6 passed](RUN_LOG.md#step-6-calculation-and-persistence) |
| E51 | TC-23 | - | 1A | Update or delete audit or retirement through models → IMMUTABLE_RECORD and unchanged data | [Passed in Step 7](RUN_LOG.md#step-7-integration-review) |
| E51 | TC-24 | - | 1C | Export formula-like vendor and negative spend → escape text only and retain numeric amount | Step 9 implemented and owner verified |
| E51 | TC-25 | - | 1A | Send object instead of scalar to login or filters → 400 before database query | Ledger filters rejected invalid shapes in Step 7. [Login and audit filters passed](RUN_LOG.md#step-7-integration-review) |

## PR #4 corrections

| Decision | PRD evidence | Regression coverage |
|---|---|---|
| D38 | S36, AC-11 | ingestion.test.js checks unresolved and partial vendors in both directions and real absence. Edge checks the warning. |
| D39 | S27, S39, E48 | calculation.test.js and ingestion.test.js reconcile small kg values, tonnes, balances, retirement coverage, CSV, ZIP and JSON. |
| D40 | S29, E23, E56–58, TC-18 | ingestion.test.js covers nested review responses, both operational roles, auditor evidence, recalculation and export permissions. |
| D41 | S45–46, E50–51, E56–58, TC-24 | ingestion.test.js checks empty metadata, populated rows, credits, formula protection and generation failure. phase1a.browser.js uploads a newer period between dashboard and export. |

## Phase 1D correction 1D-R1

Engineering pages 27–30 and standalone page 37, D43–D45 and D47. The quote supplies current project identity and terms for review. The server rechecks those terms at execution and saves the revalidated snapshot. The dialog warns on differences from the loaded catalog. A populated selection takes precedence, otherwise the latest populated period is selected. Both endpoints enforce 0.01–1,000,000 tonnes inclusive. Blank beneficiaries default to the organization and supplied names require 2–160 trimmed characters. See the README walkthrough and quote, ingestion, retirement and Edge tests. Owner verified.

## Phase 1D correction 1D-R2

Standalone pages 27 and 37, PR-RPT-04 and FR-TRS-05. Authorized readers can expand simulated budget and retirement events to compare recorded balances and identify the actor, time and references. The API selects event-specific fields. Tests cover missing historical evidence, scoped access and mobile presentation. Engineering page 50 TC-08 now has combined Step 13 evidence.

## Phase 1D correction 1D-R3

Engineering page 56 and TC-07, D33, D42, D48 and D49. Overview and export metrics share the uncapped simulated offset coverage calculation. The preview, JSON, direct CSV and ZIP summary distinguish zero activity from undefined or filtered coverage. Treasury reads both budget and emissions from the same Overview transaction. See offsetCoverage.test.js, retirement.js, ingestion.test.js and phase1a.browser.js.

## Phase 1D correction 1D-R4

D45–D48 and standalone FR-TRS-03/04. The production Edge harness verifies six mid-confirmation changes with real local API responses, fresh review and unchanged retirement state after rejection. See [correction review](PHASE_1D_VERIFICATION.md#correction-review). Owner verified the walkthrough.

## Phase 1E review · Rule history

FR-CLS-01/06/07 (S34), E40–41, D56–D57 and D62. [Correction 1](PHASE_1E_VERIFICATION.md#correction-1) covers historical category and exclusion matches, revision changes, preserved exclusions on forced runs and stable export schema 1.3.0. See phase1e.rules.js, ingestion.test.js, importRow.test.js and phase1e.mapping.js.

## Phase 1E review · Queue summary

S43 §27.3, D59 and D63. [Correction 2](PHASE_1E_VERIFICATION.md#correction-2) covers filtered reason groups across pages, tenant isolation and UTC age. See ingestion.test.js for adjacent cutoff timestamps and phase1e.governance.js for mobile filtering and threshold changes.

## Phase 1E review · Audit detail

S38 FR-AUD-01/02, D6, D40 and D61. [Correction 3](PHASE_1E_VERIFICATION.md#correction-3) covers scoped, on-demand historical explanations and UTC event timestamps. access.test.js and ingestion.test.js check roles, tenant isolation, bulk membership, absent notes and later decisions. phase1e.audit.js exercises both scopes in Edge.

## Phase 1E review · Acceptance coverage

E50–51 TC-01–TC-25 and D64. The [executable map](../scripts/acceptance-coverage.mjs) requires 31 distinct passing tests. [Correction 4](PHASE_1E_VERIFICATION.md#correction-4) adds structured results and eight focused administration rehearsals. The owner walkthrough remains separate.

## Phase 1E review · Reserved platform organization

S37 FR-SAD-01, S38 FR-OAD-04 and E5 §3.4 inform D52-B, D61-B and D65-B. [Correction 5](PHASE_1E_VERIFICATION.md#correction-5) ties platform grants to authenticated membership. `backend/test/access.test.js` checks grants, `backend/integration/access.test.js` checks API enforcement and private evidence, and `backend/integration/phase1e.audit.js` checks navigation, reports and scoped access in Edge.

## Phase 1E review · Mapping-rule effective times

S38 FR-OAD-03 and FR-AUD-01/02. [Correction 6](PHASE_1E_VERIFICATION.md#correction-6) uses `AuditTime` in `MappingRules.tsx`. The [mapping regression](../backend/integration/phase1e.mapping.js) verifies UTC display and preservation of the original effective instant across revisions in a non-UTC browser.
