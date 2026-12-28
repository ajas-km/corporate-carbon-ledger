# Phase 1E Step 14 · Local acceptance

The owner verified this five-role walkthrough for the local internship demonstration. Use illustrative data only. The temporary organization starts with a seven-row sample and a simulated INR 10,000 budget. No real payment, credit issuance, registry operation, assurance or filing occurs.

## Reproduce the checks

Start Docker Desktop and run `docker compose up -d --wait` from the project root. Use Node 24, npm, Git and Microsoft Edge. With the repository available, run `npm --prefix backend run acceptance`. This command needs npm registry access. Run it separately from other builds and benchmarks.

The script copies tracked application files and the acceptance fixture to a new temporary directory, omits environment files and installs both lockfiles there. It audits both dependency trees, generates Next.js types, typechecks, runs unit and replica-set tests, measures 13 paths on 30,000 rows, then runs eight focused Edge rehearsals covering provisioning, organizations, reporting settings, factors, mapping, projects, governance and audit (TC-08), followed by full regression and the five-role demonstration.

The [Node reporter](../scripts/acceptance-reporter.mjs) records structured test results. The [case map](../scripts/acceptance-coverage.mjs) requires the suite, file and full title for 31 distinct tests across TC-01–TC-25. The runner checks browser modes, rejects missing required results, skipped, failed, cancelled or unfinished tests and requires zero critical audit findings. Review the mapped assertions before updating a renamed test. Run `node --test scripts/acceptance-coverage.test.mjs` separately to exercise the failure checks.

The HTTP tests create unique local databases at loopback port 27018 on replica set rs0. The bootstrap test invokes the actual seeding functions twice and checks that edits survive. The browser harness builds Next.js in isolation, starts Express and the frontend on temporary ports, verifies health and uses temporary sessions. Each harness removes its own database on normal exit. The command does not recreate Docker volumes or run the normal seed CLI against the demo database.

## Owner walkthrough

With the normal dependencies installed, run `npm --prefix backend run preview:acceptance`. Wait for five Edge windows and the organization administrator's Overview. Use the role in the header to identify each window. Keep the five original windows open until the end. Switch tabs within the application or reload to see changes made in another session.

1. **Organization administrator.** In Fixture Industries check 2026-Q3, 836.1695 tCO₂e gross, 89.52% coverage and one pending invoice. In Ledger → Batches check five calculated, one excluded and one pending. Open calculated invoice INV-1001. Verify INR 205,000 × 0.42 kg/INR gives 86,100 kg and the factor shows v1.0, source and 2026-01-01 to open end. Check that Hotspots opens contributing rows. Keep the same sample throughout.
2. **Sustainability analyst.** In Review choose INV-1006. Categorize as Professional services with Invoice verified. Preview the change from 836.1695 to 852.4055 tCO₂e and confirm once. Review History should show the decision. The analyst has no Administration section. Packaging belongs to a separate TC-04 fixture.
3. **Treasury manager.** Open Treasury and preview Sundarbans & Coastal Mangrove Restoration for 2026-Q3 and two tonnes. Calculate and review the simulation. Verify INR 1,150 per tonne and INR 2,300 total. Confirm once. Check the simulated receipt, remaining budget INR 7,700 and stock 3,198. Reopen the receipt in Retirement history.
4. **Auditor.** Open Administration. Inspect TRANSACTION RECLASSIFIED and Simulated retirement. Check actor, target and balances. In Treasury verify that quote and confirmation controls are unavailable. In Reports preview the Q3 report and check scope, coverage, methodology and simulation warnings. Use only the disposable sample if testing a download.
5. **System administrator.** Check Platform settings, Organizations, factors, rules and projects. Open Fixture Industries through Organizations → Details → View audit history. Match the retirement reference to the auditor's record and return to platform scope. No configuration changes are required.
6. **Final reconciliation.** Reload the organization administrator window. Expect 852.4055 gross, 2 simulated retired, 850.4055 remaining, 100% eligible spend coverage and zero pending. Check the report limitation wording. Sign out and verify the confirmation and login page.
7. **Accessibility.** At desktop and tablet widths, use Tab, Enter and Escape to navigate a record dialog. Check that focus returns, status is readable without color, and labels, warnings and results can be understood with a screen reader. Record any issues separately. Automated browser checks do not certify accessibility.
8. Close all five original windows and let the terminal finish. Reopening the command creates a fresh scenario.

## Evidence guide

| Requirement | Where to verify |
|---|---|
| TC-01, 02, 09, 17, 18, 19, 21, 25 | Backend access, authentication and ingestion integration tests cover session state, role denials, tenant isolation, last administrator, read-only exports, rate recovery and invalid input. |
| TC-03, 04, 10–13, 20, 22, 24 | Ingestion tests cover the sample, packaging decision, replay and repeated fingerprints, credit exclusion, currency, whole words, factor versions, size limits and spreadsheet-safe exports. |
| TC-05–07, 15–16 | Retirement integration tests check exact stock, budget, footprint, concurrency, receipt and overview results. |
| TC-08, 14, 23 | Combined audit Edge test, persisted rule validation and timing, and append-only model tests. |
| AC-01–06 | Sample and malformed inputs, unresolved invoice, effective factor dates, version preservation and exclusions. See ingestion tests and the full Edge walkthrough. |
| AC-07–12 | Overview scope, hotspot drill-through, coverage, disclosures, period comparison, keyboard, chart tables and grayscale status checks in the browser suite. |
| AC-13–18 | Simulation warnings, caps and unchanged gross in retirement tests. Steps 2, 7, 11 and 13 cover account restrictions, catalog changes and audit evidence. |
| Material writes | Registration and account changes, ledger imports and review, recalculation, report generation, factor/rule/project/configuration changes and simulated treasury writes use scoped audit events. Creation has no prior state. Separate failed-write tests cover rollback. The authentication harness matches response request IDs to headers. This does not establish an external audit opinion. |

## Boundaries

All factors, projects and customers are illustrative. The sample demonstrates arithmetic and coverage on seven rows. Representative enterprise coverage, screen-reader sign-off, approved factors, retention rules and sponsor or compliance approval require separate evidence. Old transaction snapshots without effective dates display “Dates not recorded”. The app does not infer old values from today's registry. Standard and audit export schema 1.3.0 stays unchanged.

Use the [setup guide](../README.md#run-the-local-application) for a new local environment. For configuration review only, a future protected environment would supply a private replica-set MONGODB_URI, a unique JWT_SECRET, NODE_ENV=production, ALLOW_BEARER_AUTH=false, an exact HTTPS CORS_ORIGIN and an internal API_INTERNAL_URL for the frontend rewrite at build time. The current server listens on loopback. Review proxy topology, secure cookies, database permissions, secret storage, backup and restore, rate limits and retention before deployment. Local seeds are disabled in production. No external deployment is part of this checkpoint.
