# Project handoff

## Resume here · 2026-12-22

Branch `feat/phase-1a-foundation`. The owner verified Step 6 at e9e0fc9. Step 7 integration testing is complete and awaits owner review. No merge or deployment performed.

- **Next after confirmation** — Phase 1B, first checkbox only. Add period selection and validated ledger intake with sample, CSV and JSON inputs, limits and duplicate handling. Start by reading [D1–D7](DECISIONS.md), the [plan](../IMPLEMENTATION_PLAN.md#1b--ledger-and-calculation) and the supplied PRD §§6, 15–19 and Appendices A–B. Explain choices before coding.
- **Open gate** — Seven of eight Phase 1A cases passed. TC-18 verified the auditor quote denial only. The expected HTTP 200 export needs the Phase 1C implementation. The permissions matrix alone does not prove unfinished endpoints work.
- **Evidence** — [Step 7 results](RUN_LOG.md#step-7-integration-review) and [repeatable browser test](../backend/integration/phase1a.browser.js). Confirm current state with git status, git log and health checks when resuming. Test results describe the recorded revision.
- **Fixture** — [Sample CSV](../backend/src/seed/sample_ledger_2026_q3.csv), 2026-Q3, INR, exclude tax. Five calculated, one excluded, one pending. Gross 836.1695 tCO₂e. Resolve INV-1006 as professional services for 852.4055 tCO₂e. TC-04 uses packaging on a fresh fixture. Preserve the owner's demo data and password changes.

## Working agreement

- Work one checkpoint at a time. Explain material choices to the owner before implementing them. Wait for manual verification between steps.
- Read [the approved plan](../IMPLEMENTATION_PLAN.md), [decisions](DECISIONS.md), [verification matrix](TRACEABILITY.md) and [run log](RUN_LOG.md). Log checks, failures, fixes and pending work. Track deferred changes in [production upgrades](PRODUCTION_UPGRADES.md).
- Local internship demo only. Use synthetic data and simulated offsets. The sources are the 49-page standalone PRD and 60-page consolidated v4.0. Keep source PDFs and environment files private.
- Follow [setup instructions](../README.md). The web app runs at http://127.0.0.1:3000/login and the connection check at /status. The static prototype is separate. Confirm git status and running services before resuming. Preserve existing local credentials and data.
- Admin management and reporting screens are incomplete. Verify TC-18 export success when Phase 1C implements exports. No production deployment has been requested.
