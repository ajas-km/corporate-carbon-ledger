# MVP decisions

These decisions apply to the local demo. Track later changes in [Production upgrades](PRODUCTION_UPGRADES.md).

| ID | Decision | Implementation check |
| --- | --- | --- |
| D1 | Keep both meanings of all 16 reused IDs. | Identify checks by document, page and ID in the [matrix](TRACEABILITY.md). |
| D2 | Treat PR-LED-06 on S43 as a documentation error. | Implement PR-LED-01 through 05. No sixth requirement. |
| D3 | Include organization management and suspension, reporting settings, platform configuration and controlled audit exports. | Define the additional API contracts, permissions and audit fields before implementing these features. |
| D4 | Accept CSV and JSON file uploads up to 10 MB and direct JSON requests up to 1 MB. | Test both boundaries and the 25,000-row batch cap. |
| D5 | Admin-created employees receive a system-generated temporary password via manual handoff. No email service in the demo. | Require a password change before any business page or API access. Reject the temporary password after reset. Organization founders choose their own password at registration. |
| D6 | Every manual classification, reclassification and exclusion requires a predefined reason. Notes are optional except for Other. | Reject missing reasons and blank Other notes in the UI and API. Apply a shared bulk reason to each affected transaction with actor, time and before/after history. Preserve atomic bulk behavior and one linked bulk audit event. |
| D7 | The demo uses admin@carbonledger.test. Illustrative factors start on 1 January 2026. All simulated projects begin with zero prior usage. | Verify all seven start dates and match issued tonnes to opening inventory on creation. Reruns must preserve subsequent changes. |
| D8 | Use calendar months and calendar quarters for the MVP. Q1 is Jan–Mar, Q2 Apr–Jun, Q3 Jul–Sep and Q4 Oct–Dec. | Keep YYYY-MM and YYYY-QN distinct. Test the first and last day of each period, including leap years. |
| D9 | Reject the entire upload if any transaction date falls outside the selected period. | Identify each offending row and date, explain the selected range and persist no partial batch or transactions. |
| D10 | Accept mixed currencies. Use the row currency when present and the batch default otherwise. No FX conversion. | Group gross, eligible and calculated spend and coverage by currency. Never add different monetary units. Preserve single-currency results. Route unmatched rows to review and aggregate only compatible emissions units. |
| D11 | Review Phase 1A through [PR #1](https://github.com/ajas-km/corporate-carbon-ledger/pull/1), merge into main, then start feat/phase-1b-ledger from the merged main. | Verify remote branch tips and the local tracking branch. TC-18 export verification remains due in Phase 1C. |
| D12 | Keep MVP classification deterministic and rule-based with a 0.75 confidence threshold. Include AI-based classification in the production roadmap. | No AI service or ledger data transfer in Phase 1B. See [production upgrades](PRODUCTION_UPGRADES.md). |
| D13 | Accept JSON files as an array or an object with a rows array. | File metadata cannot override separate upload settings. |
| D14 | Accept plain amounts and correct Indian or international grouping. | Accept 2,50,000.50 and 250,000.50. Reject malformed grouping, currency symbols and trailing text. |
| D15 | Include the effective currency in the SHA-256 row fingerprint. | Append the currency resolved by Step 2 after account code and before occurrence. Equal amounts in different currencies remain distinct. |
| D16 | Preserve Unicode letters, combining marks and numbers during text normalization. | Lowercase, normalize to NFC and collapse punctuation and spacing. Preserve trimmed symbol-only vendor names when normalization would leave an empty vendor key. Keep the original row values. |
| D17 | When eligible spend is zero, store coveragePercent as null and display N/A — No eligible spend. | Evaluate separately per currency. Positive eligible spend and no calculated spend is 0%, distinct from null. |
| D18 | If multiple applicable factors tie for the latest effective start date, keep the category and cleaned spend and mark NEEDS_REVIEW with AMBIGUOUS_FACTOR and zero emissions. | Other categories and currencies continue normally. Prevent conflicting factor creation in Phase 1E and retain the calculation safeguard. |
| D19 | Owner approved consistent non-finite input rejection and safe monetary limits for the MVP. | Implementation bound for absolute rawAmount and nonnegative taxAmount is strictly below 2^46 currency units. Reject decimal tokens that change value on conversion. Reassess exact decimal arithmetic before production. |
| D20 | Needs Review and Review History tabs. Keep the full ledger and allow authorized corrections from details. | Preserve filters on return. Auditors inspect only. |
| D21 | Record deferral with reviewer, time and explanation. | Keep the row pending with original queue age and unchanged coverage. |
| D22 | Select at most 100 explicit rows from one batch. | Preview impact and enforce D6 atomically, rejecting invalid or stale selections. |
| D23 | Preserve manual categories by default. Forced reclassification requires an advanced action, impact summary, reason and confirmation. | Enforce recalculation permission and preserve exclusions and evidence. |
| D24 | Keep a separate transaction history collection linked to audit events. | Preserve before/after category, factor, emissions, actor, reason and time. Link bulk entries to one event. |
| D25 | Default to latest populated period. Offer calendar months, quarters and all time. | Preserve scope, avoid overlap double counting and compare like periods with warnings. |
| D26 | Use Recharts for rankings, cumulative shares and comparisons. | Verify compatibility before installation. Provide accessible tables and values. |
| D27 | Standard reports for all permitted organization roles. Separate audit.export for system and organization admins and auditor viewers. | Restrict reviewer identity, notes and linked decision and recalculation history to governance exports. Audit sensitive downloads. |
| D28-A | Compare two distinct populated calendar months or two distinct quarters. Default to the latest populated period and the previous populated period of its type. Show the gap. | Keep exact stored labels. Exclude all time, mixed types and overlapping scopes. |
| D29-B | Show comparable, caution and unavailable states. Explain differences in coverage, incomplete calculations, exclusions, currencies and historical factors. Suppress unreliable changes. | Avoid misleading claims. Keep amounts per currency and percentage change undefined for zero baselines. |
| D30-B | Compare summary, category and normalized vendor totals, highlight biggest changes and new or absent contributors, and inspect either period’s invoices. | Preserve read-only access, accessible tables and mobile layout. Defer treasury simulation to Phase 1D. |
| D31-B | Offer a ZIP of separate CSV tables, a direct transaction CSV and one structured JSON file. | Preserve direct CSV compatibility and keep summary, coverage, retirement and evidence tables separate in ZIP. |
| D32-B | Restrict detailed decision, reviewer, note, bulk reference, before/after and recalculation evidence to audit.export under D27. | Link actor ID, name, role and audit ID where recorded. Exclude account email, IP, session data and unrelated audit events. |
| D33-A | Export a single calendar period, latest or all time with optional category and exact normalized vendor filters. | Keep currencies separate. No two-period export. Organization retirements cannot be assigned to filtered contributors. |
| D34-B | Confirm sensitive downloads in the UI. Generate on demand in memory and audit generation before sending. | Record actor, scope, type, format, counts, time, schema version and request ID. No stored report archive or claim of successful saving. |
| D35-B | Comprehensive local MVP verification, including regression, cross-view totals, five roles, a 30,000-row benchmark, accessibility and a dedicated verification report. | Measure the agreed scope against the original PRDs before a draft PR. |
| D36-B | Correct defects within approved requirements, record findings and retest. | Escalate changes to policy, architecture, dependencies, design, records or scope for owner approval. |
| D37-B | Prepare isolated sample, custom CSV and 50-row review exercises and record owner-reported timings separately from rehearsals. | Automated runs cannot establish human usability. |
| D38 | Track unresolved invoices by normalized vendor on each side of a comparison. Withhold changes and mover claims for affected vendors, including partial coverage. | Preserve calculated amounts and drill-down. Distinguish absence from unresolved work. Warn that category attribution may be incomplete and withhold category leaders when coverage is incomplete. |
| D39 | Convert calculated kg to tonnes without intermediate display rounding. Retain six kg decimals and up to nine equivalent tonne decimals for new ledger calculations. | Compute balances and coverage first. Adapt the display for small amounts. Preserve stored historical evidence. |
| D40 | Use audit.read for reviewer identity, private notes, linked audit references and private recalculation text in ledger responses. Keep audit.export separate. | Analysts and treasury managers retain decisions, dates, calculation evidence and operational summaries. Apply the same restriction to their own prior notes. |
| D41 | Label direct CSV rows TRANSACTION or REPORT_METADATA. Pass the resolved dashboard period to Reports and preserve all time. | Keep sidebar Latest independent. Fail incomplete generation before sending an attachment. Retain the existing in-memory architecture for the demo. |
| D42-A | One active budget per organization. Preserve spending and lock currency and year after spending begins. | Never allocate less than spent. Defer rollover. |
| D43-A | Use two decimal places for money and retirement quantities, minimum 0.01 tonnes. | Use safe arithmetic, round final cost to cents, reject zero cost and preserve full ledger precision. |
| D44-B | Send an explicit populated calendar month or quarter for quotes and execution. | Default to latest populated period. Exclude all time. Budget remains independent. |
| D45-B | Recheck terms at execution and reconfirm material changes. | No reservations. Preserve specific insufficiency errors. |
| D46-B | Disable repeated confirmation and deduplicate by organization, actor and request ID. | Return original result on retry and reject changed payloads. |
| D47-B | Snapshot project code, name, registry, type, country, vintage, price, currency, provider and fiscal year. | Retain references and support older receipts. |
| D48-B | Preserve ledger corrections and historical retirements. | Warn on excess, floor remaining at zero and prevent further retirement while exhausted. Test concurrent corrections. |
| D49-A | Show simulated receipts on screen and in existing applicable exports. | Defer separate PDF receipts. |

## Phase 1E · approved options

These choices govern future checkpoints. Approval of the plan does not authorize all steps.

| ID | Decision | Implementation check |
| --- | --- | --- |
| D50-B | Group existing directories under Administration. | Show only implemented sections permitted by the session. |
| D51-B | Generate initial and replacement temporary passwords for employees. | Confirm and audit reissue, invalidate old credentials and sessions, display once and require replacement. |
| D52-B | Reserve system administrator creation and elevation for controlled seeding. | Reject UI and API grants, including platform promotions. Preserve last-admin protection. |
| D53-B | Suspend and reactivate registered organizations with fresh authentication. | Protect the platform, invalidate sessions and retain records. Keep self-registration. Defer deletion and archival workflows. |
| D54-B | Allow safe reporting preferences and profile metadata. | Lock country and base currency after dependent data exists. Keep historical batches and budget controls intact. |
| D55-B | Publish new factor versions with explicit lifecycle controls. | Preserve basis, enforce D18 and never close a predecessor silently. |
| D56-B | Show numeric priority and ordered rules. | Explain scope and deterministic tie breaking. |
| D57-B | Apply changes prospectively with explicit recalculation. | Preserve D6 and D23 and link to existing batch controls. |
| D58-B | Cap availability at issued tonnes less successful retirements. | Keep issuance and identity fixed. Serialize stock changes with retirement and preserve D43. |
| D59-B | Allow only governed platform settings. | Default review warnings to 7 calendar days and upcoming factor notices to 30. Preserve fixed calculation and security policies. |
| D60-B | Require confirmation and rationale for consequential changes. | Cover organization status, role/status, password reissue, factors, rules, catalog terms and material settings. Cancellation writes nothing. |
| D61-B | Present event-specific safe evidence for explicit scopes. | Allow system platform or selected tenant investigations. Keep tenant audit scoped and business exports unchanged. |
| D62-B | Use controlled, versioned disclosure wording. | Record applicability, provenance and unresolved methodology approvals. Preserve schema 1.3.0. |
| D63-B | Show overdue work in the app and document human escalation. | Organization administrator follows up with sustainability reviewer then product lead. Defer automated delivery. |
| D64-B | Perform comprehensive local acceptance. | Reconcile both PRDs, all 25 cases without skips, five roles, clean setup, performance, security, accessibility and owner walkthrough. |
| D65-B | Reserve platform user administration and audit access for system administrators. | In the reserved platform organization only, withhold `users.manage`, `audit.read` and `audit.export` from every other role. Resolve grants from authenticated membership. Preserve tenant permissions and authorized business operations. |
