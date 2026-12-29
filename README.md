# Corporate Carbon Ledger & Green Treasury Manager

An internship project for estimating Scope 3 emissions from spending records and exploring simulated carbon offset retirements.

**Status** — Phases 1A–1D merged. All 14 Phase 1E checkpoints passed owner verification. Phase 1E is awaiting draft PR review. See the [five-role walkthrough](docs/LOCAL_ACCEPTANCE.md), [verification matrix](docs/TRACEABILITY.md), [decisions](docs/DECISIONS.md) and [production upgrades](docs/PRODUCTION_UPGRADES.md).

See the [development run log](docs/RUN_LOG.md) for results, retries and outstanding checks.

## Run the local application

Use Node.js 24, npm and Docker Desktop with Linux containers. From the project root run the following commands once for setup.

```sh
npm --prefix backend ci
npm --prefix frontend ci
docker compose up -d --wait
```

The database uses a named volume and initializes a single-node replica set named rs0. Port 27018 is bound to loopback. This unauthenticated local database is for synthetic data only. The application uses direct connection mode because the replica member's Docker hostname is private to the Compose network.

Before starting the API, copy backend/.env.example to backend/.env **only if absent**. Set JWT_SECRET to a unique random value. The following command generates one for local use. Keep it private and preserve any existing seed credentials.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

For a fresh local demo only, set SEED_ADMIN_EMAIL and a private temporary SEED_ADMIN_PASSWORD in backend/.env. Run `npm --prefix backend run seed:admin` followed by `npm --prefix backend run seed:catalog`. Replace the temporary password at first sign-in. The isolated acceptance commands below use separate generated accounts and need no normal demo seed.

In separate terminals from the root run:

```sh
npm --prefix backend run dev
```

```sh
npm --prefix frontend run dev
```

Open [System status](http://127.0.0.1:3000/status) and select **Check again**. Both rows should say **Connected**. The [proxied health endpoint](http://127.0.0.1:3000/api/v1/health) checks the API and writable database primary. No user accounts or seeds are needed at this checkpoint.

For frontend overrides, copy frontend/.env.example to frontend/.env.local. Keep PORT and API_INTERNAL_URL in sync. Restart after editing.

Run the following checks with both services running.

```sh
npm --prefix backend test
npm --prefix backend run test:db
npm --prefix backend run test:browser
npm --prefix frontend run typecheck
node scripts/check-health.mjs
```

The [Phase 1A browser test](backend/integration/phase1a.browser.js) needs both packages installed, Microsoft Edge and the running Docker replica set. It builds a separate copy of the frontend, uses the actual Next.js rewrite to an isolated Express instance and exercises all five roles against a temporary database. It does not need the normal development servers. The health script checks the normal running services separately.

Stop each development server with Ctrl+C. Use `docker compose stop` to stop the database without deleting its volume. To resume, run `docker compose up -d --wait` and start the two servers again.

## Authentication API

Use /api/v1/auth through the Next.js origin. Send JSON and a matching Origin on writes. Browser requests use the HttpOnly accessToken cookie. Responses include a sanitized user and organization except on logout.

| Route | Input and behavior |
| --- | --- |
| POST /register | fullName, organizationName, email, password and optional baseCurrency and country. Creates a workspace and signs in its ORG_ADMIN. |
| POST /login | email and password. Inspect user.mustChangePassword before opening business pages. |
| GET /me | Restore current identity and check user and organization status. |
| POST /change-password | currentPassword and newPassword. Replaces the cookie and invalidates earlier sessions. |
| POST /logout | Clears the browser cookie and records a logout for an active session. A separately copied token remains valid until expiry or password change. |

Local defaults are a 12-hour session, 10 failed credential submissions per 15 minutes and 300 total auth requests per 15 minutes per server-observed IP. Local proxy clients share that IP. Bearer fallback is off by default. Only session management accepts temporary-password sessions.

## Role and organization access

Login, registration, password changes and session restoration return data.permissions alongside the user and organization. The server derives [permissions](backend/src/config/permissions.js) from live membership on each request. Temporary sessions have no business permissions. Auditors can manage their own sessions and read permitted business data.

| Available API under /api/v1 | Scope |
| --- | --- |
| GET /org/current | Own organization |
| GET /ledger/batches and /ledger/transactions | All roles, current organization only. See Step 7 below. |
| GET /ledger/batches/:batchId and /ledger/transactions/:txnId | All roles, own organization only. Foreign and missing records both return 404. |
| GET /admin/users | System and organization administrators. Paginated account summaries. |
| PATCH /admin/users/:userId | Administrators can change role or status. Changes and audit entries commit together. The last active administrator is protected. |
| GET /admin/audit-logs | Administrators and auditors. Paginated event metadata without raw snapshots. |

Only system administrators can select another organization with the organizationId query parameter on user administration and audit history. Ledger and treasury scope never changes. Permissions for future modules are defined ahead of the handlers. An allowed request to an unfinished route still returns 404.

## Try the authentication screens

Open [Sign in](http://127.0.0.1:3000/login) or [Create a workspace](http://127.0.0.1:3000/register). Register with synthetic data to enter the workspace as its first organization administrator. The seeded platform administrator must replace the temporary password on first login. After changing it, use the new password on future visits. Running the seed again does not restore the original password.

The protected overview shows the active organization and role. Administration contains Users & access and Audit history where permitted. Earlier walkthrough references to Team or Audit history now refer to these sections. My account links to password changes. The upcoming feature descriptions are previews. Ledger now accepts illustrative uploads and returns saved batch results.

## Database models

The API initializes [ten Mongoose models](backend/src/models/index.js) and their indexes before reporting ready. This creates empty collections on first startup. It does not seed users or modify existing records. The database tests use a unique temporary database on the local Docker replica set and remove it on completion.

To inspect the local collections without changing them, run the following command from the project root.

```sh
docker compose exec -T mongo mongosh carbon_ledger --quiet --eval "db.getCollectionNames().sort()"
```

- The ledger keeps repeat fingerprints for audit. The ingestion service will decide which rows are duplicates.
- Manual decisions use `decisionReason` and `reviewNote`. The separate `reviewReason` describes why a row entered the queue.
- Load a factor and save only changes to its active flag or end date. Publish a new version for changes to the calculation basis.
- Audit logs and retirement records are append-only through the model hooks. Direct MongoDB writes bypass these hooks.
- Document validation runs on create and save. Future query-based budget and inventory updates must use atomic bounds checks. Tenant authorization and reference ownership belong in the API and services.

## Load the local demo

For a fresh setup, copy backend/.env.example to backend/.env if absent. Set SEED_ADMIN_PASSWORD there to a unique temporary password with at least eight characters, an uppercase letter and a digit (maximum 72 bytes). Keep the file private. Never commit it. Run from the repository root with Docker running.

```sh
npm --prefix backend run seed
```

This runs `seed:admin` and then `seed:catalog`. Each command commits its changes and audit entries in one transaction. The commands target only the default local Docker URI. Rerunning preserves existing passwords, edited rules and project balances. Changing the environment password does not reset an existing account.

On an empty database expect one platform organization, one system administrator flagged for a first-login password change, seven illustrative factors effective 1 January 2026, four exclusion rules, seven category rules, three simulated projects and 23 creation events. A second run should report zero additions.

The [seven-invoice sample CSV](backend/src/seed/sample_ledger_2026_q3.csv) is available for 2026-Q3 with INR and tax exclusion enabled. The expected first result is five calculated rows, one excluded and one pending, totaling 836.1695 tCO₂e.

## Try the prototype

Open [prototype/index.html](prototype/index.html) locally in a browser. The sample is preloaded. Select Review, classify INV-1006 as Professional services, choose a reason and save. In Treasury, preview 10 tonnes and confirm the simulation. Return to Overview to compare gross and remaining estimates. Refresh to reset.

This is an in-memory UI walkthrough. Upload previews, the demo budget and simulation history are illustrative. Authentication, file processing, bulk review and database persistence belong to the application build.

## Planned demo

1. Load seven sample invoices and inspect the five calculated rows, one exclusion and one unresolved transaction.
2. Review INV-1006 and trace the change from 836.1695 to 852.4055 tCO₂e.
3. Explore vendor and category hotspots, then simulate a retirement within a treasury budget. Gross emissions remain unchanged.

The demo uses illustrative emission factors. It provides no verified carbon credits or assured reporting.

## Planned stack

Next.js with TypeScript, Express with JavaScript ES modules, and MongoDB via Mongoose on a Docker replica set.

Use synthetic data only. Keep credentials, local database volumes and private ledgers outside version control.

## Verify Phase 1B Step 1

Sign in at http://127.0.0.1:3000/login with an upload-enabled account. Open Ledger. Check the organization currency and tax defaults. Select February 2024 (29 days), then Q3 2026 (1 July through 30 September). Change currency and tax treatment.

Choose an unsupported file using the picker’s all-files option or drop it on the selection area. Replace it with the illustrative CSV linked above or a JSON file. Check the name and byte count, then clear it. Select Sample ledger and check seven invoices, Q3 2026, INR and excluded tax. Clear the sample to return to file settings.

Repeat at phone width. An auditor can inspect Ledger but cannot see Upload. Leaving the tab clears an unsubmitted selection. Since Step 6, submitting a valid file saves a real local batch.

## Verify Phase 1B Step 2

From the repository root, run these commands after installing backend dependencies. The checker runs locally without credentials or database writes. It does not calculate emissions.

~~~powershell
npm --prefix backend run check:ledger
npm --prefix backend run check:ledger -- test/grouped-ledger.json
npm --prefix backend run check:ledger -- sample 2026-Q4
~~~

1. Expect seven INR transactions for 2026-Q3.
2. Expect two transactions in INR and USD. The [JSON example](backend/test/grouped-ledger.json) uses both grouping styles.
3. Expect a deliberate 400 VALIDATION_ERROR and seven date errors with the allowed Q4 range. The command exits with code 1. These codes describe the local validator, not a live HTTP response.

For another illustrative file, pass its absolute path, period and default currency after --. Relative paths start in backend. Defaults are sample, 2026-Q3, INR and tax exclusion enabled. Use UTF-8 CSV with a header or JSON containing an array or an object with a rows array. Settings are separate from file contents.

Each transaction needs txnDate (YYYY-MM-DD), vendorName (nonblank text) and rawAmount. Optional text fields externalTxnId, description and accountCode default to empty strings. Use strings for identifiers to retain leading zeros. Optional taxAmount defaults to zero and must be nonnegative. Blank currency uses the batch default. Supported codes are INR, USD and EUR. Quote amounts containing commas in CSV. JSON supports numbers and numeric strings. Omit currency symbols. The absolute value of rawAmount and the nonnegative taxAmount must each be below 70,368,744,177,664. Values that overflow, underflow to zero or lose decimal digits on numeric conversion are rejected for the entire batch. Use Node.js 24 to preserve JSON token text during validation.

The parser checks up to 25,000 transactions and 10 MB per file or 1 MB for direct JSON (1 MB = 1,048,576 bytes). Transaction numbers start at 1, excluding CSV headers and empty lines. Correct structural errors first. For readable records the validator lists field errors across the batch and returns no partial result.

## Verify Phase 1B Step 3

With the local Docker replica set running, run this command from the repository root.

~~~powershell
npm --prefix backend run check:duplicates
~~~

The check uses the bundled sample and a temporary database on port 27018. It removes only that database after the run. Expect one passing test and zero failures.

- The first seven rows are new. Replaying them excludes all seven and preserves the original amounts.
- Changing four currencies leaves three duplicates and four new rows. A separate organization sees seven new rows.
- Two identical payments in a fresh file receive distinct fingerprints. A 25,000-row check finds matches in the first and last lookup groups.

The detector only reads stored fingerprints. Test fixtures simulate earlier uploads and verify that excluded rows fit the existing model. The separate Step 6 check covers application writes and emissions totals.

Matching uses organization, date, normalized vendor, amount to two decimal places, normalized external ID and description, account code, effective currency and occurrence number. The counter restarts for each file. A separate file with an identical payment and no distinguishing identifier can match an earlier payment. Use distinct external transaction IDs when available.

## Verify Phase 1B Step 4

With the local Docker replica set running, run the following from the repository root.

~~~powershell
npm --prefix backend run check:cleaning
~~~

The test uses an isolated temporary database and the bundled seven-row sample. Expect one passing test, zero failures and these outcomes.

- Excluding tax reduces INV-1001 from ₹2,50,000 to ₹2,05,000. The six remaining invoices total ₹17,22,050 after cleaning, including INV-1006.
- Including tax retains ₹2,50,000 on INV-1001. The standalone GST payment INV-1005 stays excluded in both modes.
- An earlier duplicate takes precedence over a GST rule. Zero and negative amounts without an exclusion match require review and contribute zero.

Only active global and current organization exclusion rules participate. Lower priority numbers run first. Organization rules win equal priority, then ascending rule ID resolves any remaining tie. Exclusions apply regardless of confidence. Positive spend after tax adjustment is floored at zero and rounded to two decimals. Classification and calculation are later checkpoints.

## Verify Phase 1B Step 5

With Docker Desktop and the local replica set running, execute this command from the project root.

~~~powershell
npm --prefix backend run check:classification
~~~

Expect one passing test and zero failures. The test creates an isolated database, loads the sample rules and removes the database afterwards. It checks that INV-1001 through INV-1004 match freight, metals, packaging and cloud services respectively. INV-1007 matches business travel. Together they represent ₹15,41,650 in classified spend. INV-1005 remains excluded and INV-1006 requires review because no rule matched.

The checker also verifies that organization-specific rules win at equal priority. A first match scoring 0.75 qualifies. A first match scoring 0.74 requires review even with a higher-scoring rule later in the list. The in-memory result distinguishes NO_MATCH from BELOW_THRESHOLD. Both produce LOW_CONFIDENCE and UNMAPPED. Classification alone does not calculate emissions or save transactions.

## Verify Phase 1B Step 6

For a repeatable check with Docker running, use the following command at the repository root. It starts an isolated API, writes only to a temporary database, then removes that database.

~~~powershell
npm --prefix backend run check:calculation
~~~

For the interactive check, sign in at http://127.0.0.1:3000/login with upload permission. Use an India demo organization with the seeded catalogue and no previous sample upload for the first-run numbers. **Submitting in the app permanently adds a local batch, its transactions and an audit event.** Use only illustrative data.

1. Open Ledger, select Sample ledger and click Upload ledger. Expect 2026-Q3, 836.1695 tCO₂e, five calculated, one excluded, one needing review, and 89.52% INR coverage (₹15,41,650 out of ₹17,22,050).
2. If you want a second saved batch, choose Prepare another upload and submit the sample again. Expect seven duplicate exclusions, 0.0000 additional tCO₂e and N/A coverage. A previously imported sample may already give this result. Do not delete earlier records to repeat the check.
3. Open Audit history if permitted and check for BATCH UPLOADED. The result panel shows the just-saved batch. Open Batches to inspect saved history.
4. To check a rejection without saving, choose the sample CSV as a file with Q4 2026. Expect seven date errors. Correcting the period clears the outdated errors.

POST /api/v1/ledger/batches/upload accepts a multipart file field named file plus reportingPeriod, currency and excludeTax, or direct JSON with rows and the same metadata. POST /api/v1/ledger/batches/sample accepts JSON settings. Both require ledger.upload, a valid session and an allowed origin. Only reportingPeriod is mandatory in metadata. Currency and tax otherwise use organization defaults. File bytes are parsed in memory. The database keeps a fingerprint, batch metadata, transaction fields, rule evidence, applicable factor snapshots and summary, without archiving the file.

The returned summary uses spendByCurrency for separate gross, eligible and calculated amounts and coveragePercent. Single-currency totals are also available at summary level. Mixed-currency scalar money totals are null. Gross spend includes all submitted rows for reconciliation. Exclusions contribute no eligible spend or emissions. Missing or ambiguous factors require review. Coverage is null only when the currency has no eligible spend.

## Verify Phase 1B Step 7

This walkthrough only reads existing data. Sign in to the same organization used for the Step 6 sample. There is no need to upload it again.

1. Open Ledger → Batches. Filter by 2026-Q3 and Review needed. Find the original sample with 836.1695 tCO₂e. Check the uploader, upload time, batch code and INR coverage. A duplicate-only replay has its own batch with zero emissions.
2. Select **5 calculated**. Enter FastTrack in Vendor and apply filters. Open INV-1001. Check ₹2,50,000 original, ₹45,000 tax, ₹2,05,000 cleaned, factor 0.42 kg CO₂e/INR, 86,100 kg CO₂e and 86.1000 tCO₂e. Check the source and version. Close or press Escape. The filter should remain.
3. Reset the filters within this batch. Open INV-1005 for the tax exclusion and INV-1006 for the unmatched rule explanation. Select All batches to remove the batch constraint.
4. Search by invoice, vendor, description or account code. Combine status, category, currency and period as needed. Try a nonexistent invoice and reset. Previous and Next appear above 25 rows. Auditors can browse Batches and Transactions without Upload.

GET /api/v1/ledger/batches accepts reportingPeriod and status. GET /api/v1/ledger/transactions accepts reportingPeriod, batchId, calculationStatus, mappedCategory, currency, vendor and search. Search terms are case-insensitive literal text. Both lists accept page (default 1) and limit (default 25, maximum 100). History uses newest upload first, batch rows use original file order and the combined list uses descending transaction date. Summary cards describe whole batches. Detail views read saved evidence without recalculating.

## Verify Phase 1B Step 8

Start Docker Desktop and ensure the local replica set is running. From the repository root run the following.

~~~powershell
npm --prefix backend run check:phase1b
~~~

Expect 19 passing tests, no failures or skips, 836.1695 tCO₂e, 89.52% coverage and three timed 10,000-row runs under 5,000 ms each. The suite creates a temporary local database and removes it afterwards. It requires no personal login and does not upload into the normal application workspace.

Each measured multipart CSV uses unique invoice IDs, 100 vendors, two categories, 31 dates and varied amounts. Timing starts after CSV generation and includes multipart preparation, authenticated local HTTP processing, transaction commit and receipt of the response. Post-commit count and audit assertions run outside the timer. The separate 25,000-row case checks capacity. The benchmark excludes browser rendering and is not a production throughput guarantee.

The full regression commands remain npm --prefix backend test, npm --prefix backend run test:db, npm --prefix backend run test:browser and npm --prefix frontend run typecheck. These suites overlap. The focused check covers the currently available portions of TC-11 and TC-14. Manual review and TC-18 export checks passed in Phase 1C. The Phase 1E Step 8 preview below checks TC-14 through the rule creation API.

## Phase 1C Step 1 · historical checks before Step 2

1. Sign in at http://127.0.0.1:3000/login with an existing reviewer account. Use an organization with the Phase 1B sample. Avoid uploading another copy.
2. Open Review → Needs Review. Compare the navigation count to the unfiltered queue. Search for INV-1006 and apply filters. The badge always counts the whole organization.
3. Open the pending invoice. Check the import age, unmatched category explanation, INR 1,80,400 cleaned spend and zero contribution. Categorize, Exclude and Defer should be disabled.
4. Close details, filter by the displayed batch code, try a nonexistent invoice and reset. Switch to Review History and back. History is a placeholder until decisions exist.
5. With an existing auditor account, verify that the same queue is readable and action buttons are absent. An organization without pending rows should show an empty queue.

Step 2 supersedes the disabled actions and placeholder above. Confirmed decisions now persist.

## Verify Phase 1C Step 2

Use http://127.0.0.1:3000/login and an existing sample batch with INV-1006 still pending. Confirmation persists changes. Avoid replaying the sample in the same organization because duplicates are excluded.

1. In Review → Needs Review, open INV-1006. Choose Defer and Other. Check that an empty explanation is blocked. Enter “Waiting for invoice”, preview and confirm. Expect unchanged totals and age. Review History shows the deferral.
2. Reopen the invoice. Choose Categorize → Professional services → Invoice verified. Preview the change from 836.1695 to 852.4055 tCO₂e for the original sample batch. Editing a field requires another preview. Closing without confirmation cancels.
3. Confirm the categorization. The invoice leaves the queue. In Ledger → Batches check six calculated, one excluded and zero pending. Inspect Review History for the actor, time, reason and before/after evidence.
4. In Ledger → Transactions, open that calculated invoice and preview a reclassification to Packaging. Close without confirming to preserve the sample. Preview exclusion only on disposable data. Confirmed exclusions cannot be reopened here.
5. Auditors can inspect history and details but cannot submit decisions. TC-11 negative spend and TC-04 Packaging are covered in isolated tests.

The scoped POST /api/v1/ledger/transactions/:txnId/review/preview accepts action (CATEGORIZE, EXCLUDE or DEFER), updatedAt, decisionReason, optional reviewNote and mappedCategory only for categorization. PATCH the same path without /preview with the same fields plus previewId to confirm. GET /api/v1/ledger/review-history?page=1 lists up to 25 decisions per page. Reopen stale records before previewing again.

## Verify Phase 1C Step 3

Use an isolated demo organization if possible. Uploading and confirming decisions persist in that organization. Use [bulk-review.csv](backend/test/bulk-review.csv) once with 2026-Q3, INR and exclude tax. Repeating the upload creates excluded duplicates.

1. In Review → Needs Review, search BULK- and apply. Expect four pending rows. Select BULK-301 and BULK-302. Verify that other batches cannot be selected. Use Review selected to inspect the invoices.
2. Choose Categorize → Packaging → Other. Check that a blank explanation blocks preview. Enter “Packaging invoices verified”. Preview 0 → 0.75 tCO₂e and two pending. Close without confirming to check that neither row changes.
3. Preview again and confirm both. Review History should contain the shared explanation on both rows. Audit history for permitted roles should have one BULK_CATEGORIZE event.
4. Select BULK-303 and BULK-304. The negative amount makes categorization unavailable for the selection. Exclude both using Accounting correction. Confirm only on this disposable fixture. The batch should finish with two calculated, two excluded, zero pending and 0.75 tCO₂e.
5. Auditors can inspect but cannot select or submit. Selections persist across queue pages, clear on filter application or reset and are limited to 100 rows from one batch. If stale, reload Review and reselect.

POST /api/v1/ledger/transactions/bulk-review/preview accepts txnIds and matching versions (updatedAt strings in the same order), action CATEGORIZE or EXCLUDE, mappedCategory for categorization, decisionReason and optional reviewNote (required for OTHER). POST the same body with previewId to /api/v1/ledger/transactions/bulk-review. One MongoDB transaction saves all rows, a single batch summary, one audit event and one history entry per row linked to that event.

## Verify Phase 1C Step 4

Use an existing administrator or sustainability analyst account at http://127.0.0.1:3000/login. In Ledger → Batches, find the original seven-row sample with INV-1006 manually assigned to Professional Services. Do not upload a duplicate.

1. Open Recalculate batch. Leave Preserve manual categories selected. Preview the impact with unchanged illustrative rules and factors. Expect 852.4055 → 852.4055 tCO₂e, six calculated, zero pending, one excluded, one manual category preserved and 100% INR coverage.
2. Confirm the standard run, reopen and repeat. Check that totals do not increase. The dialog lists the latest five confirmed runs including unchanged runs. Audit history records BATCH_RECALCULATED. Changed rows alone get before/after entries in Review History.
3. Select Advanced · Replace manual categories. Check that a blank reason blocks preview. Enter “Verify automatic classification” and preview. With the original rules, expect INV-1006 to return to review and total emissions to fall to 836.1695 tCO₂e. **Close without confirming** to preserve the original demo. A confirmed forced run replaces manual categories in this batch and retains previous decisions in history.
4. On the completed Step 3 fixture, standard mode should preserve both exclusions and both manual categories at 0.75 tCO₂e. Auditors and treasury managers have read-only run history.

POST /api/v1/ledger/batches/:batchId/recalculate/preview accepts forceReclassify (boolean, default false) and reason. The UI sends the matching previewId and confirmed true to POST /api/v1/ledger/batches/:batchId/recalculate. Direct standard recalculation also accepts an empty object per E22. Forced runs require a nonblank reason, matching preview and explicit confirmation. GET /api/v1/ledger/batches/:batchId/recalculations returns the latest five runs for the scoped batch.

## Verify Phase 1C Step 5

Sign in at http://127.0.0.1:3000/login. In the same browser, open these read-only JSON endpoints. Use 127.0.0.1 consistently so the browser sends the session cookie. No upload or new retirement is needed.

- [2026-Q3](http://127.0.0.1:3000/api/v1/analytics/overview?reportingPeriod=2026-Q3) includes every batch for this organization labelled 2026-Q3. Sum the matching batch totals. The reviewed sample alone gives 852.4055 tCO₂e. With just the completed bulk fixture added, expect 853.1555 tCO₂e, 11 transactions, eight calculated, three excluded and zero pending. Other uploads can change these results.
- [Latest](http://127.0.0.1:3000/api/v1/analytics/overview?reportingPeriod=latest) selects the populated ledger period with the latest end date. A month takes precedence over a quarter ending the same day. availablePeriods lists populated ledger periods in that order. Step 6 uses this shortcut for D25.
- [All time](http://127.0.0.1:3000/api/v1/analytics/overview) follows E47. Each stored row is counted once. Replayed invoices remain in transaction counts and raw uploaded spend but excluded duplicates add no eligible spend or emissions.
- [September 2026](http://127.0.0.1:3000/api/v1/analytics/overview?reportingPeriod=2026-09) only includes that exact label. A quarter upload does not populate its months. An empty scope reports hasLedgerData false and null gross and remaining amounts. A populated scope can report zero emissions.
- [Invalid period](http://127.0.0.1:3000/api/v1/analytics/overview?reportingPeriod=2026-Q5) should return HTTP 400. A signed-out browser should receive HTTP 401 for a valid query.

Compare data.ledgerHealth.needsReviewTransactions to Review filtered to the same period. Check spendByCurrency separately. Single-currency spendCoveragePercent is null for no eligible spend and is also null across multiple currencies. No FX is applied. The top-level currency is the organization base currency.

Only RETIRED simulations count. Gross emissions remain independent of offsets. greenTreasury reports the organization's current fiscal budget in its own currency, independent of ledger period. Without a fiscal year or nonzero budget values it is null. Phase 1D will add treasury actions. No dashboard changes ship in Step 5.

## Verify Phase 1C Step 6

1. Sign in at http://127.0.0.1:3000/login and open Overview. Latest follows the latest populated period. Choose 2026-Q3 and reconcile gross, simulated retired, remaining, pending and per-currency spend coverage with the Step 5 API above. A reviewed sample plus the completed bulk fixture alone gives 853.1555 tCO₂e.
2. Choose All time and a month labelled empty. Expect a clear absence message. Show latest period returns to the populated scope. A period with only exclusions instead shows zero emissions and N/A coverage.
3. Select a specific period. Inspect transactions and check the reporting period filter. Return to Overview. Review transactions passes the period into the queue when there are pending items. Otherwise View batches opens matching batches. The navigation badge counts pending rows across the organization.
4. After a review, return to Overview to fetch updated totals. Check a phone-width layout and auditor read-only access. Budget is organization-wide. No budget configured and zero simulated retirements are expected before treasury setup.
5. In an empty organization, authorized uploaders can open sample or file preparation. Neither button saves anything until Upload ledger is confirmed. There is no need to re-upload an existing sample.

Optional local visual check in PowerShell with the isolated browser suite: set $env:CHECK_OVERVIEW='1' before npm --prefix backend run test:browser to save synthetic desktop and mobile screenshots under frontend/.local.

## Verify Phase 1C Step 7

1. Sign in at http://127.0.0.1:3000/login and select 2026-Q3. Check Largest contributors on Overview and open Hotspots. Both use the same reporting period. No new uploads are required.
2. Categories ranks calculated, non-excluded transactions by gross estimated emissions. Green bars represent tonnes, the orange line represents cumulative share, and chart numbers match table ranks. With the reviewed sample and completed bulk fixture alone, gross is 853.1555 tCO₂e and Raw materials & metals contributes 669.12 tCO₂e (78.43%). The last cumulative percentage should be 100% for positive gross. Other data changes the ranking.
3. Click a category bar or press Enter on its table button. Inspect INV-1002 for the sample metals calculation. Close the transaction then the breakdown. Compare the supporting invoices with the table total.
4. Switch to Vendors. Check Bharat Steel & Alloys in the original sample. Change Top 10 to Top 25. The chart shows up to ten, the table up to the selected limit (maximum 100). Percentages use the entire period even if some vendors are omitted. A vendor name groups only exact normalized vendor keys. Inspect a vendor and return to the same selection.
5. Test All time, an empty period, mobile width and auditor access. The table scrolls horizontally where needed. Drill-down is read-only. Spend remains separate per currency. Zero calculated rows show a message. A zero gross denominator yields 0% shares.

The signed-in [category API](http://127.0.0.1:3000/api/v1/analytics/hotspots/categories?reportingPeriod=2026-Q3) and [vendor API](http://127.0.0.1:3000/api/v1/analytics/hotspots/vendors?reportingPeriod=2026-Q3&limit=10) accept exact calendar periods or latest. Omitting the period returns all time. Shares use unrounded kg totals. The ledger accepts vendorKey for exact drill-down alongside the existing vendor text filter.

## Verify Phase 1C Step 8

1. Sign in at http://127.0.0.1:3000/login and open **Compare periods**. The latest populated period is compared with the preceding populated period of its type. With no matching period, expect guidance. No demo upload is needed.
2. For a disposable comparison example, run `npm --prefix backend run preview:comparison` from the project root with Docker MongoDB and Edge available. The isolated browser suite runs first, then opens Edge signed in as a test auditor. Close that window normally to allow cleanup. Keep the terminal running until it finishes. This uses a temporary database and a separate production build.
3. In that preview, confirm baseline 2026-Q3 and comparison 2026-Q4, one quarter apart. Look for **Compare with caution**, per-currency eligible spend and coverage, and a gross emissions decrease. The Q4 packaging invoice contributes 25 kg (0.025 tCO₂e). Changes subtract baseline from comparison. Coverage changes use percentage points.
4. Open the Q4 Packaging value and inspect Box supplier. Close both dialogs. Select Vendors and open Bharat Steel & Alloys in Q3 to inspect INV-1002. Confirm read-only details, new and absent contributors and the largest changes. Swap periods and check that absolute changes reverse sign. Percentage changes use the new baseline.
5. Select 2026-10 in the preview. No quarter should appear as its baseline. Check the tables at mobile width and use Tab and Enter to inspect a value. A missing or incompatible calculation basis suppresses changes. A zero baseline shows N/A for percentage change.

The signed-in GET /api/v1/analytics/comparison?baseline=2026-Q3&comparison=2026-Q4 uses a single organization snapshot. Gross and contributor differences are in kg CO₂e in the API and tonnes in the view. No FX conversion or offset adjustment is applied. The MVP records spend-based factor units, codes, rates and versions. These checks cannot establish whether every source invoice was uploaded or whether organizational boundaries changed outside the ledger.

## Verify Phase 1C Step 9

For an isolated walkthrough, run `npm --prefix backend run preview:reports` from the repository root with Docker MongoDB and Edge available. The production browser checks run first. A separate Edge window then opens Reports with a test auditor session. Keep the terminal running and close the window normally to let the test remove its temporary database. Files saved to your Downloads folder remain on your computer.

Alternatively, sign in at http://127.0.0.1:3000/login. **Each confirmed report generation writes an audit event in the current organization.** Previewing or cancelling does not. Ledger records are unchanged.

1. Select 2026-Q3 on Overview and choose **Export reports →**. Check the selected period, gross estimate, calculated count, unresolved and excluded counts, coverage and simulated retirements against Overview. The Reports tab also supports latest, populated months or quarters and all time.
2. Choose a format and inspect the organization, period, filters and privacy warning. Cancel. Check that no new event or file appears. Confirm a standard JSON and verify the metrics, transaction evidence and limitations. Reviewer notes and decision history must be absent.
3. Download the standard CSV package. Check summary, spend-coverage, transactions, category-hotspots, vendor-hotspots, retirements and methodology. Reconcile calculated kg divided by 1,000 with gross tonnes. Keep currencies separate. Direct CSV contains one row per invoice with report context in the first row, or one context row if empty. JSON and ZIP are preferable for long nested evidence.
4. In the isolated preview select 2026-Q4. The North supplier packaging transaction contributes 0.025 tCO₂e. Try filtering by vendor and category. Organization-wide offsets are unavailable for contributor filters. Select 2026-10 to check a period without eligible spend.
5. Return to Q3 without filters. As an auditor or administrator, inspect audit JSON or ZIP. Look for linked actor, time, action, reason, notes where available, before/after evidence and forced recalculation history. Audit ZIP adds decisions.csv and recalculations.csv. Analysts and treasury managers should see only the standard report.
6. Check Audit history for REPORT GENERATED and AUDIT REPORT GENERATED with actor ID, role, time, scope, format and transaction count. Try the controls at mobile width. An event records generation and cannot confirm that the file was saved.

The authenticated GET routes are `/api/v1/analytics/export/preview`, `/api/v1/analytics/export` and `/api/v1/audit/export`. Downloads require `format=csv`, `format=json` or `format=zip`. Optional filters are `reportingPeriod` (calendar month, quarter or latest, omitted for all time), `category` and exact normalized `vendorKey`. The UI confirms the resolved period before download. Each export reads a fresh snapshot. Concurrent edits can change results since preview. No two-period report or permanent server archive is created.

## Verify the PR #4 corrections

Run **npm --prefix backend run preview:corrections** once from the repository root with Docker MongoDB and Edge available. The browser checks run before two disposable sessions open. Keep the terminal running. The auditor window controls cleanup. Close it last. Any downloaded files remain on disk.

1. In the analyst window, Review History shows Reviewer restricted, timestamps, decision reasons and calculations. Private notes and reviewer identities are hidden, including your own previous notes. Reports offers standard downloads only. In the auditor window, Review History retains reviewer details and Reports includes audit evidence.
2. In the auditor comparison, select Vendors for 2026-Q4 and 2027-Q1. North supplier has 0.025 tCO₂e followed by an unresolved invoice. Check the warning and missing change. Swap periods and confirm neither direction claims a change for that supplier. Open the calculated invoice.
3. View 2027-Q1 on Overview, Hotspots and Reports. Tiny Co contributes 0.025 kg or 0.000025 tCO₂e. Compare JSON, single CSV and the ZIP summary. North supplier remains pending.
4. From Overview with Latest selected, Export reports should select the explicit 2027-Q1. From Hotspots with All time selected, expect All time. Entering Reports through the sidebar starts at Latest populated.
5. Select an empty month on Overview and export a single CSV. The one REPORT_METADATA row carries disclosures and zero transactions. Populated files use TRANSACTION on every invoice row. The ZIP transaction table remains empty for an empty scope.

## Verify Phase 1C Step 10

Read the [verification report](docs/PHASE_1C_VERIFICATION.md). For the three owner timings, run this from the repository root with Docker MongoDB and Edge available.

```powershell
npm --prefix backend run usability:1c
```

The command builds an isolated production copy and opens one practice window at a time. Use the prefilled temporary analyst login in each. Keep the terminal open. Wait for a **HUMAN** line in the terminal before closing each window normally. Closing it advances to the next exercise. The harness removes its temporary database on normal completion. Use the practice windows only, not the regular demo. Have [the custom CSV](backend/test/phase1c-custom.csv) ready.

1. **Sample** — Click Sign in, Load sample ledger, Upload ledger, then Overview. Look for Gross estimate **836.1695 tCO₂e**. Target under five minutes.
2. **Custom** — Sign in, choose Upload file and select the repository file `backend/test/phase1c-custom.csv`. Use 2026, Q3, INR and Exclude tax. Upload and return to Overview. Expect **5.45 tCO₂e** from two calculated invoices and one tax exclusion. Target under 15 minutes.
3. **Review** — Sign in and open Review. All 50 fictional Juniper Works invoices have been verified for Packaging for this exercise. Open one row and select Categorize, Packaging and Invoice verified. Preview impact and confirm. Select the remaining 25 checkboxes on page 1 and 24 on page 2 without changing filters. Choose Review selected and apply the same category and reason. Preview and confirm 49 decisions. Expect **No transactions need review.** Target under ten minutes. After the timer prints, check Overview for **12.5 tCO₂e**.

The first two timers start at the login request and end when the expected Gross estimate appears. The review timer runs from the loaded 50-row queue through its empty state. Send all three HUMAN lines and any issues. If a window was closed early, rerun for fresh tasks. For the visual check, try Tab, Enter and Escape, grayscale or high contrast, and native 200% browser zoom after recording the timings. Check that status labels, dialog focus, controls and report warnings are clear. Return zoom to 100% with Ctrl+0.
## Phase 1D Step 1 manual verification

The budget API uses the existing session. For the Treasury screen see Step 2 below. Use a disposable test organization. Successful changes persist and create audit history. To avoid any demo writes, run the isolated HTTP scenarios from the project root with `node --test backend/integration/access.test.js`.

1. Sign in as an organization administrator at http://127.0.0.1:3000/login. Inspect `/api/v1/org/current` first. In the application tab's developer console define this helper.

```js
async function testBudget(allocatedAmount) {
  const response = await fetch('/api/v1/org/treasury-budget', {
    method: 'PATCH', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({allocatedAmount, currency: 'INR', fiscalYear: 'FY2026-27'})
  });
  console.log(response.status, await response.json());
}
```

2. In a fresh test organization run `await testBudget(500000)`, then `await testBudget(600000.25)`. Expect 200, zero spent and remaining equal to allocation. Repeat the second call. No extra audit event should appear.
3. Run `await testBudget(-1)` and `await testBudget(1.001)`. Expect 400. Verify unchanged greenTreasuryBudget via `/api/v1/org/current` and greenTreasury via `/api/v1/analytics/overview`. Refresh Overview.
4. As admin inspect `/api/v1/admin/audit-logs?actionType=BUDGET_UPDATED` for two new events. The list exposes metadata only. The isolated tests check stored before and after values, spending locks and rollback.
5. Sign in as an analyst or auditor, redefine the helper and repeat the negative amount request. Expect 403 before validation. No credentials need to be copied.

The PATCH body requires all three fields. Use INR, USD or EUR and consecutive FYyyyy-yy years. Send a nonnegative plain JSON number below 2^46 with at most two decimal places. Spending is server-controlled. After spending begins a lower allocation than spent or a currency or fiscal year change returns 422.

## Phase 1D Step 2 manual verification

Use a disposable organization for successful edits. Changes persist and create budget audit entries. To preserve your existing allocation, cancel the editor before saving.

1. Sign in as an organization administrator or treasury manager. Choose a populated period in Overview and open Treasury. Check the simulation notice, fiscal year, currency, allocation, simulated spend and available amount. Compare all three emissions figures with Overview.
2. Change the reporting period. The organization budget stays fixed. Return to Overview to check the same selection. Check the empty-period message using an empty month from Overview.
3. Select Set budget or Edit budget. Try a negative allocation, 100.123 and a nonconsecutive year such as FY2026-29. Verify errors. Cancel and check the previous values remain.
4. In a fresh test organization save INR 500000.25 for FY2026-27. Reopen Treasury after refresh and verify the available amount. Check Audit history as administrator. With existing spend the year and currency must stay locked and allocation must cover spending.
5. Confirm analysts and auditors see read-only balances. At 375 px verify navigation, values and editor fit. No catalog, quote or retirement actions ship in this step.

## Phase 1D Step 3 manual verification

Sign in at http://127.0.0.1:3000/login and open http://127.0.0.1:3000/api/v1/treasury/projects in the same browser. All five roles can browse the shared local catalog. Check data.offsetProviderMode equals LOCAL_MOCK, read data.notice and inspect data.projects. Only active VERIFIED seed entries appear. This status has no real registry meaning. Stock is displayed without reservation. No project screen until Step 4.

With the original seed data, append these query strings to the projects URL.

| Query | Expected project codes or result |
|---|---|
| No query | PRJ-GS-3089, PRJ-GS-4112, PRJ-VCS-2041 |
| ?registry=VERRA_VCS | PRJ-VCS-2041 |
| ?projectType=CLEAN_ENERGY | PRJ-GS-4112 |
| ?country=india | All three |
| ?maxPrice=950 | PRJ-GS-3089 and PRJ-GS-4112 |
| ?registry=GOLD_STANDARD&projectType=CLEAN_COOKSTOVES&country=India&maxPrice=950 | PRJ-GS-3089 |
| ?country=Canada | Empty array |
| ?maxPrice=-1 | HTTP 400 VALIDATION_ERROR |

Country is a case-insensitive whole name. Maximum price is inclusive, in each listed currency without FX conversion. Use a nonnegative decimal below 2^46 with at most two fractional digits. Unknown and repeated filters are rejected. Compare availableTonnes and /api/v1/org/current before and after browsing. Both must remain unchanged. A private signed-out session should receive 401.

## Phase 1D Step 4 manual verification

1. Sign in and open Treasury. Scroll to Simulated project catalog below the emissions estimate. Check the simulation disclosure and compare the three original projects with the Step 3 API. The shared catalog is independent of the selected ledger period.
2. Select Gold Standard and Clean cookstoves, enter India and a maximum price of 950, then Apply filters. Expect PRJ-GS-3089 only. Expand Project details and check vintage 2025. Registry names are illustrative. Inventory and prices are simulated.
3. Apply 949 for no results. Try -1 and 100.123 for validation errors. Reset filters should restore all three projects and clear the fields. A maximum of 950 alone includes both Gold Standard projects.
4. On a mobile viewport, check that details, price and stock fit. Analysts and auditors can browse. Check that the budget and inventory remain unchanged. No quotes, payments or retirements are available in this checkpoint.

## Phase 1D Step 5 manual verification

Sign in as an organization administrator, treasury manager or sustainability analyst. Use the application tab console. This helper selects the original mangrove project and the latest populated period once. It sends an explicit month or quarter for each preview. Check that the organization has ledger data and an INR budget.

```js
const readData = async path => (await (await fetch('/api/v1/' + path)).json()).data;
const project = (await readData('treasury/projects')).projects.find(p => p.projectCode === 'PRJ-VCS-2041');
const period = (await readData('analytics/overview?reportingPeriod=latest')).reportingPeriod;
async function preview(tonnesToRetire, reportingPeriod = period) {
  const response = await fetch('/api/v1/treasury/quotes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({projectId: project.projectId, reportingPeriod, tonnesToRetire})
  });
  console.log(response.status, await response.json());
}
```

1. Run `await preview(50)` twice. At INR 1,150 per tonne totalCost is 57,500. Compare budgetRemainingAfter, availableTonnesAfter and remainingUnoffsetTonnesAfter with Treasury. Reopen Treasury and verify the original balances remain unchanged.
2. Run `await preview(project.availableTonnes + 1)`. Expect HTTP 200, eligible false and INSUFFICIENT_INVENTORY among blockers. Insufficient funds and excess footprint also produce blockers. An impossible projected balance is null. No reservation or write occurs.
3. Try `await preview(0.001)` and `await preview(1, 'latest')` for 400. An empty calendar period or mismatched currency returns 422. Unavailable projects return 404. Auditors receive 403.
4. The API accepts plain positive JSON quantities with at most two decimals, from 0.01 through 1,000,000 tonnes inclusive. Final cost rounds half up to cents. Zero or out-of-range costs return 422. Only LOCAL_MOCK previews are available. See Step 6 for the quote UI.

## Phase 1D Step 6 manual verification

1. Sign in as an organization administrator or treasury manager with a populated ledger period and INR budget. Finish any open budget edit. In Treasury select Preview quote for the Sundarbans project. Latest resolves to a specific period. All time and empty periods default to the latest populated month or quarter inside the dialog. A specific populated selection is preserved.
2. Enter 50 and select Calculate quote. At INR 1,150 per tonne expect INR 57,500. Compare current and projected balances. Change the quantity or period and verify the old quote disappears. Try 0.001 for validation and 4000 for insufficient stock under the original seed. Review is unavailable for blocked quotes.
3. Calculate an eligible amount. Choose Review simulation, check the project, quantity, period, cost and simulation notice, then edit beneficiary and optional reason. Since Step 8, confirmation persists a simulated record. Cancel for this check. Back to quote allows edits. Cancel or press Escape and reopen to verify the draft was discarded.
4. Check the budget, inventory and Overview remain unchanged. At mobile width check the dialog fits. Analysts can calculate only. Auditors can browse without quote controls. Execution is available from Step 8 onward.

## Phase 1D Step 7 manual verification

Step 8 enables browser confirmation. Use the isolated preview below to preserve demo records. Every successful API execution permanently adds a simulated receipt and an audit event, spends the organization's simulated funds and reduces shared project inventory. A different organization in the demo database still shares that inventory.

### Verify without changing demo records

1. In Treasury, calculate an eligible quote and open Review simulation. Cancel without confirming and check balances.
2. From the project root run `node --test backend/integration/ingestion.test.js`. This uses randomly named ledger_test databases on the local replica set and temporary application sessions. Inspect the TC-06, D45, TC-15, three TC-05/16 and D48 results. Expect no failures. These exercise the real HTTP handler with disposable records.
3. In the signed-in application console, use the following helper as a treasury manager or administrator with a populated INR period. Check the displayed quote before proceeding. The example sends only a declined confirmation, which must return 400 with no writes.

```js
const call7 = async (path, body) => {
  const response = await fetch('/api/v1/' + path, body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
  } : {});
  const json = await response.json();
  console.log(response.status, json);
  return json.data;
};
const item7 = (await call7('treasury/projects')).projects.find(p => p.projectCode === 'PRJ-VCS-2041');
const period7 = (await call7('analytics/overview?reportingPeriod=latest')).reportingPeriod;
const input7 = { projectId: item7.projectId, reportingPeriod: period7, tonnesToRetire: 1 };
const quote7 = await call7('treasury/quotes', input7);
const request7 = { ...input7, previewId: quote7.previewId, requestId: crypto.randomUUID(), confirmed: false };
await call7('treasury/retirements', request7);
```

### Optional successful execution in a disposable database only

After reviewing an eligible quote, explicitly confirm by sending `await call7('treasury/retirements', {...request7, confirmed: true})`. Repeat that same line with the same UUID. Expect 201 followed by 200 with identical receipt and certificate references. Verify one OFFSET_RETIRED audit event, 1 tonne less stock and remaining footprint, unchanged gross and a single cost deduction. Do not repeat the setup to retry an uncertain result. Preserve the original UUID and payload.

POST /api/v1/treasury/retirements accepts the three quote inputs plus previewId, requestId (UUID), confirmed (true), optional beneficiaryName (2–160 trimmed characters, blank or omitted defaults to organization) and optional retirementReason. A changed payload for an existing actor and request ID returns 409 REQUEST_ID_REUSED. Changed quote terms return 409 STALE_QUOTE when still eligible. Refresh and reconfirm with a fresh request ID. Insufficient funds, inventory, footprint or a currency mismatch return 422. Ineligible local projects return 422 and unknown projects return 404. All receipts are LOCAL_MOCK. There is no external purchase or registry action.

## Phase 1D Step 8 manual verification

**Confirmation persists a simulated retirement and consumes shared inventory.** To avoid changing regular demo records, run this command from the project root with the local MongoDB replica set running.

```powershell
npm --prefix backend run preview:treasury
```

The script builds a temporary app and opens a separate Edge window signed in as the owner of Fixture Industries. Use that window only. Leave PowerShell running. Closing the preview tab ends the session and triggers cleanup of its temporary database.

1. In Treasury select the Sundarbans project and preview 50 tonnes for 2026-Q3. Review the confirmation, cancel once and verify history still has only the original fixture.
2. Preview again. Check INR 57,500, supply an optional reason and confirm once. Inspect the simulated certificate, retirement reference, beneficiary and frozen project details. There is no real purchase, registry retirement or credit ownership.
3. Close the receipt. Expect INR 11,30,500 available, 3,150 tonnes in project inventory and 686.1695 tCO₂e remaining. Gross remains 836.1695 tCO₂e. Reload, return to Treasury and filter Retirement history by 2026-Q3 and PRJ-VCS-2041. Open the same receipt and compare references. The older fixture uses its project ID when no snapshot exists.
4. Expand Simulated retirement in Audit history. History readers with audit.read see user and audit IDs where available. Analysts and auditors can view receipts without confirming. Test at mobile width. History has ten rows per page and independent project and period filters.
5. If confirmation has an uncertain response, use Retry same confirmation while the dialog is open. After closing or reloading, check history before starting another request. Changed terms require recalculation and fresh confirmation.

GET /api/v1/treasury/retirements returns scoped completed simulations newest first in data.records with data.projects and data.periods for historical filter options. Optional query fields are projectId, reportingPeriod, page and limit (1–100). Pagination totals appear in meta.pagination. The API omits internal request identifiers and digests.

## Phase 1D Step 9 manual verification

Use a fresh `npm --prefix backend run preview:treasury` window as described in Step 8. Keep changes in the disposable organization.

1. In 2026-Q3 confirm a 50-tonne Sundarbans simulation. Note the certificate serial. Open Overview. Check gross 836.1695, simulated retired 150, remaining 686.1695 tCO₂e and available budget INR 1,130,500. The fixture already contains 100 simulated tonnes. Vendor and category rankings still use gross emissions.
2. Use Export reports from Overview. Check the resolved period and balances. Download JSON, Single CSV and CSV package. Match the serial in retirements, first-row retirementCertificates and retirements.csv respectively. Check summary.csv and methodology.csv. Simulated records carry simulated=true and LOCAL_MOCK. New certificates use the project code and registry stored at confirmation.
3. Filter by a category or vendor. The preview omits organization balances. Exports have null or blank retirement and budget totals and no certificate rows. Clear filters. All time includes completed simulations once, with the current organization budget independent of the ledger period.
4. Optional correction exercise in the disposable window only. Exclude the original calculated invoices INV-1002 and INV-1001 using a review reason. In 2026-Q3 gross becomes 80.9495, historical simulated retirements stay 150 and remaining is zero. Overview, Treasury and Reports should flag 69.0505 tCO₂e excess. Check the warning in All time and export disclosures. A new quote cannot proceed in this period.
5. Close the preview window for cleanup. The separate automated TC-07 scenario starts with 420.5 gross and executes 100 tonnes at INR 1,150, leaving 320.5 tCO₂e and INR 1,385,000.

Export schema 1.2.0 introduced current organization budget fields to metrics and summary, excessPeriods to report metadata, and simulation, fiscal year and snapshot details to retirement records. Earlier receipts without snapshots use available catalog references and may have missing metadata. Direct CSV keeps one transaction per row with report context only once.

## Phase 1D Step 10 manual verification

Run `npm --prefix backend run preview:treasury` with the local replica set running. Use the separate Fixture Industries window only. Follow the Step 8 and 9 checks above in one fresh session, confirming just once.

1. Use the keyboard to open the Sundarbans quote. Try 4,000 tonnes for 2026-Q3 and check that all three limits are explained. Cancel a valid 50-tonne preview and check that the budget, stock and history stay unchanged.
2. Confirm 50 tonnes once. Check the simulated receipt, reopen it after reload and reconcile the reference and totals with the dashboard and report. Expect gross 836.1695, simulated retired 150 and remaining 686.1695 tCO₂e. Stock should be 3,150 tonnes and available funds INR 11,30,500.
3. At phone width, check that labels, actions and the certificate remain usable. Confirm you can explain why gross stays fixed and why the receipt cannot establish a real offset. Close the preview tab and let PowerShell finish cleanup.

See the [verification record](docs/PHASE_1D_VERIFICATION.md) for automated coverage, limitations and the proposed PR summary.

## Phase 1D correction 1D-R1 manual verification

Run `npm --prefix backend run preview:treasury` from the repository root with the replica set running. Use only the disposable Fixture Industries window.

1. Select All time in Treasury. Open a Sundarbans quote and compare the selected month or quarter with the latest populated period. Cancel, select 2026-Q3 in Treasury and reopen. Expect 2026-Q3.
2. Try 0.001 and 1000000.01. Both should show a validation message. Try 1000000 without commas. The quantity passes validation but the available stock, funds and footprint block confirmation.
3. Calculate 50 tonnes for 2026-Q3. Review the project name, code, registry, type, location, vintage, price, quantity and INR 57,500 cost. Check that the confirmation shows the same terms.
4. Type a single letter surrounded by spaces as beneficiary. Confirmation should be disabled with an explanation. Enter two letters to enable it. Clear the field and confirm once. Verify the receipt names Fixture Industries and matches the reviewed project. Close the preview tab for cleanup.

The browser regression changes the disposable project's name after opening the dialog. A new quote displays the updated identity and a change notice. No manual database edits are needed. Execution still rechecks the quote and rejects later material changes.

## Phase 1D correction 1D-R2 manual verification

Start `npm --prefix backend run preview:treasury` with the local replica set running. Use the temporary Fixture Industries window only.

1. In Treasury change allocation from 1500000 to 1510000. In Audit history expand **Simulated budget update** with Enter. Check the actor, timestamp and audit reference. The fiscal year stays FY2026-27, spend stays INR 312,000 and available funds change from INR 1,188,000 to INR 1,198,000.
2. Return to Treasury. Confirm one 50-tonne Sundarbans simulation for 2026-Q3. Note the receipt reference and certificate. Open Audit history and expand **Simulated retirement**. Match the references, project code, period and INR 57,500 cost. Check for the simulation notice.
3. Expect spending to increase from INR 312,000 to INR 369,500 and available funds to decrease from INR 1,198,000 to INR 1,140,500. Inventory drops from 3,200 to 3,150 tonnes. Remaining footprint drops from 736.1695 to 686.1695 tCO₂e.
4. Reload, reopen Audit history and compare the entries at phone width. Close the disposable tab to trigger cleanup.

Only users with audit.read can access these entries. GET /api/v1/admin/audit-logs retains action codes OFFSET_RETIRED and BUDGET_UPDATED and adds event-specific treasury details. Missing historical balances are shown as “Not recorded”. Private reasons, beneficiary names and raw snapshots are excluded from this audit response.

## Phase 1D correction 1D-R3 manual verification

Start `npm --prefix backend run preview:treasury` with the local replica set running. Use a fresh Fixture Industries preview only.

1. In 2026-Q3 compare Treasury and Overview. Expect INR 1,188,000 available, 836.1695 tCO₂e gross, 100 simulated tonnes and 736.1695 remaining. Overview and the report preview should show 11.96% simulated offset coverage.
2. In Treasury confirm one 50-tonne Sundarbans simulation. Expect INR 1,130,500 available, 150 simulated tonnes and 686.1695 remaining. Gross stays fixed. Compare Overview and Reports for 2026-Q3. Both should show 17.94% of gross.
3. Download JSON, Single CSV and CSV package. Check `metrics.offsetCoveragePercent`, the first CSV row and ZIP `summary.csv` for 17.94. Filter by category or vendor. The preview hides simulated offset coverage, JSON uses null and CSV leaves it blank. Spend coverage remains separate.
4. Clear the filter. Optionally follow the Step 9 correction exercise in this disposable session. With 80.9495 gross and 150 simulated tonnes, expect 185.3% coverage, zero remaining and an excess warning. Close the preview tab for cleanup.

Export schema 1.3.0 adds offsetCoveragePercent. The percentage is 100 × simulated retired tonnes / gross tonnes, rounded to two decimals without a cap. A positive gross with no simulations gives 0%. For zero or missing gross, coverage is unavailable. Treasury now reads the budget and emissions from one Overview snapshot, including after saving a budget. An unconfigured budget uses the snapshot currency and zero amounts.

## Phase 1D correction 1D-R4 manual verification

Use a fresh `npm --prefix backend run preview:treasury` session with the replica set running. Stay in the disposable Fixture Industries window. Keep the original tab open until the end.

1. In the original tab select 2026-Q3, preview 50 Sundarbans tonnes and choose Review simulation. Leave the confirmation open. The quoted cost is INR 57,500.
2. Open the same dashboard URL in a second tab of that window. In Treasury change the allocation from 1500000 to 1510000. Wait for “Budget saved.”
3. In the original tab confirm the old quote. Expect a terms-changed message and a request to calculate a fresh quote. The confirmation action should disappear. In the second tab refresh and verify one original receipt, 3,200 tonnes in stock, INR 312,000 spent and INR 1,198,000 available. Audit history should show the budget edit without a new retirement.
4. Return to the first tab. Recalculate 50 tonnes, check projected funds of INR 1,140,500, review and confirm once. Match the certificate with the new simulated audit entry. Check two receipts total, stock of 3,150 and spend of INR 369,500.
5. Check 2026-Q3 Overview and Reports for 836.1695 gross, 150 simulated tonnes, 686.1695 remaining and 17.94% coverage. Verify the new serial and coverage in a JSON download. Close the second tab first, then the original tab to let the preview clean up.

The automated browser suite also changes project terms, eligibility and invoice decisions in its temporary database. No manual database edits are needed.

## Phase 1D post-review refresh check

Use a fresh disposable preview and follow steps 1–3 of the 1D-R4 walkthrough above. After the first tab rejects the old quote, click Cancel. Without reloading or switching tabs, verify the first tab now shows INR 1,510,000 allocated, INR 312,000 spent and INR 1,198,000 available. Expect one existing receipt and 3,200 Sundarbans tonnes. No new retirement is needed. Close the second tab first, then the original preview.

## Phase 1E Step 1 — Administration navigation

With Docker MongoDB running, use `npm --prefix backend run preview:admin` from the repository root. It builds a separate production frontend, starts a temporary API and uses a disposable replica-set database. No regular account or password is needed. Keep the terminal running. Close each preview window to advance. Allow time for automated fixture setup between windows and wait for the command to finish cleanup.

1. **Organization administrator** — Open Administration. Users & access shows the Fixture Industries owner. Switch to Audit history and find USER REGISTERED. Use Tab and Enter to return to Users & access. Verify the active section and organization are clear.
2. **System administrator** — Verify the platform account list and seed audit activity. The tenant owner must be absent. Narrow the window and switch sections again.
3. **Auditor** — Administration opens directly to Audit history. No user directory or management controls appear.
4. **Treasury manager** and **sustainability analyst** — Each should have no Administration, Team or Audit history sidebar entry. Check Overview, Ledger, Treasury, Reports and My account remain reachable.
5. For both administrators check that leaving Administration and returning opens Users & access again. There are no separate Team or Audit history sidebar links. Editing controls were added in Step 2.

Record owner results separately from automated checks. See [Phase 1E verification](docs/PHASE_1E_VERIFICATION.md).

## Phase 1E Step 2 — User access management

Run `npm --prefix backend run preview:access` with Docker running. Use only the two temporary Edge windows. Keep the terminal open and copy its **Temporary organization ID for access review**. The normal demo and its credentials are separate. Close the first preview to advance and close the second to finish cleanup.

1. **Organization administrator** — Open Administration → Users & access. Check Fixture Industries, your account, Alex Morgan, the role, status and last login. Alex starts as an active sustainability analyst. There is no platform role option for Alex.
2. **Cancel** — Edit Alex, select Auditor and leave the reason blank. Review change stays disabled. Add a reason, review the current and proposed values, then cancel. Refresh users. Alex remains an analyst.
3. **Stale edit** — Duplicate the dashboard tab and open Administration in both. In one tab change Alex to Auditor with a short reason and confirm. In the older tab attempt to suspend Alex with a reason. Expect an access-changed message. Cancel and refresh users to see the new role. Close the duplicate tab.
4. **Status** — Suspend Alex, confirm and refresh. Reactivate Alex and confirm. Inspect Audit history for USER ACCESS UPDATED with both states, the reason and actor. Cancelled and stale edits must have no event.
5. **Last administrator** — Try suspending your own account while Alex is an auditor. Confirm with a reason. Expect a refusal to remove the last active administrator. Close with Escape and check that the owner stays active.
6. **System administrator** — Close the first window. In the second, open Administration. Verify the platform account is separate. Expand Organization scope, enter the temporary ID and apply. Verify Alex is visible. Change Alex back to Sustainability analyst, inspect the selected audit scope and return to platform. Check mobile width. Scope applies only to these two directories.

This checkpoint covers existing accounts. Role changes apply on the next authenticated request. Reload another signed-in workspace to refresh navigation. Suspension invalidates prior sessions and reactivation requires fresh sign-in. Omit sensitive information from reasons, which are visible to authorized audit readers.

API clients must read `accessVersion` from GET /api/v1/admin/users and include it with `confirmed: true`, a nonblank `reason` (up to 500 characters) and a changed role or status in PATCH /api/v1/admin/users/:userId. Only system administrators can supply the optional organizationId query parameter. Re-read after a 409 STALE_ACCESS response.

## Phase 1E Step 3 — Employee provisioning

With Docker running, use `npm --prefix backend run preview:provision` from the project root. Keep the terminal open. A temporary production build opens two Edge windows with separate cookies, one for the administrator and one for employee sign-in. Use illustrative identities and unique test passwords. Do not record or share credentials in screenshots, audit reasons or verification notes.

1. In Users & access select **Create user**. Enter Sam Taylor and `sam@example.org`, select Sustainability analyst and verify System administrator is absent. Review the account, cancel and verify no user appeared.
2. Repeat and confirm creation. Use the displayed temporary password in the employee window. Select **Done** in the administrator window. Check that the user is active with Password change required. No password can be retrieved from the list. An attempt to create the same email with different capitalization should fail.
3. In the employee window verify the mandatory password screen. Reload and confirm the workspace remains blocked. Replace the password with a different test password following the form instructions. Verify Overview opens without Administration. Sign out, verify the temporary password fails, then sign back in with the replacement.
4. In the administrator window **Refresh users** after the employee password change. The pending flag should clear. Choose **Reissue password** for Sam. Review is disabled for a blank reason. Give a short non-sensitive explanation, review and cancel. Reload the employee window and verify the session still works.
5. Reissue again and confirm. Reload the employee window and verify sign-in is required. The previous password must fail. Use the new temporary password and verify mandatory replacement repeats. Close the administrator handoff with Escape. Check the dialog at phone width too.
6. In Audit history check USER PROVISIONED and TEMPORARY PASSWORD REISSUED with actor, target and reissue rationale. No password or hash should appear. Verify no self-reissue control. Close both preview windows and wait for cleanup.

POST /api/v1/admin/users accepts fullName, email and role. Only system administrators can supply an explicit organizationId. POST /api/v1/admin/users/:userId/reset-password takes confirmed=true, reason and accessVersion from the latest user list. Both return a safe user record and temporaryPassword once on success. Transfer it privately. If interrupted, refresh the directory and reissue if necessary. No email delivery. Reissue is for other active, non-system accounts in the selected active organization. Use My account for your own password.

## Phase 1E Step 4 — Organization management

Run `npm --prefix backend run preview:organizations` from the repository root with Docker running. Keep the terminal open. A separate production build and disposable database serve two Edge windows with independent sessions. Use test credentials only. The first window is signed in as system administrator. The second opens registration.

1. Register **Lifecycle Industries** in the second window using an illustrative email and your own temporary test password. Remember it for fresh login. Verify Administration has no Organizations section. Load the sample ledger for 2026-Q3 with INR and tax excluded. Note the batch and 836.1695 tCO₂e.
2. In the platform window open Administration → Organizations and **Refresh organizations**. Inspect Carbon Ledger Platform. It is protected, with no suspension action. Open Lifecycle Industries details and verify its ID, country, currency and member counts.
3. A blank reason disables suspension. Add a reason, select **Suspend organization**, check the proposed change and cancel. The tenant should still work on refresh.
4. Repeat with a non-sensitive reason and **Confirm suspension**. Reload the tenant window. Expect a sign-in screen and a suspension notice. Signing in while suspended must fail. Existing open pages are rechecked on the next request or visibility refresh. There is no live push notification.
5. Reopen the suspended organization details. **View users** shows a read-only list. Audit history for that scope shows ORGANIZATION SUSPENDED with actor, target, reason and status change. No event for cancellation. This selection grants no access to the tenant ledger or Treasury.
6. Return to Organizations. At phone width open the details, enter a reason, select **Reactivate organization** and **Confirm reactivation**. Reload the tenant window. It must remain signed out until a fresh login. Sign in again with the same credentials. Check the original batch, totals, membership and both lifecycle events in Audit history.
7. Close both Edge windows and wait for the command to finish cleanup. Do not enter test credentials in verification notes.

Only SYSTEM_ADMIN may GET /api/v1/admin/organizations (page and limit), GET /api/v1/admin/organizations/:id and PATCH that ID with status ACTIVE or SUSPENDED, confirmed=true, a 1–500 character trimmed reason and the statusVersion returned by details. Reopen stale details after HTTP 409. No organization deletion or reporting settings edits are provided here.

## Phase 1E Step 5 — Reporting settings

Keep Docker running and execute `npm --prefix backend run preview:settings` at the repository root. The preview opens a new disposable organization administrator session on Administration → Reporting settings. Do not use regular demo data. Close the original preview window last to clean up.

1. Check Fixture Industries, IN, INR, Exclude tax and BRSR aligned. Set the legal entity code to DEMO-5, choose General GHG, USD and Include tax. Leave country at IN for the sample exercise. Review changes stays disabled with a blank reason.
2. Give a non-sensitive reason. Review the before and after values at phone width. Cancel, then Reload settings. Confirm the saved defaults remain unchanged.
3. Optional stale check — duplicate the browser tab, navigate to Administration → Reporting settings in the duplicate and leave it open. Repeat the changes in the original and confirm. Attempt another change in the older tab. Expect a conflict and a request to reload settings. Close the duplicate.
4. Check My account for IN and USD. Open Overview → Upload file. Expect USD and Include tax. Select the sample instead. The sample explicitly uses INR and excludes tax. Upload and check 836.1695 tCO₂e.
5. Reopen Reporting settings. Country and base currency are now locked. The framework hint, code and tax preference remain editable. Change the tax default back to Exclude tax with a reason and confirm. Check that the prior batch still shows its original values and that new file uploads default to Exclude tax.
6. Check Audit history for REPORTING SETTINGS UPDATED, actor, organization, changed values and reason. Cancelled or rejected edits create no event. Close the preview and allow cleanup.

GET and PATCH /api/v1/org/reporting-settings are limited to administrators in their own organization. The system administrator's selected user/audit scope does not apply. PATCH requires settingsVersion, confirmed=true, a trimmed reason of 1–500 characters and one or more allowed preferences. New file forms use the saved defaults, which can be overridden per upload. Country and base currency lock on the first ledger batch, configured Treasury budget (including a zero allocation with fiscal year) or simulated retirement. Treasury budget currency remains independently administered. Reporting framework hints describe current metadata on newly generated reports, including those covering historical periods. Legal entity code is profile metadata. The organization name remains fixed. No existing ledger rows, receipts or previously downloaded files are rewritten.

## Phase 1E Step 6 — Emission factor API

Keep Docker running. From the repository root run each command separately in PowerShell. This terminal walkthrough uses a new temporary MongoDB database, a local API on a random port and generated sessions for each run. Let each run finish so the harness can remove its database. No sign-in or regular demo data is needed.

```powershell
npm --prefix backend run preview:factors
npm --prefix backend run preview:factors -- --rate=0.50
```

Read the **Registry |** lines. Each upload represents INR 100 of freight. The new version starts on September 30, 2026. The applicable date is the reporting period end.

| Check | Default rate 0.35 | Rate 0.50 |
| --- | --- | --- |
| Original Q3 and July before start | v1.0, 42 kg CO2e | v1.0, 42 kg CO2e |
| New Q3 on start | v2, 35 kg CO2e | v2, 50 kg CO2e |
| Disabled | v1.0, 42 kg CO2e | v1.0, 42 kg CO2e |
| Reactivated on inclusive end | v2, 35 kg CO2e | v2, 50 kg CO2e |
| October after end | v1.0, 42 kg CO2e | v1.0, 42 kg CO2e |

Expect 403 for the organization administrator write, 201 for system publication, 400 for an in-place rate edit and 409 for both a conflicting start and a stale edit. Check that the predecessor stays open and both stored rows stay unchanged. Look for one FACTOR_CREATED and two FACTOR_UPDATED events with SYSTEM_ADMIN and the revision reason. Each run should end with one pass and zero failures. Factor screens are Step 7.

### Registry contract

- Both administrator roles can GET `/api/v1/admin/emission-factors` with page, limit (maximum 100), exact factorCode, category and isActive filters. Results include disabled and scheduled versions by default. Active alone does not imply applicability to a period.
- SYSTEM_ADMIN can POST a unique factorCode, category, region, currencyOrUnit, factorValueKgCo2e, version, sourceName and effectiveFrom. Optional fields are methodologyType (defaults to SPEND_BASED), effectiveTo (defaults to null) and isActive (defaults to true). Dates use YYYY-MM-DD inclusive UTC. Spend-based currency must be INR, USD or EUR. Activity-based metadata does not enable activity calculations.
- SYSTEM_ADMIN can PATCH the same path with /{factorId} appended. Send the latest lifecycleVersion and isActive or effectiveTo, or both. Use null to reopen the end date. Publish a separate code for revised basis or start dates. Both write operations require confirmed=true and a trimmed reason of 1–500 characters. Registry operations reject organization overrides.
- The most recent applicable start wins. Equal active starts for the same category, methodology, region and currency/unit conflict. Closing or disabling a newer version can make an older open version applicable again. No implicit predecessor change, ledger rewrite or automatic recalculation occurs.

## Phase 1E Step 7 — Factor administration UI

With Docker running, use `npm --prefix backend run preview:registry` from the repository root. Allow the production build to finish. Two Edge windows open on Administration → Emission factors with disposable sessions. Keep both open during verification. No credentials are needed.

1. Find **Publish factor** in the system administrator window. Fixture Industries should show **Read only** with no publication or edit buttons. Check a category filter and clear it.
2. In the system window, find EF-IN-FREIGHT-2026-V1 (0.42 kg CO₂e / INR). Select **New version**. Keep the copied freight category, region IN, spend-based method, currency INR and illustrative source. Enter DEMO-FREIGHT-V2, version v2, rate 0.35 and effective start 2027-01-01. Keep it enabled with no end date.
3. Check that a blank reason disables **Review changes**. Enter “Review freight rates”. Review at phone width and cancel. The draft should remain. Filter the other window by the new code and confirm no result. Review again and confirm in the system window.
4. Reapply the exact code filter in Fixture Industries. Check the new rate and start date. Clear filters and verify the original version still has its original rate and open end.
5. In the system window open **Edit availability** for the new factor. For an optional stale check, first open the same editor in a duplicate tab. Disable the new factor in the original with a reason and confirm. If using a duplicate, try disabling it there too. Expect a reload request and close the duplicate.
6. Re-enable the new factor and set the inclusive end to 2027-12-31 with a reason. Verify the code, rate and start cannot be edited in place. Check the saved dates. An end earlier than the start should be rejected.
7. Check platform **Audit history** for one FACTOR CREATED and two FACTOR UPDATED entries with actor, factor details, availability and reason. Cancelled and rejected attempts add no events. Close both preview windows and allow terminal cleanup.

These are illustrative global factors. Enabled versions apply only within their dates and the latest matching start wins. Activity-based entries are reference data only. Publication does not recalculate previously saved rows.


## Phase 1E Step 8 — Mapping rule API

Keep Docker running and use `npm --prefix backend run preview:rules` from the repository root. This terminal walkthrough starts a local API on a random port with generated sessions and a disposable replica-set database. No login or regular demo data is needed. Let the process finish for cleanup. Step 9 covers the browser interface.

Read the **Rules |** lines. Check that TC-14 rejects a backreference, an overlength pattern and an invalid expression with 400 VALIDATION_ERROR and no writes. Nested repetition should return 201. The measured 100 KiB classification includes compilation of the saved pattern and should take less than 50 ms. It excludes HTTP and database latency.

The fixture sends new Pilot Supply invoices to two organizations. The global packaging rule starts at priority 5. The first organization's travel rule starts at 5 too.

| Preview label | Expected result | Explanation |
| --- | --- | --- |
| local-tie | BUSINESS_TRAVEL | The local rule wins the tie |
| other-organization | PACKAGING | Only the global rule applies |
| lower-precedence | PACKAGING | Local priority changes to 6 |
| higher-precedence | BUSINESS_TRAVEL | Local priority changes to 4 |
| disabled | PACKAGING | Disabled local rule is ignored |
| exact-code | TAX_OR_DUTY | The local rule becomes an account code exclusion |
| other-with-code | PACKAGING | The exclusion stays local |
| exclusion-before-category | TAX_OR_DUTY | Exclusions still run before categories when the global priority changes to 1 |

Expect 403 for denied roles and organization overrides, 404 for edits outside the writable scope, and 409 for stale revisions. Check the saved row is unchanged. The named local rule has five events and the global rule has two. The other organization sees neither history. Concurrent edits should return one 200 and one 409. Two deliberate audit failures return 500 and roll back both attempted writes. Look for five passes, zero failures and zero skips.

### Mapping rule contract

- GET `/api/v1/admin/mapping-rules` accepts page, limit (1–100), scope (GLOBAL or ORGANIZATION), ruleKind and isActive. SYSTEM_ADMIN administers global rules. ORG_ADMIN sees global defaults read-only alongside editable own-organization rules. Scope is derived from the session. Organization ID overrides are rejected.
- Rules are listed in evaluation order, including disabled entries unless filtered. Exclusions precede categories. Within each kind lower priority numbers run first, then local before global, then ascending record ID. Disabled rules are skipped. The first category match below 0.75 goes to review.
- POST to the same path with ruleName, keywordsOrPattern (1–50 strings of 1–120 characters), and either targetCategory for CATEGORY or exclusionReason for EXCLUSION. Defaults are CATEGORY, priority 100 (range 1–10000), matchField VENDOR_AND_DESC, patternType KEYWORD_ANY, confidenceScore 0.9 (range 0–1) and isActive true. EXACT_CODE requires ACCOUNT_CODE. REGEX uses the same RE2 validation and matching engine as ingestion.
- PATCH `/api/v1/admin/mapping-rules/{ruleId}` requires the current ruleVersion and at least one rule field. The API validates the merged rule. When changing kind, supply the new outcome. The old outcome is removed. A stale version returns 409 STALE_RULE.
- Both writes require confirmed=true and a trimmed reason of 1–500 characters. Changes take effect on save (effectiveAt). RULE_CREATED and RULE_UPDATED record scoped actor, reason and snapshots atomically. Unchanged saves emit no event. Changes affect future uploads and explicit recalculation only. No automatic ledger rewrite occurs.

## Phase 1E Step 9 — Mapping rules and explicit recalculation

Transaction details and decision history show the rule evidence saved at processing time. New category and automatic exclusion matches include the rule ID, scope, revision, name, priority, field and pattern type. Category matches also record the proposed target and confidence. Older records may lack details. Editing or disabling a rule does not backfill them. See [Correction 1](docs/PHASE_1E_VERIFICATION.md#correction-1).

Keep Docker running. From the repository root run `npm --prefix backend run preview:mapping`. Allow the isolated production build to finish. Two Edge windows open on Administration → Mapping rules. The preview creates a temporary platform session, a Fixture Industries administrator and one Fixture Industries Q3 sample batch. No regular accounts or demo uploads are needed. Close both original windows at the end to allow cleanup.

1. Compare the platform and Fixture Industries windows. The system administrator can edit global rules. Fixture Industries sees those rules as read-only. Check that exclusions appear before categories and lower priority numbers come first in each group.
2. In the platform window create **Demo exclusion**. Choose Exclusion, Any keyword, Vendor and description, and Non-emission transfer. Enter `fixture transfer` as the only pattern, leave priority 100 and provide a reason. Review the global scope and confirm. In Fixture Industries filter by Global and check that the new rule is read-only. Switch to Organization and expect an empty list.
3. In Fixture Industries create **Apex services**. Keep Category and enter priority 5. Select Regular expression (RE2), enter `(a)\1` and choose Professional services. With a blank reason, Review changes should be disabled. Provide a reason, review and confirm. The unsupported pattern should be rejected without creating a rule.
4. In the same draft select Exact account code. The match field should be locked to Account code. Replace the pattern with `5990`, keep confidence 0.9 and Active, and enter “Route Apex invoices” as the reason. Review at phone width, cancel and check the draft remains. Review again and confirm. Check the organization scope and record the effective time in `YYYY-MM-DD HH:mm:ss UTC` format. After editing, compare revision 0 in the creation event and the Before snapshot of the update with that saved time. See [Correction 6](docs/PHASE_1E_VERIFICATION.md#correction-6). Refresh the platform window and reopen Mapping rules to confirm the local rule is absent.
5. In Fixture Industries select **Open ledger batches →**. The original sample should still show 836.1695 tCO₂e. Choose **Recalculate batch**, keep **Preserve manual categories** and select **Preview recalculation**. Expect 852.4055 tCO₂e, calculated rows 5 → 6, pending 1 → 0 and excluded 1 → 1. Close the preview without confirming and check the original total. Preview again and confirm once. The saved result should show 852.4055 tCO₂e and zero pending.
6. Return to Administration → Mapping rules. Edit Apex services, set Inactive, give a reason and confirm. For the optional stale check, open the same editor in another tab before the change and attempt to save there afterwards. Expect a reload request. Check the inactive filter and organization audit history for RULE CREATED and RULE UPDATED, actor, reason and the before/after values. The rejected pattern, cancellation and stale save should add no events.
7. Reopen the batch through Mapping rules. Confirm 852.4055 tCO₂e remains saved and the prior run appears in recalculation history. Preview the inactive rule's effect (852.4055 → 836.1695 tCO₂e) and close without confirming. Close extra tabs and both original windows.

The example classifies invoice INV-1006 with a cleaned spend of INR 180,400 at 0.09 kg CO₂e per INR, adding 16.236 tCO₂e. Explicit recalculation uses current rules and period-end factors in the signed-in workspace only. Manual categories are preserved by default. The advanced replacement option still requires a separate reason and confirmation. Excluded rows remain excluded.

## Phase 1E Step 10 — Simulated offset project API

Keep Docker running. From the repository root run `npm --prefix backend run preview:projects`. This terminal walkthrough uses a local HTTP API, generated sessions, illustrative data and a temporary replica-set database. No account credentials are required. Let the command finish so the database is removed. The administration screen is Step 11.

Read the **Projects |** lines and check these outcomes.

1. Non-system roles and organization overrides receive 403. A nonlocal provider record is inaccessible (404). Invalid prices, quantities and precision receive 400.
2. DEMO-10 starts pending and hidden from Treasury. Verification makes it visible. Changing INR 100 to INR 120 per tonne invalidates the first quote (409).
3. Two organizations retire 2.25 and 0.75 simulated tonnes out of 10 issued. The shared ceiling is 7 tonnes. A request for 7.01 fails with 422. Reducing availability to 4.50 and restoring it to 7 succeeds.
4. Suspended and inactive projects disappear from Treasury. Reactivation lists the project at INR 150. Retrying the original confirmation returns its INR 270 receipt at the original rate without deducting again. Expect eight project events for DEMO-10 in platform history and zero in tenant history.
5. A 0.01-tonne deduction near the maximum supported inventory preserves hundredths. A failed retirement does not count against the ceiling. Zero stock blocks checkout.
6. A simultaneous stock edit and retirement produce one commit and one conflict. Two deliberately failed audit writes return 500 and roll back the attempted creation and edit. Expect six passes, zero failures and zero skips.

### Simulated project contract

- SYSTEM_ADMIN only. GET `/api/v1/admin/projects` lists local projects including pending, suspended and inactive records. Optional filters include exact projectCode, verificationStatus, isActive, page and limit (1–100). Each result includes projectVersion, maximumAvailableTonnes and offsetProviderMode LOCAL_MOCK. No tenant receipt details are exposed.
- POST to that path with projectCode, name, registry, projectType, country, vintageYear (2015–2035), pricePerTonne, totalIssuedTonnes and availableTonnes. Optional fields are region, description, currency (INR by default), verificationStatus (VERIFIED by default) and isActive (true by default). The provider is fixed to the local simulator. Opening availability cannot exceed issuance. Prices start at 0.01. Quantities are nonnegative. Use ordinary decimal tokens below 2^46 with at most two decimal places.
- PATCH `/api/v1/admin/projects/{projectId}` requires the current projectVersion and one or more of pricePerTonne, availableTonnes, verificationStatus or isActive. Verification statuses are VERIFIED, PENDING_REVIEW and SUSPENDED. Identity, currency and issuance are fixed. Explicit stock increases may restore withheld supply only up to issuance less completed retirements across all organizations.
- Both writes require confirmed=true and a trimmed reason of 1–500 characters. Changes and PROJECT_CREATED or PROJECT_UPDATED audit evidence commit together. Unchanged saves add no event. Each changed save or successful retirement advances the project revision. Reload on 409 STALE_PROJECT. Excess availability returns 422 PROJECT_STOCK_LIMIT.
- Treasury continues to list active verified local projects. Availability is checked at quote and execution. No checkout reserves inventory. All registry labels, charges, receipts and verification statuses are simulated.

## Phase 1E Step 11 — Offset project UI and checkout regression

Keep Docker running and use `npm --prefix backend run preview:catalog` at the repository root. Let the production build finish. The two Edge windows use temporary accounts and an isolated database. The platform window opens Administration → Offset projects. Fixture Industries opens Treasury with a Q3 sample, three listed projects and an INR 10,000 budget. If checking its Administration menu, confirm the organization has no Offset projects button, then return to Treasury. Do not use your normal demo account.

1. In the platform window click **Create project**. Use DEMO-11, Fixture Solar, Simulated registry, Clean energy, India, 2025, INR, issued 10, available 10 and price 100. Keep **Pending review** and **Active**. Check the empty reason disables review. Enter “Create solar fixture”. Try availability 11 and price 100.001 separately, then restore 10 and 100. Both invalid inputs should block review.
2. Review at phone width. Cancel and confirm the draft remains. Review again and confirm. The pending project is hidden. In Treasury click **Reset filters** to fetch the current catalog. Three listings remain. In the platform window filter by Pending review and select **Edit terms**. Identity, currency and issuance are fixed. Change verification to **Verified**, enter a reason, review and confirm. Refresh Treasury with **Reset filters** after each catalog edit.
3. In Fixture Industries preview Fixture Solar for 2026-Q3 and 2 tonnes. Calculate the INR 200 quote and choose **Review simulation**. Keep that dialog open. In the platform window change the price to 120, give a reason and confirm. Attempt to confirm the original retirement. Expect a fresh quote request with no charge or receipt.
4. Recalculate the quote at INR 120 and check INR 240 total. Choose **Review simulation**. Before confirming, open **Edit terms** for DEMO-11 in the platform window and leave it open. Now confirm the simulated retirement in Fixture Industries. Check the receipt and close it. Expect INR 9,760 remaining and 8 tonnes in stock.
5. In the outdated platform editor, attempt to save 9 available tonnes with a reason. Expect a reload request. Click **Discard** and reopen the editor. The maximum is 8. A new attempt at 9 must fail before confirmation. Save 5 instead. Check the inventory limit remains 8.
6. Suspend the project and refresh Treasury. It disappears. Change it to Verified and Inactive in one edit. It stays hidden. Reactivate at INR 150. It returns with 5 tonnes. Reopen the earlier receipt through Retirement history and check that the recorded price remains INR 120 and the cost INR 240.
7. In the platform window try an unknown exact project code and clear filters. Open **Audit history** and check the simulated project, actor, changed values and reasons. For this sequence expect one PROJECT CREATED and six PROJECT UPDATED events. Cancelled, invalid and stale attempts add none. Close both original windows and allow terminal cleanup.

The form starts pending to make listing an explicit choice. Only active, verified simulations appear in Treasury. Zero stock prevents checkout. Catalog changes do not rewrite historical receipts or reserve stock. No external verification or payment occurs.

## Phase 1E Step 12 — Platform settings and governance

The review queue summarizes pending reasons across all pages matching the applied filters. Age and warnings use UTC calendar days from import and the server time at retrieval. Same-day rows show elapsed minutes or hours. [Correction 2](docs/PHASE_1E_VERIFICATION.md#correction-2) covers the cutoff walkthrough.

Keep Docker running. Run `npm --prefix backend run preview:governance` at the repository root and wait for both isolated Edge windows. Use the temporary accounts only.

1. In **Platform settings**, check 7 review days and 30 factor days. NOTICE-DEMO starts in 10 days and ends in 30. Both dates should appear. NOTICE-INACTIVE should be absent. Check the scope, source and approval limits of disclosure v1.0.0.
2. In Fixture Industries, **Review** shows one pending row and one overdue. Check the reporting impact and manual follow-up instructions. **Administration** should have no Platform settings button. Return to Review.
3. Change review days to 8. With an empty reason, review stays disabled. Enter “Check warnings”. Try 0, 366 and 1.5 separately in factor days. Each should prevent confirmation. Restore factor days to 10. Review at phone width, cancel and check the draft remains. Review and confirm once.
4. Expect only the start notice for NOTICE-DEMO. Reload settings and check 8 and 10 persist. In Fixture Industries switch to **Review History** and back to **Needs Review**. Expect zero overdue and one pending. Check **Overview** for the disclosure and approvals required before external use.
5. Platform **Audit history** should show one PLATFORM SETTINGS UPDATED event, actor, reason and changes from 7 to 8 and 30 to 10. Close both windows to clean up.

The organization administrator follows up with the sustainability reviewer on overdue rows, then escalates unresolved work to the product lead. Warnings do not change classification or send messages. The preview uses a row imported seven UTC calendar days ago. Restart the preview if the UTC date changes during the walkthrough.

## Phase 1E Step 13 — Audit inspector and combined TC-08

Audit event times and date filters use UTC. For individual or bulk review decisions, expand **Inspect event** and choose **View private explanation**. This fetches only the selected decision's original note with `audit.read` in the current organization scope. Routine listings omit private notes. Hide the explanation or collapse the event to clear it. See [Correction 3](docs/PHASE_1E_VERIFICATION.md#correction-3).

Keep Docker running. Use `npm --prefix backend run preview:audit` at the repository root. Allow setup to finish before interacting with the two Edge windows. The isolated scenario imports the sample, disables the freight factor, then simulates a two-tonne retirement in Fixture Industries. Both windows open Audit history. No additional changes are needed.

1. In the platform window, find FACTOR UPDATED. Expect governed configuration, EF-IN-FREIGHT-2026-V1, Enabled → Disabled and “Review freight baseline”. Expand **Inspect event**. Check the administrator role and ID, event time, affected factor ID and audit reference.
2. Copy the actor ID alone. Apply it with **Factor updated**, **Emission factors**, and a UTC date range covering the event. Expect one result. Set **Affected area** to **User accounts** and apply again. Expect no matches. Try a reversed date range. Clear filters and check the full list returns. Check the filters and expanded event at phone width.
3. In Fixture Industries, expand **Simulated retirement**. Expect manual decision, organization administrator, target, timestamp, certificate, 2026-Q3, two tonnes at INR 1,150, cost INR 2,300, available budget INR 10,000 → 7,700 and inventory 3,200 → 3,198. Check **Batch uploaded** shows product processing. Filtering for **Factor updated** should return no matches. Clear filters.
4. In the platform window filter for **Offset retired**. Expect no matches. Choose **Organizations** → **Details** for Fixture Industries → **View audit history**. Check the scope and compare the same simulated retirement and audit reference. Expand **Organization scope** and choose **Return to platform**. Confirm the factor update returns and the tenant retirement disappears.
5. Close both original windows to clean up. All data in this preview is disposable.

## Phase 1E Correction 5 — Platform access

With Docker running, run `npm --prefix backend run preview:audit -- --boundary` from the repository root. This opens four independent Edge sessions against a disposable database. Wait until the platform organization administrator comes to the front. Check the role and workspace in each header.

1. **Platform organization administrator** — Administration shows Reporting settings, Emission factors and Mapping rules. Users & access and Audit history are hidden. Reports offers only Standard emissions.
2. **Platform auditor** — Reports offers only Standard emissions. Administration is hidden.
3. **System administrator** — Check Users & access and Audit history in platform scope. Open Organizations → Fixture Industries → Details → View audit history. Find Transaction deferred and select View private explanation. Return to platform scope.
4. **Fixture Industries organization administrator** — Check Users & access, Audit history and Audit evidence report. Open the same deferred transaction and view its private explanation.

No changes or exports are needed. Close all four windows to allow cleanup.

## Phase 1E Step 14 — Local acceptance

Run `node --test scripts/acceptance-coverage.test.mjs` separately to check that missing scenarios, incomplete results and wrong browser modes fail verification. The [case map](scripts/acceptance-coverage.mjs) links 25 cases to 31 distinct tests.

Open the [five-role demonstration and acceptance guide](docs/LOCAL_ACCEPTANCE.md) for setup, expected values, control checks, and the evidence map. Keep Docker running and run these commands separately at the repository root.

```sh
npm --prefix backend run acceptance
npm --prefix backend run preview:acceptance
```

The first command rehearses fresh lockfile installs, dependency audits, type generation, unit and database tests, performance and production Edge checks in an isolated copy. The second opens five temporary sessions for the owner walkthrough. Allow the organization administrator window to come to the front before interacting. Close all five preview windows for cleanup. Neither command requires the regular demo credentials. Use `npm --prefix backend run test:acceptance` for the five-role scenario alone.
