# Corporate Carbon Ledger & Green Treasury Manager
## Local MVP implementation plan · Approved

**Goal** — Demonstrate the entire Phase 1 workflow on a local machine with illustrative data. Keep the real database, permissions, calculations, transactions and audit history. Simulate the offset provider. No live purchases, registry claims, deployment or real customer data.

**Scope** — Both supplied PDFs, covering all Phase 1 P0 and P1 requirements. Use the standalone PRD (49 pages) for product behavior, including §§21–30, and consolidated v4.0 (60 pages) for contracts and verification. Raise conflicts for the owner's decision before implementing affected behavior. P2 and Phase 2 features such as saved views and supplier-specific calculations remain outside this milestone.

**Working agreement** — Each checkbox is a checkpoint. Update the [development run log](docs/RUN_LOG.md) with commands, results, failures, fixes and remaining checks at every step. Present the intended change and any decisions first. After each task, show the diff summary, automated results and a short manual check. Wait for owner verification before continuing. Delivery priority is as soon as possible. No fixed date was specified.

## 0 · Before code

- [x] Plan approved. Use a public GitHub repository and Docker-based local MongoDB replica set. Tooling inspected. Verify the Docker engine before bringing up the database in 1A.
- [x] Review the [verification matrix](docs/TRACEABILITY.md) and record [MVP decisions](docs/DECISIONS.md) and [production upgrades](docs/PRODUCTION_UPGRADES.md).
- [x] Owner approved the clickable sample-data prototype for development. Validate first-time usability in the application walkthrough.

## UI direction

Public product documentation reviewed for workflow ideas, without hands-on benchmarking.

| Reference | Useful pattern | Application to this demo |
| --- | --- | --- |
| [Watershed](https://watershed.com/blog/climate-data-engine) | Automatic categorization, anomaly flags and drill-down | After upload, show what was calculated, excluded and unresolved. Open the exact rows from each count. |
| [Persefoni](https://www.persefoni.com/business/carbon-footprint-measurement-analytics) | Detailed emissions ledger | A transaction panel shows original amount, tax adjustment, rule, factor version, arithmetic and review history together. |
| [Microsoft Sustainability Manager](https://learn.microsoft.com/en-us/industry/sustainability/report-dashboard) | Filtered executive overview | Keep organization and period visible throughout. Carry the same filters into detail and export. |

Use a light background, dark text, teal actions, amber review labels and text alongside color. Use Indian currency formatting for INR, aligned numbers and explicit units. Prioritize readable tables and ranked horizontal bars. Provide keyboard navigation, visible focus, chart alternatives, mobile layouts and actionable empty, loading, error and forbidden states.

**Navigation** — Login and registration lead to Overview, Ledger (upload, batches, transactions), Review with pending count, Treasury (budget, projects, history) and permitted Administration pages. Place export next to the filtered results. Show a persistent sample-data notice and label simulated retirements everywhere.

**First visit** — Offer “Load sample ledger” or “Upload file” to authorized users. An empty dashboard explains how data arrives. After loading, lead with gross estimated emissions and spend coverage. Show “1 transaction needs review” beside the estimate. Keep simulated retired tonnes and remaining footprint separate. After review, explain the change and link back to the updated breakdown.

**Usability check** — Without coaching, can a reviewer find the unresolved invoice, explain the factor, correct it and verify the change? Can a manager explain why a simulated retirement leaves gross emissions unchanged? Record points of confusion and revise before demo sign-off.

## Architecture and data

Next.js App Router with React and TypeScript → same-origin /api/v1 proxy → Node.js and Express in JavaScript ES modules → Mongoose → local MongoDB replica set. Validate requests with Zod. Use HttpOnly JWT cookies, origin checks on writes and server-side tenant and role enforcement. Follow v4.0 §§14–19 for schemas, indexes, errors and session behavior.

- frontend/src/ — app, components, lib, types
- backend/src/ — config, middleware, models, validators, services, controllers, routes, utils, seed, app.js and server.js
- Proposed supporting files — tests and fixtures per package, root README, environment examples and docs for verification evidence.

| Collection | Relationships and safeguards |
| --- | --- |
| organizations | Tenant root with currency, platform flag and treasury budget |
| users | One organization per user, role and active status. Protect the last administrator. |
| ledger_batches | Organization, uploader, period, file fingerprint, status and summary. Enforce duplicate policy. |
| ledger_transactions | Parent batch and tenant, original row, cleaned amount, decision, review metadata and factor snapshot |
| category_mapping_rules | Global or tenant rules with priority and safe matching |
| emission_factors | Versioned category, geography, currency, unit, effective dates and source |
| offset_projects | Unique project code, eligibility, price and available tonnes |
| offset_retirements | Organization, actor, period, project, price snapshot and unique simulated certificate and retirement references |
| audit_logs | Append-only actor, tenant, action, target, time and safe before/after evidence |

### Permissions

All five roles can read scoped ledger, dashboard and retirement data and export permitted reports. Enforce scope on direct API requests as well as navigation. System administrators use their platform organization for ordinary operations and explicit cross-organization scope only where permitted.

| Role | Additional capabilities |
| --- | --- |
| SYSTEM_ADMIN | All operational actions, global factors, rules, projects, users and audit access |
| ORG_ADMIN | Upload, review, recalculate, quote, manage budget, retire, manage tenant users and rules, read factors and tenant audit |
| TREASURY_MANAGER | Upload, review, quote, manage budget and retire |
| SUSTAINABILITY_ANALYST | Upload, review, recalculate and preview quotes |
| AUDITOR_VIEWER | Read-only including tenant audit. No quote requests or business writes. |

### API inventory

Paths relative to /api/v1, grouped by v4.0 §16. Preserve its pagination, response envelopes, validation, permissions and error codes.

| Area | Methods and paths |
| --- | --- |
| Service and session | GET /health, /auth/me · POST /auth/register, /auth/login, /auth/logout |
| Organization | GET /org/current · PATCH /org/treasury-budget |
| Batches | POST /ledger/batches/upload, /ledger/batches/sample, /ledger/batches/:batchId/recalculate · GET /ledger/batches, /ledger/batches/:batchId |
| Transactions | GET /ledger/transactions, /ledger/transactions/:txnId · PATCH /ledger/transactions/:txnId/review · POST /ledger/transactions/bulk-review |
| Analytics | GET /analytics/overview, /analytics/hotspots/categories, /analytics/hotspots/vendors, /analytics/comparison, /analytics/export/preview, /analytics/export, /audit/export |
| Treasury | GET /treasury/projects, /treasury/retirements · POST /treasury/quotes, /treasury/retirements |
| Administration | GET and POST /admin/emission-factors, /admin/mapping-rules, /admin/users · POST /admin/projects · PATCH each of these four resources by ID · GET /admin/audit-logs |

## Build sequence and exit tests

### 1A · Foundation and identity

- [x] Scaffold both packages and environment examples. Start both locally and verify proxy and database health.
- [x] Implement nine models, indexes and append-only protection. Verify against an isolated Docker test database.
- [x] Implement repeatable seeds for platform admin, sample data, rules, factors and projects. Running twice must preserve counts.
- [x] Implement registration, login, session restore and logout with audit events. Registration creates an organization and its first ORG_ADMIN. Enforce D5 first-login password changes for provisioned employees. Test invalid credentials, disabled accounts and forbidden origins.
- [x] Apply business permissions for all five roles. Test cross-tenant IDs, scoped administration, audit access and last-admin protection.
- [x] Build session screens and role-aware navigation. Verify the visible actions for all five roles.

- [x] Run the [Step 7 integration review](docs/RUN_LOG.md#step-7-integration-review) through the actual Next.js rewrite, Express and an isolated MongoDB replica set.

Gate — health connected. TC-01, 02, 17, 19, 21, 23 and 25 passed on current routes. TC-18 passed in Phase 1C Step 9 integration. Recheck dependent cases once their features exist.

### 1B · Ledger and calculation

Follow [D4 and D7–D12](docs/DECISIONS.md). Stop for owner verification after each numbered checkpoint.

- [x] **1. Upload interface.** Owner verified e47f3cb. Add an authorized Ledger entry and upload screen in the existing workspace. Select month or calendar quarter, batch currency, tax exclusion and CSV, JSON or sample source. Show file details, limits and the selected date range. Use the approved prototype as a visual reference. Keep server submission disabled until implemented. Never show simulated upload success.
- [x] **2. Parsing and validation.** Owner verified all three checks at 2d05d10. Parse CSV and JSON and route the sample through the same validation. Enforce limits, required fields and date boundaries. Reject an invalid batch as a whole with row-specific feedback. Preserve explicit row currencies.
- [x] **3. Duplicate detection.** Owner verified db04886 with D15–D16. Use the PRD SHA-256 row fingerprint and occurrence counter. Distinguish legitimate repeats within a file from prior uploads in the same tenant. Retain excluded duplicates for audit.
- [x] **4. Cleaning.** Owner verified 7f966bc. Apply exclusions, flag non-positive amounts and strip applicable tax in the defined order. Preserve original amounts and reasons.
- [x] **5. Classification.** Owner verified 9263624. Apply priority, tenant tie-breaks, exact codes, normalized whole words and RE2. Use the first match and send unresolved or below-0.75 cases to review. AI is reserved for production.
- [x] **6. Calculation and persistence.** Owner verified 98b2a97. Select period-end factors by category, country and currency. Save factor snapshots, kg and tonnes, and separate spend totals and coverage per currency. Flag unavailable factors. Wire the real upload pipeline and verify rollback, tenant isolation and audit events.
- [x] **7. Ledger views.** Owner verified f63eac5. Show results, history, filters and transaction details. Keep pending and excluded rows visible and distinguish spend by currency.
- [x] **8. Integration testing.** Owner verified cd1617a. Reconcile the fixture row by row. Exercise file limits, replay, mixed currencies, out-of-period rejection and the 10,000-row processing target under five seconds. Record results and outstanding checks.

Gate — TC-03, 10, 11, 12, 13, 14, 20, 22 and v4.0 Appendix A.3. Seven rows yield five calculated, one excluded and one pending. Gross spend ₹24,03,600, eligible ₹17,22,050, calculated ₹15,41,650, coverage 89.52%, gross **836.1695 tCO₂e**.

[Step 8 evidence](docs/RUN_LOG.md#phase-1b-step-8-integration-testing) — TC-03, 10, 12, 13, 20, 22 and Appendix A.3 passed. TC-11 ingestion passed, manual categorization denial and exclusion success require Phase 1C. TC-14 runtime passed, rule creation through the admin API requires Phase 1E. Keep both full cases open until those endpoints are tested.

**Final review** — [Phase 1B PR #2](https://github.com/ajas-km/corporate-carbon-ledger/pull/2) was squash-merged into main at `35d6894` on 2026-12-22 with owner approval. Both [numeric review findings](docs/RUN_LOG.md#phase-1b-numeric-validation-fixes) were fixed and retested. Phase 1C planning is approved. All eight owner checks are complete.

### 1C · Review, analytics and reports

Approved sequence under D20–D27. Test and pause for manual verification at each checkpoint before committing and pushing.

1. Review queue, pending count, filters, age, inspection and disabled actions. Implemented and owner verified.
2. Individual decisions, recorded deferral, impact preview, evidence and TC-11. Implemented and owner verified.
3. Atomic bulk review with selection validation, shared reason and one linked audit event. Implemented and owner verified.
4. Batch recalculation, forced override safeguards and historical evidence. Implemented and owner verified.
5. Scoped analytics backend including per-currency coverage, budget and simulated retirement fixtures. Implemented and owner verified.
6. Responsive overview with period selection, disclosures and empty states. Implemented and owner verified.
7. Category and vendor rankings, cumulative shares and supporting transaction drill-down. Implemented and owner verified.
8. Compatible period comparisons with coverage, method and scope warnings under D28–D30. Implemented and owner verified.
9. CSV, ZIP and JSON reports, controlled governance export, privacy warnings and audit events under D31–D34. Implemented and owner verified.
10. [Integration, regression, accessibility, performance and usability](docs/PHASE_1C_VERIFICATION.md) under D35–D37. Automated checks passed. All three usability targets passed in the owner run. Owner verified Step 10. D38–D41 corrections cover unresolved vendors, small emissions, reviewer privacy and export integrity. The owner verified the corrections. [Phase 1C PR #4](https://github.com/ajas-km/corporate-carbon-ledger/pull/4) was squash-merged into main at `60a17b3` on 2026-12-23 with owner approval.

Phase exit criteria

- [x] Add single and bulk categorization and exclusion, mandatory reasons per D6, notes, actor history and recalculation. Test manual decisions and factor history across reruns.
- [x] Build overview, spend coverage, ranked vendor and category hotspots and comparable-period views. Warn about scope or methodology differences. Trace each result to its rows.
- [x] Export scoped CSV and JSON with period, organization, generated time, estimation limits, pending and excluded data and simulated retirement context. Warn about sensitive data, sanitize spreadsheet values and reconcile with the screen.

Gate — TC-04, 07, 09, 18, 24. Repeat the auditor quote denial and require a successful export for TC-18. Assign INV-1006 to PROFESSIONAL_SERVICES. ₹1,80,400 × 0.09 adds 16,236 kg. Batch becomes COMPLETED at **852.4055 tCO₂e**. Repeating recalculation must not add it again.

### 1D · Green treasury

Approved sequence (D42–D49). Verify each checkpoint separately.

1. Budget API and audited updates — implemented and owner verified.
2. Treasury navigation and budget UI — owner verified.
3. Local simulated provider and catalog API — owner verified.
4. Catalog interface and filters — owner verified.
5. Non-mutating quotes — owner verified.
6. Preview and cancellation UI with execution disabled — owner verified.
7. Atomic retirement, retry protection and concurrency tests — owner verified.
8. Execution UI, history and simulated receipts — owner verified.
9. Analytics and exports including TC-07 — automated API verification passed, owner verified.
10. [Regression and documentation](docs/PHASE_1D_VERIFICATION.md) — owner verified. PR #6 squash-merged at `e2eae6c`. Phase 1E plan and D50–D64 approved.

Phase completion checklist

- [x] Add fiscal budget controls, project filters and quote preview. Confirm that preview leaves inventory, budget and retirement records unchanged.
- [x] Add explicit simulation confirmation and provider adapter. Recheck permissions, period footprint, budget, price and inventory at execution. Commit deductions, retirement and audit together or roll back.
- [x] Build retirement history and simulated certificate detail. Refresh dashboard and exports. Verify gross stays fixed while simulated retired and remaining values change.

Gate — TC-05, 06, 15, 16. Exercise simultaneous requests and forced failure. No overspend, excess retirement, negative inventory or partial writes.

#### Approved Phase 1D PR corrections

1. 1D-R1 — Quote project snapshot, latest populated fallback and quantity and beneficiary validation. Owner verified.
2. 1D-R2 — Audit visibility and simulation labeling. Owner verified.
3. 1D-R3 — Report offset coverage and consistent Treasury balances. Owner verified.
4. 1D-R4 — Extended regression, full verification and documentation. Owner verified.

### 1E · Administration and local acceptance

Approved sequence under [D50–D64](docs/DECISIONS.md). Each step requires separate authorization, owner verification and approval before commit, push or advancement.

1. Administration navigation and permission foundation — [owner verified](docs/PHASE_1E_VERIFICATION.md).
2. Existing user access management — owner verified.
3. Employee provisioning and temporary password reissue — owner verified and pushed at `5992126`.
4. Organization management and suspension — owner verified and pushed at `92f5a08`.
5. Organization reporting preferences — owner verified.
6. Emission factor registry and versioning API — owner verified.
7. Factor administration UI — owner verified.
8. Mapping rule API and TC-14 — owner verified.
9. Rule UI and explicit recalculation integration — owner verified.
10. Offset project administration API — owner verified.
11. Offset project UI and checkout regression — owner verified.
12. Platform configuration and governance indicators — owner verified.
13. Audit inspector and combined TC-08 evidence — owner verified.
14. [Full local acceptance, traceability, demonstration and setup rehearsal](docs/LOCAL_ACCEPTANCE.md) — owner verified.

Local exit requirements

- [x] Prevent conflicting active factor versions for the same category, region, currency, methodology and start date (D18).

- [x] Build versioned factor, mapping rule and project management. Verify historical calculation evidence survives changes.
- [x] Build scoped user administration, access review and audit viewer. Verify last-admin protection, role restrictions and immutable history.
- [x] Run all 25 PRD cases against a replica set with zero skips, plus standalone acceptance scenarios, end-to-end role workflows, performance checks against §23, accessibility checks and dependency audit. Resolve critical findings and record results.
- [x] Document fresh setup, seed commands, sample walkthrough, role-specific instructions, limitations and deployment configuration examples. Rehearse from a clean local database without touching existing data.

- [x] Owner confirmed the Step 14 five-role walkthrough. No independent accessibility certification is claimed.

**Local sign-off** requires evidence for every P0/P1 row, reconciled sample values, all tests passing and owner walkthrough. Hosting is deferred by request.

## After local approval

Decide hosting and release process separately. Before real-user use, review approved emission-factor licensing and provenance, organization scope, privacy, operational security, backup restoration, monitoring and support. Real registry integration requires a separate decision. The demo makes no assurance or verified retirement claims.
