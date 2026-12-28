# Project handoff

## Phase 1E · Draft PR #7 review

The owner verified Corrections 1–5, including [all four Edge windows](PHASE_1E_VERIFICATION.md#correction-5) for D65-B, and authorized the Correction 5 commit and push. Keep PR #7 in draft. Stop after remote verification. Correction 6 (mapping-rule effective timestamps, regression checks and final clean acceptance) has not started and requires separate authorization. No merge is authorized. Earlier checkpoint instructions are historical.

## Phase 1E · All 14 checkpoints owner verified

The owner confirmed [Step 14 local acceptance](LOCAL_ACCEPTANCE.md) and authorized the final checkpoint commit, push, remote verification and draft PR against main. Stop for review. No merge or deployment authorized. See the [run log](RUN_LOG.md#phase-1e-step-14--local-acceptance) and [remaining production work](PRODUCTION_UPGRADES.md). Earlier notes are historical.

## Phase 1E · Step 13 owner verified

Owner verified the audit inspector and combined TC-08 and authorized commit, push, remote verification and Step 14 only. Earlier notes below are historical.

## Phase 1E · Step 12 owner verified

Owner verified the isolated governance walkthrough and authorized commit, push, remote verification and Step 13 only. Earlier notes below are historical.

## Phase 1E · Step 11 owner verified

Owner verified the isolated catalog and checkout walkthrough and authorized commit, push, remote verification and Step 12 only. Combined TC-08 remains due in Step 13. Earlier notes below are historical.

## Phase 1E · Step 10 owner verified

Step 9 was owner verified and pushed at f402fa8ac6835c53193028018a5073242005d705. Live GitHub HEAD matched the clean local branch before Step 10. The owner verified Step 10 and authorized commit, push, remote verification and Step 11 only. The project UI and combined TC-08 are still open. Earlier notes below are historical.

## Phase 1E · Step 9 owner verified

The owner verified Step 8. GitHub matched the clean local feature branch at ee51ba0062f889c462a1e2af506aca190bf12d05 before Step 9 started. The owner verified Step 9 and authorized commit, push, remote verification and Step 10 only. Combined TC-08 remains due in Step 13. Earlier notes below are historical.

## Phase 1E · Step 8 owner verified

The owner verified Step 7. The push to feat/phase-1e-admin-acceptance was verified against GitHub at 33ed9a5e8eab0406c6437b2a5d7c8cf0e6aeec6b before Step 8. The owner verified Step 8 and authorized commit, push, remote verification and Step 9 only. Combined TC-08 is still due in Step 13. Earlier checkpoint notes below are historical.

## Phase 1E · Step 7 owner verified

Step 6 was owner verified and pushed at 02f8e8f0fde084f6ec7fc1cd4967e61a4bf27387. Live GitHub HEAD matched before Step 7 began. The owner verified Step 7 and authorized commit, push, remote verification and Step 8 only. TC-14 and combined TC-08 remain open. The sections below are historical.

## Phase 1E · Step 6 owner verified

Step 5 was owner verified and pushed to feat/phase-1e-admin-acceptance at 0ec07598f79bd924f211f39cdd7a2d57a4fc29b9. The live remote matched local HEAD before Step 6 began. The owner verified Step 6 and authorized commit, push, remote verification and Step 7 only. Combined TC-08 remains open. Earlier notes below are historical.

## Phase 1E · Step 5 owner verified

Steps 1–5 passed owner verification. Step 4 was pushed at 92f5a08. The owner authorized Step 5 commit and push, remote verification and then Step 6 only.

Use [the isolated settings walkthrough](../README.md#phase-1e-step-5--reporting-settings). D54-B and D60-B govern own-organization defaults, profile metadata, locking and confirmation. See the [verification record](PHASE_1E_VERIFICATION.md). No factor changes, recalculation or new reporting schema. Earlier notes below are historical.

## Phase 1E · Step 4 owner verified

The owner verified Steps 1–4 and authorized Step 4 commit and push followed by Step 5 only. D1–D64 are approved. Preserve regular demo data, credentials and other worktrees. See the [verification record](PHASE_1E_VERIFICATION.md) and [run log](RUN_LOG.md). TC-14 creation and combined TC-08 remain open for Steps 8 and 13. Earlier checkpoint instructions below are historical.

## Phase 1E · Step 3 owner verified

Step 2 commit `07362bfb1a731b0ae40bca7c6e778577e86ac042` matched the remote Phase 1E branch. Step 3 was manually verified on `feat/phase-1e-admin-acceptance`. Use the README Step 3 walkthrough and `npm --prefix backend run preview:provision` with disposable accounts. Never put credentials in the handoff. Owner authorized Step 3 commit and push followed by Step 4 only. TC-14 and TC-08 remain open.

## Phase 1E · Step 2 owner verified

Step 1 pushed and verified on origin at `28eb2fc1dc0513c956fd2c7da740d476c3566eed`. Step 2 was manually verified on `feat/phase-1e-admin-acceptance`. The access editor and styles are included in the Step 2 commit. Use the README Step 2 walkthrough with `npm --prefix backend run preview:access`. Owner authorized Step 2 commit and push followed by Step 3 only. No regular demo changes.

## Phase 1E · Step 1 owner verified

GitHub confirmed PR #6 squash-merged at `e2eae6c0430372270344258b10f8203a84271c77`, tree identical to `7c701a4`. Local and remote main matched before branching. The owner approved D50-B through D64-B and the 14-step plan. Owner verified Step 1 and authorized its commit and push, then Step 2 only on `feat/phase-1e-admin-acceptance`, including the new [verification record](PHASE_1E_VERIFICATION.md). Use the README preview. Stop after Step 2 for owner verification. TC-14 and TC-08 remain open. Earlier pause instructions below are historical.

## Phase 1D · all four corrections owner verified

All ten original checkpoints passed owner verification. [PR #6](https://github.com/ajas-km/corporate-carbon-ledger/pull/6) was opened from `feat/phase-1d-green-treasury` at `c0ae989`. The owner approved four corrections, one at a time. 1D-R1 was owner verified and pushed at `1ad9119`. 1D-R2 was owner verified and pushed at `aa8ea16`. 1D-R3 was owner verified and pushed at `363338b`. The owner verified 1D-R4 and authorized commit, push and a second review. See the README two-tab walkthrough and [verification record](PHASE_1D_VERIFICATION.md). R4 was pushed at `0ace2e0`. The owner approved the two follow-ups. The PR description is updated. The owner verified the refresh fix and approved a squash merge into main. Check the linked PR for the final merge SHA. Verify the merged tree against the preserved feature tip. Stop before Phase 1E until the owner explicitly approves it. Preserve demo data and use disposable databases.

## Phase 1C · merged and verified

[Phase 1A PR #1](https://github.com/ajas-km/corporate-carbon-ledger/pull/1) merged into main at 6fa053b. [Phase 1B PR #2](https://github.com/ajas-km/corporate-carbon-ledger/pull/2) was squash-merged into main at `35d6894` on 2026-12-22 with owner approval. All eight checkpoints were manually verified. The merged tree matches 8e1f963 including both numeric fixes. Documentation PR #3 merged at fc9b94f. The owner approved all ten Phase 1C checkpoints and D20–D27. Step 1 was verified and pushed at b2be0d6. Step 2 was verified and pushed at ebaeb78. Step 3 was verified and pushed at 664d00f. Step 4 was verified and pushed at 621adc9. Step 5 was verified and pushed at 5122fb9. Step 6 was manually verified and pushed at 8ddf67f. Step 7 was manually verified and pushed at 643ba91. D28-A, D29-B and D30-B were approved. Step 8 was verified and pushed at a54004c. D31-B, D32-B, D33-A and D34-B were approved. Step 9 was verified and pushed at 115cc75. D35-B, D36-B and D37-B are approved. The owner verified Step 10 and authorized commit and push.

### Historical Phase 1C handoff

- Verify branch tips and health on resume. All ten checkpoints are verified. See PHASE_1C_VERIFICATION.md for results and limitations. Step 10 was pushed at 84dbc31. [Phase 1C PR #4](https://github.com/ajas-km/corporate-carbon-ledger/pull/4) was squash-merged into main at `60a17b3` on 2026-12-23 with owner approval. The merged tree matches the preserved feature branch at 3420357 including the owner-verified D38–D41 corrections. Phase 1D Step 1 was owner verified and pushed (90e43d9, verification 44a1716). D42–D49 approved. Step 2 verified and pushed at c1c1d86. Step 3 verified and pushed at 4c37539. Step 4 verified and pushed at b3e1437. Step 5 verified and pushed at b8bf2c5. Step 6 owner verified and pushed at 5037dcb. Step 7 owner verified and pushed at 59155c1. Step 8 verified and pushed at ef520d3. Step 9 owner verified and pushed at 9f1335b.
- Implementation references include backend/src/services/analytics.js, backend/src/routes/business.js and ledgerViews.js, frontend/src/components/Overview.tsx, Workspace.tsx, Ledger.tsx and Hotspots.tsx. The new Overview section and Hotspots navigation share the reporting period. Bars and table buttons open calculated-only scoped source invoices with read-only details. Keep the exact vendorKey filter distinct from substring vendor search.
- TC-18 and TC-24 passed in Step 9 automated tests. TC-14 rule creation remains due in Phase 1E. TC-07 passed via the actual Step 7 simulation API during Step 9. TC-11 passed individual and bulk review. D1–D41 remain approved.

### Fresh chat starting point

- Use the existing local internship workspace. Preserve feat/phase-1c-review-analytics as the completed Phase 1C branch. Verify git status -sb, git log -1 and the health endpoints. Preserve demo data. Review decisions persist. Preview is read-only and confirmation writes the row, batch, audit and linked transaction history together. Queue age uses transaction creation time for initial ingestion.
- All eight checkpoints are owner verified. [Numeric fixes and results](RUN_LOG.md#phase-1b-numeric-validation-fixes) cover direct API overflow, CSV and JSON precision, rollback and the 10,000-row benchmark. Test command from the root is npm --prefix backend run check:phase1b. It uses a temporary Docker database. Normal browser uploads persist.
- Before changes, read this file, IMPLEMENTATION_PLAN.md, DECISIONS.md, TRACEABILITY.md, RUN_LOG.md, PRODUCTION_UPGRADES.md, README.md and applicable AGENTS.md. Original private PDFs are in the sibling folder ../New folder/final. Never commit source PDFs or environment files.
- Preserve architecture, data and UI. Explain each step first. Present options, tradeoffs and a recommendation for material new decisions. Use the documented approvals. Test, update records and pause for manual verification before committing and pushing approved checkpoints. Keep MVP classification rule-based and AI for production.

Read [D1–D41](DECISIONS.md), the [Phase 1C checkpoints](../IMPLEMENTATION_PLAN.md#1c--review-analytics-and-reports), the matrix and run log. Inspect frontend/AGENTS.md, the current workspace, session permissions, /org/current, and prototype/index.html. The source PDFs are corporate_carbon_ledger_standalone_prd.pdf and corporate_carbon_ledger_prd_v4_0.pdf. Refer to §§6–7, 15–19 and Appendices A–B as needed.

- **Step 6** — POST /ledger/batches/upload and /sample call services/ingestion.js. One MongoDB transaction serializes imports per organization, calls classifyLedger, selects period-end factors, saves batch and rows with classification and factor evidence, then records BATCH_UPLOADED. Read summary.spendByCurrency for money and nullable coverage. Step 7 lists and details use ledger.read, including auditor access. Only ledger.upload users see Upload. Step 8 validated bulk import passed three timed 10,000-row runs per suite. Keep validators/importRow.js and the transaction model aligned. Individual and bulk review are now available. Ledger → Batches provides recalculation and recent runs. Preview forced mode only on the original demo to preserve manual decisions. Changed rows have linked Review History entries.
- **Approved choices** — Calendar quarters. Reject the entire batch for dates outside the selected range with row numbers. Support mixed currencies with separate spend and coverage per currency and no conversion. Keep the description of upcoming features accurate. AI classification and configurable fiscal calendars are production work. Verified FX is for later evaluation.
- **Sequence** — Upload UI → parse and validate → detect duplicates → clean → classify by rules → calculate and persist → ledger views → integration tests. Stop after each checkpoint for owner verification. Use the approved recommendations without reopening settled decisions. Explain and ask about any material new choice.

- **Step 8 remaining cases** — TC-11 ingestion and individual review passed. Step 3 verified whole-set rejection of credit categorization and permitted exclusion. TC-14 runtime passed. Verify rule-creation validation via the Phase 1E admin API. Rule creation remains pending.
- **TC-18** — Step 9 isolated integration verified both auditor quote denial (403) and standard export (200).
- **Evidence** — [Step 7 results](RUN_LOG.md#step-7-integration-review) and [repeatable browser test](../backend/integration/phase1a.browser.js). Confirm current state with git status, git log and health checks when resuming. Test results describe the recorded revision.
- **Fixture** — [Sample CSV](../backend/src/seed/sample_ledger_2026_q3.csv), 2026-Q3, INR, exclude tax. Five calculated, one excluded, one pending. Gross 836.1695 tCO₂e. Resolve INV-1006 as professional services for 852.4055 tCO₂e. TC-04 uses packaging on a fresh fixture. Preserve the owner's demo data and password changes.

## Working agreement

- Work one checkpoint at a time. Explain material choices to the owner before implementing them. Wait for manual verification between steps.
- Read [the approved plan](../IMPLEMENTATION_PLAN.md), [decisions](DECISIONS.md), [verification matrix](TRACEABILITY.md) and [run log](RUN_LOG.md). Log checks, failures, fixes and pending work. Track deferred changes in [production upgrades](PRODUCTION_UPGRADES.md).
- Local internship demo only. Use synthetic data and simulated offsets. The sources are the 49-page standalone PRD and 60-page consolidated v4.0. Keep source PDFs and environment files private.
- Follow [setup instructions](../README.md). The web app runs at http://127.0.0.1:3000/login and the connection check at /status. The static prototype is separate. Confirm git status and running services before resuming. Preserve existing local credentials and data.
- Admin management remains incomplete. Step 9 reports are owner verified. No production deployment has been requested.
