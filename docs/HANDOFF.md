# Project handoff

## Phase 1C Step 8 · owner verified

[Phase 1A PR #1](https://github.com/ajas-km/corporate-carbon-ledger/pull/1) merged into main at 6fa053b. [Phase 1B PR #2](https://github.com/ajas-km/corporate-carbon-ledger/pull/2) was squash-merged into main at `35d6894` on 2026-12-22 with owner approval. All eight checkpoints were manually verified. The merged tree matches 8e1f963 including both numeric fixes. Documentation PR #3 merged at fc9b94f. The owner approved all ten Phase 1C checkpoints and D20–D27. Step 1 was verified and pushed at b2be0d6. Step 2 was verified and pushed at ebaeb78. Step 3 was verified and pushed at 664d00f. Step 4 was verified and pushed at 621adc9. Step 5 was verified and pushed at 5122fb9. Step 6 was manually verified and pushed at 8ddf67f. Step 7 was manually verified and pushed at 643ba91. D28-A, D29-B and D30-B were approved. The owner verified Step 8 and authorized its commit and push.

### Current pause and next chat

- Verify branch tips and health on resume. Discuss Step 9 reports and exports, including governance fields and API contracts, and wait for owner approval before implementation. Steps 9 and 10 cover exports and final integration. No merge without explicit approval.
- Implementation references include backend/src/services/analytics.js, backend/src/routes/business.js and ledgerViews.js, frontend/src/components/Overview.tsx, Workspace.tsx, Ledger.tsx and Hotspots.tsx. The new Overview section and Hotspots navigation share the reporting period. Bars and table buttons open calculated-only scoped source invoices with read-only details. Keep the exact vendorKey filter distinct from substring vendor search.
- TC-18 needs successful auditor export and repeat quote denial in Step 9. TC-14 rule creation remains due in Phase 1E. TC-07 passed using simulated fixture data and needs a Phase 1D rerun. TC-11 passed individual and bulk review. D1–D30 remain approved.

### Fresh chat starting point

- Use the existing local internship workspace and branch feat/phase-1c-review-analytics. Verify git status -sb, git log -1 and the health endpoints. Preserve demo data. Review decisions persist. Preview is read-only and confirmation writes the row, batch, audit and linked transaction history together. Queue age uses transaction creation time for initial ingestion.
- All eight checkpoints are owner verified. [Numeric fixes and results](RUN_LOG.md#phase-1b-numeric-validation-fixes) cover direct API overflow, CSV and JSON precision, rollback and the 10,000-row benchmark. Test command from the root is npm --prefix backend run check:phase1b. It uses a temporary Docker database. Normal browser uploads persist.
- Before changes, read this file, IMPLEMENTATION_PLAN.md, DECISIONS.md, TRACEABILITY.md, RUN_LOG.md, PRODUCTION_UPGRADES.md, README.md and applicable AGENTS.md. Original private PDFs are in the sibling folder ../New folder/final. Never commit source PDFs or environment files.
- Preserve architecture, data and UI. Explain each step first. Present options, tradeoffs and a recommendation for material new decisions. Use the documented approvals. Test, update records, push checkpoints and pause for manual verification. Keep MVP classification rule-based and AI for production.

Read [D1–D30](DECISIONS.md), the [Phase 1C checkpoints](../IMPLEMENTATION_PLAN.md#1c--review-analytics-and-reports), the matrix and run log. Inspect frontend/AGENTS.md, the current workspace, session permissions, /org/current, and prototype/index.html. The source PDFs are corporate_carbon_ledger_standalone_prd.pdf and corporate_carbon_ledger_prd_v4_0.pdf. Refer to §§6–7, 15–19 and Appendices A–B as needed.

- **Step 6** — POST /ledger/batches/upload and /sample call services/ingestion.js. One MongoDB transaction serializes imports per organization, calls classifyLedger, selects period-end factors, saves batch and rows with classification and factor evidence, then records BATCH_UPLOADED. Read summary.spendByCurrency for money and nullable coverage. Step 7 lists and details use ledger.read, including auditor access. Only ledger.upload users see Upload. Step 8 validated bulk import passed three timed 10,000-row runs per suite. Keep validators/importRow.js and the transaction model aligned. Individual and bulk review are now available. Ledger → Batches provides recalculation and recent runs. Preview forced mode only on the original demo to preserve manual decisions. Changed rows have linked Review History entries.
- **Approved choices** — Calendar quarters. Reject the entire batch for dates outside the selected range with row numbers. Support mixed currencies with separate spend and coverage per currency and no conversion. Keep the description of upcoming features accurate. AI classification and configurable fiscal calendars are production work. Verified FX is for later evaluation.
- **Sequence** — Upload UI → parse and validate → detect duplicates → clean → classify by rules → calculate and persist → ledger views → integration tests. Stop after each checkpoint for owner verification. Use the approved recommendations without reopening settled decisions. Explain and ask about any material new choice.

- **Step 8 remaining cases** — TC-11 ingestion and individual review passed. Step 3 verified whole-set rejection of credit categorization and permitted exclusion. TC-14 runtime passed. Verify rule-creation validation via the Phase 1E admin API. Exports and rule creation remain pending.
- **Open gate** — Seven of eight Phase 1A cases passed. TC-18 verified the auditor quote denial only. The expected HTTP 200 export needs the Phase 1C implementation. The permissions matrix alone does not prove unfinished endpoints work.
- **Evidence** — [Step 7 results](RUN_LOG.md#step-7-integration-review) and [repeatable browser test](../backend/integration/phase1a.browser.js). Confirm current state with git status, git log and health checks when resuming. Test results describe the recorded revision.
- **Fixture** — [Sample CSV](../backend/src/seed/sample_ledger_2026_q3.csv), 2026-Q3, INR, exclude tax. Five calculated, one excluded, one pending. Gross 836.1695 tCO₂e. Resolve INV-1006 as professional services for 852.4055 tCO₂e. TC-04 uses packaging on a fresh fixture. Preserve the owner's demo data and password changes.

## Working agreement

- Work one checkpoint at a time. Explain material choices to the owner before implementing them. Wait for manual verification between steps.
- Read [the approved plan](../IMPLEMENTATION_PLAN.md), [decisions](DECISIONS.md), [verification matrix](TRACEABILITY.md) and [run log](RUN_LOG.md). Log checks, failures, fixes and pending work. Track deferred changes in [production upgrades](PRODUCTION_UPGRADES.md).
- Local internship demo only. Use synthetic data and simulated offsets. The sources are the 49-page standalone PRD and 60-page consolidated v4.0. Keep source PDFs and environment files private.
- Follow [setup instructions](../README.md). The web app runs at http://127.0.0.1:3000/login and the connection check at /status. The static prototype is separate. Confirm git status and running services before resuming. Preserve existing local credentials and data.
- Admin management and reporting screens are incomplete. Verify TC-18 export success when Phase 1C implements exports. No production deployment has been requested.
