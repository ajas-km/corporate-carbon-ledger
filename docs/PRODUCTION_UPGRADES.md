# Production upgrades

Update this register whenever an MVP decision leaves work for production. Record the current behavior, intended change, decision status and verification needed. Keep future work outside local demo acceptance.

## P1 · Employee email invitations — planned

[D5](DECISIONS.md) uses temporary passwords in the demo. For production, send an invitation to the employee’s email so they set their own password. Preserve the admin-selected organization and role.

Proposed acceptance checks include successful activation, single-use links, expiration, revocation and resend invalidating the previous link. Choose the delivery service and expiry policy before implementation.

## P2 · Manual review controls — baseline retained, additions conditional

Keep [D6](DECISIONS.md) for individual and bulk changes. During pilot review, check whether reviewers can reconstruct the reason, actor and impact for each changed row. Evaluate extra controls only if the pilot or governance requirements justify them. Examples for discussion include a second reviewer for high-impact edits or supporting evidence for certain exclusions. No extra approval step or threshold has been approved.

## AI-based transaction classification — planned for production

The owner approved AI-based classification for production. The MVP continues to use deterministic rules. Proposed first use is to suggest categories for unresolved transactions and let reviewers accept or correct suggestions with a reason. Keep tax, duplicate and exclusion checks deterministic.

Before integration, decide on data handling, model hosting, review thresholds and whether automatic acceptance is permitted. Evaluate on labeled examples against the rule-based baseline. Measure category accuracy, review workload and the effect of errors on reported emissions. Preserve model version, suggested category, decision history and human overrides. No model or provider has been selected.

## Reporting calendars and currency conversion

- **Planned** — Allow organizations to choose a fiscal calendar, including an April–March year. Preserve the original period definitions on historical batches and test boundaries before enabling comparisons.
- **Evaluate** — Verified exchange-rate integration. Decide on source, rate date, rounding and version history before introducing converted totals. Preserve the original amounts and currencies. D10 applies until then.

## Database permissions — before real data

Mongoose guards audit and retirement history in the demo. For production, restrict the application database user to find and insert on audit_logs and offset_retirements. Verify direct edits and deletes are denied. Manage collection and index changes separately with deployment privileges.

## Authentication before deployment

Review revocation requirements for copied tokens after logout. Configure trusted proxy boundaries and shared rate-limit storage for the target hosting environment. Test real client separation, secure cookies and secret rotation.

## Other production readiness work

Replace the [D7 demo defaults](DECISIONS.md) with documented effective dates for approved factors. Verify issued, previously used and available quantities independently before any real inventory import. Keep the local bootstrap account and credentials out of production.

Before real data or users, revisit approved factors and licensing, privacy and retention, backup restoration, monitoring, hosting and support under the [implementation plan](../IMPLEMENTATION_PLAN.md#after-local-approval). Live registry transactions require a separate decision.

## Ledger ingestion before production

Evaluate streaming and memory limits for concurrent imports, precision checks against real finance exports and bounded error responses with access to complete correction reports. The local Step 2 checker reads files into memory. Keep financial data out of application logs.

## Duplicate handling

Step 6 serializes same-organization imports using a transactional organization version increment. Test sustained contention, cancellation, idempotent retries after lost responses and resource limits before production. The non-unique fingerprint index supports retaining excluded replays. Before changing normalization or fingerprint fields on a populated system, plan versioning and compatibility checks against historical imports.

## Factor governance and upload performance

Phase 1E Step 6 serializes registry writes through the seeded platform organization to prevent active ties (D18). Before production, enforce the single-platform invariant, review legacy conflicts and add database-level protection for out-of-band writers. Before onboarding customers, validate period-end boundaries, require provenance for published versions and monitor unresolved conflicts. Benchmark real-world file shapes and concurrent workloads. The Step 8 local benchmark uses 10,000 distinct synthetic invoices. Check import validation parity whenever the transaction schema changes. Review the pinned Multer dependency during routine dependency updates.

## Ledger read performance

Before production, measure scoped literal search, page sizes and deep pagination with representative data. Evaluate indexed search and cursor pagination if needed. Recheck import latency under sustained load. Local imports met the target after Step 8 optimization. Retest with customer-like data and production infrastructure before relying on these results.

### Monetary precision

D19 protects individual input conversions for the local demo. Evaluate decimal arithmetic or suitable integer minor units end to end for production, including aggregation bounds, currency-specific scales, tax rounding, fingerprints, database storage, report exports and migration of historical values. The MVP still uses JavaScript numbers for calculations and totals.

### Individual review

Benchmark review preview and confirmation on large concurrent batches. Both currently read projected batch rows and reuse the ingestion summary calculation. Evaluate history retention and database-level append-only privileges for transaction_history alongside audit_logs. Assess reviewer name and note visibility before any real customer data is used.

### Batch recalculation

Measure recalculation separately from ingestion at the maximum batch size, including simultaneous reviewers and large changes to factors. The MVP reads the scoped batch in memory and writes changes in chunks of 500 inside one transaction. Evaluate background execution and operational limits before production. The dialog displays five recent runs while audit events remain stored.

## Report generation and distribution

Step 9 builds CSV, JSON and ZIP responses in memory using a snapshot of the organization ledger. Benchmark large all-time scopes, concurrent requests, spreadsheet cell limits for nested evidence and ZIP compression before deployment. Evaluate streaming or bounded background processing, abuse controls, and retention rules if persistent downloads are introduced. Review sensitive free-text fields and export authorization with governance owners. Current audit events record generation only.

## Phase 1C verification limits

The isolated 30,000-row benchmark uses serial requests, two batches and 100 vendors. Before production, repeat with representative vendor cardinality, long histories, concurrent workloads and actual infrastructure. Measure server memory during exports. Supplement the local keyboard and layout checks with assistive technology and representative user testing. See [verification evidence](PHASE_1C_VERIFICATION.md).

## PR #4 export capacity

Full reports hold source rows, history, rankings and encoded output in process memory. Synchronous ZIP compression blocks other requests. Many distinct vendors can exhaust MongoDB facet or final document limits even with modest invoice counts. The 30,000-row fixture uses 100 vendors and does not establish a safe maximum. A handled generation failure returns an error without an attachment. A process running out of memory can still interrupt a download. Retry a narrower period or filter. Before production, test high cardinality and concurrent exports, stream tables, move compression to bounded workers and design access-controlled storage and expiry for asynchronous jobs. Preserve snapshot consistency, disclosure and audit counts. Never silently truncate.
## Treasury fiscal controls

Replace the single active budget with fiscal-year records, approved rollover and reconciliation. Add spending approvals, immutable close history and decimal storage before production. Keep all MVP actions simulated.

## Simulated retirement execution

The local provider participates in the MongoDB transaction. Before integrating a remote registry, design durable provider idempotency, reconciliation of ambiguous responses and explicit recovery for failed external operations. A local rollback cannot undo an external action. Review organization-level write contention and provision the partial unique request index before deployment. Retain immutable evidence and enforce insert-only privileges on receipts and audit records.

## Treasury reporting

Before production, measure All time reconciliation with many populated periods and receipt histories. Preserve period-specific excess warnings and the distinction between a current budget and historical activity. Reconcile legacy receipts against independently verified historical metadata before relying on their catalog references.

## Administration and review escalation

D63-B keeps escalation in the local app with documented human follow-up. Before automated delivery, define notification recipients, ownership, delivery retries and privacy controls. Review identity recovery and privileged account provisioning separately before deployment. Step 1 only groups existing read views and defines permission names.

## User access administration

The local editor uses the existing user document version and an explicit organization ID for cross-tenant system administrators. Before production, assess stronger reauthentication for privilege changes, alerts to affected users and access review retention. Keep privileged grants controlled. Never include credentials in rationale. Current sessions resolve live roles and suspended sessions cannot resume after reactivation.

## Phase 1E Step 3 · Temporary credentials

The local implementation uses manual handoff with mandatory replacement. The initial response is the only disclosure. No email delivery, separate temporary-password expiry or identity verification service is implemented. Until replaced, reissued or suspended, a temporary password can authenticate a restricted session. Before deployment, replace manual transfer with verified invitations and time-limited recovery, define administrator recovery safeguards and review privileged action notifications. Keep secrets out of logs and evidence.

## Organization suspension at production scale

D53-B invalidates member sessions with a transactional multi-user update in the local demo. Before production, benchmark large memberships and evaluate organization-wide session revocation with a generation counter. Define notifications and response expectations for screens already open. Preserve historical evidence, read-only investigation and fresh login after reactivation.

## Organization reporting preferences

D54-B keeps the reporting basis fixed once dependent records exist. Before production, define a governed country or currency migration and effective-dated organization metadata if reports must reconstruct the profile at a past date. Validate external legal entity identifiers and framework wording before reliance. The local free-text code and framework hint do not establish legal identity or compliance.

## Mapping rule administration

Step 8 uses the current rule set and records revisions in scoped audit events. Before production, benchmark active rule counts and aggregate RE2 compilation cost at expected tenant volumes. Evaluate change approvals, scheduled releases and point-in-time rule-set reconstruction if customers require them. Keep scope enforcement and save-time pattern validation on the server.

## Simulated project administration

The Step 10 administrative API and retirement service share a MongoDB project revision. The catalog uses a project/status index for completed retirement totals. Before live supply, reconcile issuance and serial ranges with authorized provider records, review legacy precision and stock discrepancies, and plan index rollout and reconciliation monitoring. Validate external reservation, settlement, reversal and retry semantics before enabling any real transactions. Local verification statuses are illustrative only.

## Platform warnings and disclosure governance

Step 12 uses import age and UTC dates. Before production, validate organizational time zones, escalation windows, re-entry rules, notice volume and query performance. Document actual review ownership and delivery controls before automation. Disclosure v1.0.0 records internal demo wording only. Obtain documented source, methodology, data coverage, legal, wording and applicable registry approvals before external use. Establish approval history, effective dates and archival linkage to report versions before publishing new templates.

## Step 14 local acceptance follow-up

The backend lockfile audit reported a high finding for tar 7.5.24 under node-gyp and a moderate finding for re2 1.24.1. The frontend had no reported findings. Keep the lockfiles pinned until a reviewed update can be tested on clean Windows installs, including native RE2 loading, TC-13/14 and the full demo. Resolve these before production use. Zero critical findings is the local acceptance threshold.

Earlier factor snapshots lack lifecycle dates. Do not backfill from mutable current catalog values. Require verifiable archived evidence before any historical enrichment. The local seven-row sample does not validate classification coverage on representative customer ledgers. Human accessibility review, production monitoring and backup recovery remain separate checks.
