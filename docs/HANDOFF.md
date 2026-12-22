# Project handoff

## Resume here · Phase 1B

[Phase 1A PR #1](https://github.com/ajas-km/corporate-carbon-ledger/pull/1) merged into main at 6fa053b. The local and remote `feat/phase-1b-ledger` branches started at that commit. **Next action** — Owner verified Step 1 at e47f3cb. D13–D14 approved. Step 2 implemented in backend/src/services/ledger.js. Owner verified all three Step 2 checks at 2d05d10. D15–D16 approved. Step 3 implemented in backend/src/services/duplicates.js. Owner verified Step 3 at db04886. Owner verified Step 4 at 7f966bc. Wait for owner verification of npm --prefix backend run check:classification before Step 6. classifyLedger(scope, parsedBatch, session) includes duplicates, cleaning and classification. Only RULE_ENGINE matches without a calculationStatus proceed to factor lookup. Preserve the in-memory classification rationale when designing persistence. The current transaction schema does not store this extra object. No HTTP ingestion or persistence yet. Phase 1A application code was tested at 67a157a. Phase 1B planning is approved. Step 1 is implemented in Workspace and LedgerUpload. Only organization defaults are fetched. File selection is local and temporary. See README for the walkthrough.

Read [D1–D16](DECISIONS.md), the [eight checkpoints](../IMPLEMENTATION_PLAN.md#1b--ledger-and-calculation), the matrix and run log. Inspect frontend/AGENTS.md, the current workspace, session permissions, /org/current, and prototype/index.html. The source PDFs are corporate_carbon_ledger_standalone_prd.pdf and corporate_carbon_ledger_prd_v4_0.pdf. Refer to §§6–7, 15–19 and Appendices A–B as needed.

- **Step 1 verified** — Authorized users can select a calendar period, currency, tax treatment and a CSV, JSON or sample source. Show limits, date range, file selection, correction and clear states on desktop and mobile. Use ledger.upload permission. Auditors cannot upload. Keep submission visibly unavailable until the real pipeline exists.
- **Approved choices** — Calendar quarters. Reject the entire batch for dates outside the selected range with row numbers. Support mixed currencies with separate spend and coverage per currency and no conversion. Keep the description of upcoming features accurate. AI classification and configurable fiscal calendars are production work. Verified FX is for later evaluation.
- **Sequence** — Upload UI → parse and validate → detect duplicates → clean → classify by rules → calculate and persist → ledger views → integration tests. Stop after each checkpoint for owner verification. Use the approved recommendations without reopening settled decisions. Explain and ask about any material new choice.

- **Open gate** — Seven of eight Phase 1A cases passed. TC-18 verified the auditor quote denial only. The expected HTTP 200 export needs the Phase 1C implementation. The permissions matrix alone does not prove unfinished endpoints work.
- **Evidence** — [Step 7 results](RUN_LOG.md#step-7-integration-review) and [repeatable browser test](../backend/integration/phase1a.browser.js). Confirm current state with git status, git log and health checks when resuming. Test results describe the recorded revision.
- **Fixture** — [Sample CSV](../backend/src/seed/sample_ledger_2026_q3.csv), 2026-Q3, INR, exclude tax. Five calculated, one excluded, one pending. Gross 836.1695 tCO₂e. Resolve INV-1006 as professional services for 852.4055 tCO₂e. TC-04 uses packaging on a fresh fixture. Preserve the owner's demo data and password changes.

## Working agreement

- Work one checkpoint at a time. Explain material choices to the owner before implementing them. Wait for manual verification between steps.
- Read [the approved plan](../IMPLEMENTATION_PLAN.md), [decisions](DECISIONS.md), [verification matrix](TRACEABILITY.md) and [run log](RUN_LOG.md). Log checks, failures, fixes and pending work. Track deferred changes in [production upgrades](PRODUCTION_UPGRADES.md).
- Local internship demo only. Use synthetic data and simulated offsets. The sources are the 49-page standalone PRD and 60-page consolidated v4.0. Keep source PDFs and environment files private.
- Follow [setup instructions](../README.md). The web app runs at http://127.0.0.1:3000/login and the connection check at /status. The static prototype is separate. Confirm git status and running services before resuming. Preserve existing local credentials and data.
- Admin management and reporting screens are incomplete. Verify TC-18 export success when Phase 1C implements exports. No production deployment has been requested.
