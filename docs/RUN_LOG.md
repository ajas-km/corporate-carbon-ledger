# Development run log

Use this file to track each checkpoint, including failed attempts and repeat runs. Dates use the development machine’s local calendar. Commands run at the repository root unless specified. Report test counts as emitted by Node, which include parent suites in database runs. Exclude credentials, tokens, private paths, and raw request bodies.

## 2026-12-21 · Reconstructed history

These entries summarize earlier recorded command results and Git history. They were added during Step 4. No earlier tests were rerun solely to reconstruct this history.

### Phase 0 · Planning and prototype

| Checkpoint | Run and outcome |
| --- | --- |
| Repository setup · 898c27d | Initialized main and verified the remote commit. The GitHub CLI was unavailable, so setup used the signed-in Git account. |
| Requirements · 09b082e | Checked 254 page and requirement references across the two PDFs. Preserved 16 reused IDs by page. Recorded the missing PR-LED-06 reference and resolved it as a documentation error in D2. |
| Prototype · 97d6efb | Headless Edge closed in the sandbox. The authorized local rerun passed the sample upload preview, required review reason, Other note, gross change from 836.1695 to 852.4055 tCO₂e, cancellation, 10-tonne simulation and 375 px width check. Owner approved the prototype. |

### Phase 1A Step 1 · Local foundation

**Commit** a405875

- Started Docker Desktop and installed pinned dependencies. The first MongoDB download ended early. A subsequent registry lookup failed. Retrying Docker Compose completed the download and established rs0 as writable primary.
- Ran docker compose up -d --wait, npm --prefix frontend run build, npm --prefix frontend run typecheck and npm --prefix backend test. Build, types and two health tests passed.
- The sandbox closed the background processes. Started both servers outside it. The browser showed API connected and MongoDB unavailable while the image downloaded. After automatic reconnection, node scripts/check-health.mjs and the browser refresh showed both connected.
- Owner verified both connections. No feature data was present.

### Phase 1A Step 2 · Models and indexes

**Commit** 4a8a659

- npm --prefix backend test reported 9 passes. The database command timed out in the sandbox. With local Docker access, the first run exposed an emission factor changing from 0.25 to 1 despite an immutable field setting.
- Added explicit write guards and checked that publishing a new version preserves the original. Repeated npm --prefix backend run test:db with 8 passes. TC-23 verified append-only history through Mongoose operations.
- Checked the live database and both health endpoints. Confirmed 9 empty collections, 32 secondary indexes and a writable replica set. Owner verified the collection list.

### Phase 1A Step 3 · Demo seeds

**Commit** 73d5f5d

- Installed bcryptjs after the sandbox registry lookup failed. Confirmed the local credential file was ignored. Ran npm --prefix backend run seed:admin twice. First run created one administrator, second created zero.
- Applied D7 after approval. Ran npm --prefix backend test and npm --prefix backend run test:db. Each reported 9 passes. An intentional invalid project fixture caused the expected transaction rollback. The rerun preserved changed rule details, project balance and password hash.
- Ran npm --prefix backend run seed twice. Both final counts were 1 platform organization, 1 user, 7 factors, 11 rules, 3 projects and 23 audit events. The second run added nothing. All factors started on 1 January 2026. Opening balances were 3,200, 5,400 and 9,100 tonnes.
- Health checks passed. The seven-row CSV remains a fixture for Phase 1B. No ledger or retirement records were seeded.

## 2026-12-21 · Recorded during development

### Step 4 Authentication API

**Scope** Phase 1A on feat/phase-1a-foundation. Registration, login, session restoration, password change and logout. Tests used disposable databases on the local Docker replica set. No sign-in or password change was performed on the demo administrator.

| Run | Result | Evidence or action |
| --- | --- | --- |
| Install authentication dependencies | Retried successfully | Sandbox npm lookup returned ENOTFOUND. Authorized install added 22 packages and reported zero vulnerabilities. |
| Configure backend | Passed | Generated a local JWT secret without printing it. Verified backend/.env stays ignored. Server reloaded and initialized indexes. |
| npm --prefix backend test | 9 passed initially, 11 after new tests | Existing health and model checks passed. Added production cookie configuration, malformed input, disallowed origins, login input validation and rate-limit recovery. |
| npm --prefix backend run test:db | 13 passed initially | Verified atomic registration, rollback of duplicate workspace creation, login, session restore, logout audit, suspension checks, forced password change and invalidation of previous sessions. |
| Live Next.js proxy | Passed | GET /api/v1/auth/me returned 401 without a cookie. Empty login JSON returned 400. Signed-out logout returned 401 with a cookie-clearing header. |
| Rate-limit refinement | Passed | Excluded successful attempts from the stricter credential quota. Added a successful login after the shortened test window expired. |
| Final unit and database runs | 11 and 14 passed, zero failed or skipped | [Unit checks](../backend/test/auth.test.js) and [database checks](../backend/integration/auth.test.js). TC-19 and TC-21 passed. TC-25 covers login here. Filter validation remains pending. |
| node scripts/check-health.mjs | Passed | Both the Express and Next.js health endpoints returned connected after the final change. |

**Manual check** Open the [session endpoint](http://127.0.0.1:3000/api/v1/auth/me) while signed out. Expect HTTP 401 and UNAUTHORIZED. This verifies anonymous access is denied. The browser login UI and role-specific permissions are still pending.

**Follow-up** Run the full role and UI flows after Steps 5 and 6. See [production upgrades](PRODUCTION_UPGRADES.md) for logout and deployment limitations.

### Step 5 Role-based access control

**Scope** Phase 1A on feat/phase-1a-foundation. Added [permission definitions](../backend/src/config/permissions.js), protected business routes, scoped ledger reads, user access changes and audit metadata. The replica-set tests used two synthetic companies and one platform organization in a separate temporary database.

| Run | Outcome |
| --- | --- |
| npm --prefix backend test | 17 passed on both runs. [Permission tests](../backend/test/access.test.js) checked all five roles, unknown roles and temporary sessions. |
| npm --prefix backend run test:db | 22 passed initially. Mongoose warned about the deprecated new option. Switched to returnDocument after, applied the auditor write guard across business routes and added a DELETE check. |
| Database rerun | 22 passed, none skipped. [Access tests](../backend/integration/access.test.js) covered TC-01, TC-02, TC-09, TC-17 and the quote denial in TC-18. Two concurrent suspensions produced one 200 and one 409 with one active admin left and one audit event. |
| node scripts/check-health.mjs and anonymous GET /api/v1/ledger/batches | Both services connected. The Next.js proxy returned 401 UNAUTHORIZED on both signed-out checks. |

**Manual check** While signed out, open the [batch endpoint](http://127.0.0.1:3000/api/v1/ledger/batches) and confirm UNAUTHORIZED. Check [system status](http://127.0.0.1:3000) for both connections.

**Remaining** Role-aware screens are Step 6. TC-18 still needs a successful report download in Phase 1C. Repeat the permission checks as each business handler is implemented.

### Step 6 Authentication screens

**Scope** Local Next.js login, organization registration, mandatory password change, session restoration, sign-out, role-aware workspace and read-only team and audit views. The connection screen moved to /status.

| Run | Result |
| --- | --- |
| npm --prefix frontend run build and npm --prefix frontend run typecheck | Both passed before and after the final layout and sign-out adjustments. |
| Headless Edge, first attempt | The live signed-out dashboard redirected to login and both status checks connected. The test harness then changed the API port and lost the session cookie after registration. |
| Browser retry | Forwarding requests through a same-origin test proxy fixed cookie handling. Registration, refresh, team list, audit history and logout passed. Password mismatch appeared, but the test selector also matched the Next.js route announcer. Scoped the selector to the form. |
| Full walkthrough and final repeat | Passed twice with disposable accounts for all five roles. Checked rejected credentials, forced password change, mismatched confirmation, navigation restrictions and sign-out. Inspected 1280 px desktop and 375 px mobile layouts. |

**Test boundary** Browser tests used the running frontend with an isolated Express instance and a temporary Docker database for authenticated requests. The local test harness was kept outside Git. The seeded administrator was untouched. A live signed-in check through the normal proxy remains part of manual verification.

**Manual check** Visit [Sign in](http://127.0.0.1:3000/login), register a synthetic organization, refresh the workspace and sign out. Alternatively, use the seeded administrator and replace its temporary password. Verify that revisiting /dashboard after sign-out returns to login.

## 2026-12-22 · Phase 1A

### Step 7 Integration review

The owner verified the Step 6 screens. Starting revision e9e0fc9 on feat/phase-1a-foundation. Added a repeatable [browser integration test](../backend/integration/phase1a.browser.js). Its Next.js build uses the same rewrite configuration as the application, with a dedicated local Express instance and a new MongoDB test database. No Playwright API interception or demo credentials are used.

| Run | Result |
| --- | --- |
| Install playwright-core 1.62.1 as a development dependency | First attempt could not resolve the npm registry. Authorized retry installed one package and reported zero vulnerabilities in the backend audit. |
| npm --prefix frontend run typecheck | Passed. |
| npm --prefix backend test | 17 passed, zero failed or skipped. Includes all five permission sets and the temporary-session restriction. |
| npm --prefix backend run test:db | 22 reported passes including parent suites, zero failed or skipped. Verified transactions, repeatable seeds, account changes, role boundaries, tenant isolation and concurrent admin protection on the Docker replica set. |
| node scripts/check-health.mjs | Both running services reported connected. A separate anonymous GET through port 3000 to /api/v1/ledger/batches returned 401 UNAUTHORIZED. |
| npm --prefix backend run test:browser | One end-to-end test passed. Built Next.js in an isolated directory and opened Edge at desktop and mobile widths. Verified registration, HttpOnly and SameSite cookie flags, refresh, team and audit visibility, sign-out, forced password change, mismatch feedback, old password rejection and re-login. All five roles passed. No uncaught page errors. Temporary build and database cleanup completed. |

**Phase 1A gate** Seven cases passed on the current implementation. Node test totals and PRD case counts measure different things.

| PRD checks | Evidence |
| --- | --- |
| TC-01, TC-02, TC-17 | [Access tests](../backend/integration/access.test.js) verify anonymous denial, denied factor writes and last-admin protection. |
| TC-19, TC-21 | [Auth tests](../backend/integration/auth.test.js) verify foreign origins, suspended sessions and login recovery after throttling. |
| TC-23 | [Model tests](../backend/integration/models.test.js) verify immutable audit and retirement records. |
| TC-25 | [Login validation](../backend/test/auth.test.js) rejects an object-valued email and the access tests reject an operator-shaped audit filter. Repeat on new filters as they ship. |
| TC-18 partial | Auditor quote request returned 403. Successful export is pending the reporting handler in Phase 1C. Repeat both parts then. |

**Manual check** Sign in, refresh the dashboard, sign out and revisit /dashboard. Expect a return to /login. Review the open TC-18 dependency before beginning Phase 1B.

### Phase 1B planning

Reviewed the ledger intake and calculation requirements against the technical contracts and sample data at 67a157a. Recorded unresolved period and currency questions in the handoff. Planning only. No application or database changes, builds or test runs.

### Phase 1B decisions and branch preparation

The owner approved D8–D12, including the Phase 1A pull request workflow and production AI classification. Opened [PR #1](https://github.com/ajas-km/corporate-carbon-ledger/pull/1) from feat/phase-1a-foundation to main. Reviewed the tested foundation at 67a157a, checked the scoped files and credential exclusions, and recorded eight Phase 1B checkpoints. This planning update changes documentation only. Step 7 results remain the evidence for the app revision. TC-18 export stays pending.

### Phase 1B branch ready

GitHub merged [PR #1](https://github.com/ajas-km/corporate-carbon-ledger/pull/1) at 6fa053b after planning commit c4c3e79. GitHub reported no automated check runs. Verification relied on the local Step 7 run and review of the documentation-only changes since that run. Fast-forwarded local main, created feat/phase-1b-ledger and confirmed both remote branches pointed at 6fa053b before this handoff update. No deployment or Phase 1B application changes.

### Phase 1B Step 1 · Ledger upload interface

- Started clean on feat/phase-1b-ledger at 3dc8ad6. Reviewed standalone pp. 11, 18, 33 and v4.0 pp. 8–9, 14, 43, prototype and D4, D8–D10. Used bundled pypdf with UTF-8 after local extraction tools were unavailable and console encoding failed.
- docker compose ps and node scripts/check-health.mjs confirmed healthy MongoDB and connected API and proxy outside the sandbox after Docker access denial and a sandbox loopback timeout.
- npm --prefix frontend run typecheck passed. npm --prefix backend test passed 17/17. npm --prefix backend run test:browser initially counted an alert outside the upload panel. Scoped the assertion to the panel and reran successfully with an isolated build, Edge and temporary database. Covered leap February, Q4, organization defaults, correction of wrong extension and oversized file, JSON, CSV, sample, disabled submission, role navigation and mobile width.
- Owner walkthrough pending in README. No new decisions or production upgrades. Step 2 parsing and validation remain untouched. TC-18 export remains due in Phase 1C.

### Phase 1B Step 1 accepted · Step 2 review

Owner confirmed Step 1 works as expected at e47f3cb. Reviewed git status -sb, the existing transaction model, request limits, fixture, standalone p. 11 and v4.0 pp. 8–9, 22, 30, 41 and 53. Pending owner input on JSON file structure and numeric formats. No Step 2 application changes or new test runs yet.

### Phase 1B Step 2 · Parsing and validation

- Owner approved D13 and D14. Offline npm install missed the cache. Installed csv-parse 7.0.3 with npm --prefix backend install csv-parse --save-exact --ignore-scripts --no-audit. Verified the seven-row sample through parseSample.
- npm --prefix backend test passed 26/26 including nine ledger tests for CSV, both JSON shapes, grouped numbers, dates, defaults, row errors and exact limits. npm --prefix backend run test:db passed 22/22. npm --prefix backend run test:browser passed the isolated production build and Edge regression. node scripts/check-health.mjs reported both endpoints connected.
- npm --prefix backend run check:ledger returned seven INR rows. Adding -- test/grouped-ledger.json returned two rows in INR and USD. Adding -- sample 2026-Q4 intentionally returned VALIDATION_ERROR with seven row dates and the expected range.
- Await owner verification before Step 3. This checkpoint tests parser behavior only. Recheck TC-22 through HTTP and verify no partial persistence when Step 6 connects ingestion. TC-18 export stays open for Phase 1C.

### Phase 1B Step 2 accepted · Step 3 review

Owner confirmed all three manual checks at 2d05d10. Reviewed git status, tenant fingerprint index, FR-ING-04 and v4.0 pp. 38–41. The reference key omits currency and the reference text helper removes non-ASCII letters. Await owner choice before implementing duplicate detection. No Step 3 code or tests yet.

### Phase 1B Step 3 · Duplicate detection

- Owner approved D15 and D16. Implemented SHA-256 fingerprints, per-file occurrence numbering and organization-scoped reads in groups of 1,000. Duplicate results keep original amounts and carry EXCLUDED, DUPLICATE_ROW and zero contribution fields. No schema changes or application writes.
- npm --prefix backend test passed 29/29. npm --prefix backend run check:duplicates passed against a temporary Docker database. Seven new rows, seven excluded on replay, three matches after changing four currencies, none for another organization. Fresh repeats had distinct keys. The 25,000-row case matched across lookup groups.
- npm --prefix backend run test:db passed 23/23 including the duplicate check. npm --prefix backend run test:browser passed the isolated build and Edge regression. node scripts/check-health.mjs reported both services connected.
- Wait for owner verification before Step 4. TC-10 detection verified, calculation and gross emissions checks due after Step 6. TC-18 export remains scheduled for Phase 1C.

### Phase 1B Step 3 accepted and Step 4 cleaning

- Owner verified db04886. Reviewed standalone p. 11 and v4.0 pp. 8–9, 38–41, 54–55, seeded rules and transaction fields. No new product decisions. Rule ID ascending provides stable ordering when priority and scope are equal.
- Offline installation missed the cache. npm --prefix backend install re2 --save-exact --no-audit --fetch-retries=1 installed RE2 1.24.1 for exclusion patterns. Invalid stored patterns fail with UNSAFE_REGEX.
- npm --prefix backend test passed 34/34. npm --prefix backend run check:cleaning passed with INR 1,722,050 cleaned spend, both tax settings, isolated organization rules, duplicate precedence and credit review. npm --prefix backend run test:db passed 24/24. npm --prefix backend run test:browser passed the production build and Edge regression. node scripts/check-health.mjs reported both endpoints connected.
- Await owner verification before Step 5. Category matching, calculations and application writes remain pending. TC-18 export stays in Phase 1C.

### Phase 1B Step 4 accepted and Step 5 rule-based classification

- Owner verified 7f966bc. Reviewed standalone pp. 12 and 34, v4.0 pp. 9, 41 and 54 and D12. No new product decisions. Shared matching between exclusions and categories in ruleMatching.js. No AI, application writes or emissions calculation.
- npm --prefix backend test passed 38/38. npm --prefix backend run check:classification passed on the temporary database. Five matches total INR 1,541,650, INV-1005 excluded, INV-1006 unmatched. Verified organization precedence and that the first match at 0.74 blocks later rules while 0.75 qualifies.
- npm --prefix backend run test:db passed 25/25. npm --prefix backend run test:browser passed the isolated build and Edge suite. node scripts/check-health.mjs reported both endpoints connected.
- Wait for owner verification before Step 6. Classification rationale is in memory only. Verify persisted evidence and presentation in later checkpoints. TC-18 export stays in Phase 1C.

### Step 5 accepted and Step 6 review

Owner verified 9263624. Reviewed git status, current batch, transaction and factor models, upload routes, standalone pp. 11–12 and v4.0 pp. 9, 25, 40–41 and 47. Pending owner choices for zero eligible spend coverage and equal latest factor start dates. No Step 6 implementation or test run yet.

### Step 6 calculation and persistence

- Owner approved D17 and D18 after verifying Step 5. Implemented authenticated uploads, factor selection, calculation, classification and factor evidence, per-currency summaries and atomic batch, row and audit writes. Existing organization settings are preserved. A transactional version increment serializes overlapping uploads for the same organization. The batch code uses a UTC year/month and a random suffix with the existing unique index.
- Offline npm install missed the cache. Installed Multer 2.5.0 with npm --prefix backend install multer --save-exact --ignore-scripts --no-audit. The initial npm --prefix backend run check:calculation passed and reported a Mongoose deprecation warning. Switched to returnDocument after. Expanded the same test file for factor history and scale.
- npm --prefix backend test passed 41/41. npm --prefix frontend run typecheck passed. npm --prefix backend run test:db passed 34/34 including the expanded ingestion suite. npm --prefix backend run test:browser passed the separate production build and Edge on desktop and phone widths. Verified sample, malformed JSON, Q4 date errors, CSV replay, mixed JSON, permissions and session regression. node scripts/check-health.mjs reported both endpoints connected.
- [HTTP integration](../backend/integration/ingestion.test.js) and [calculation tests](../backend/test/calculation.test.js) verified 836.1695 tCO₂e, 89.52%, audit, tenant isolation, no duplicate emissions, concurrent replay, rollback on injected audit failure, latest factor selection, historical snapshots, AMBIGUOUS_FACTOR and null coverage. Accepted 10 MB, rejected 10 MB plus one byte, over-limit direct JSON and 25,001 rows. Local HTTP imports of 10,000 CSV records took 4.774 and 4.724 seconds. The 25,000-row case passed in about 11.73 seconds. These timings use repeated synthetic transactions.
- Test runs used disposable databases. The normal workspace received health checks only. Follow the README for owner verification. Step 7 remains on hold. TC-18 export remains scheduled for Phase 1C.

### Phase 1B Step 7 ledger views

- Owner verified Step 6 at 98b2a97. Reviewed standalone pp. 12, 18 and 23–24, v4.0 pp. 22 and 24, the approved prototype and installed Next.js client guide. No new material decisions. Ledger now uses ledger.read for navigation and ledger.upload for submission controls. No database migration.
- Added validated, scoped, paginated batch and transaction reads. Summary counts link to the corresponding rows. The dialog displays stored amounts, rule evidence, review or exclusion reasons and saved factor arithmetic. Closing it preserves list state.
- npm --prefix frontend run typecheck and npm --prefix backend test passed (41/41 backend). npm --prefix backend run test:db passed 35/35, including multi-tenant reads, paging, combined filters and rejection of invalid query shapes. npm --prefix backend run test:browser passed the production build and desktop and 375 px Edge checks including read-only auditor access, invoice evidence, Escape, filter restoration, empty results and 30-row mobile pagination. node scripts/check-health.mjs reported both endpoints connected.
- The focused ingestion test command also ran the volume cases. Its 10,000-row upload took 5.076 s, above the five-second target. The full rerun took 4.824 s. Track variability in Step 8. All test writes used temporary databases.
- Wait for owner verification via README before Step 8. TC-18 export stays in Phase 1C. No review actions or export functionality added.

### Phase 1B Step 8 integration testing

Owner verified Step 7 at f63eac5. Reviewed v4.0 pp. 48–51 and Appendix A.3. No new product decisions. Tested on the local MongoDB replica set with disposable databases. Normal API and proxy health checks both returned connected.

- Extended [ingestion tests](../backend/integration/ingestion.test.js) to compare each invoice, outcome, cleaned value, factor, kg and tonnes against Appendix A.3. Five calculated, one excluded, one pending. Gross ₹24,03,600, eligible ₹17,22,050, calculated ₹15,41,650. Coverage 89.52%, emissions 836,169.5 kg or 836.1695 tCO₂e.
- TC-03, 10, 12, 13, 20 and 22 passed. Checked concurrent replay, individual repeats, period and field errors without writes, currency separation, ambiguous and superseding factors, tenant isolation, rollback and audit. The 25,000-row boundary persisted successfully.
- TC-11 partial. A −5000 row is held for review at zero kg. Phase 1C must verify rejection of manual categorization and successful exclusion. TC-14 partial. Runtime rejected the backreference with UNSAFE_REGEX, and the accepted nested pattern completed on 100 KiB in 1.12 ms including compilation. The admin creation API must return 400 VALIDATION_ERROR for the invalid rule in Phase 1E. TC-18 export remains in Phase 1C.

#### Local performance evidence

The timed operation includes multipart preparation through receipt of the committed HTTP response. Each run has 10,000 distinct invoice IDs, 100 vendors, two categories, varying dates and amounts. Every run checks INR 1,045,000 calculated and 350,500 kg CO₂e plus 10,000 saved rows and one upload audit event. The suite fails if any measured run reaches 5,000 ms.

| Run group | First ms | Second ms | Third ms | Median ms |
| --- | ---: | ---: | ---: | ---: |
| Initial baseline | 7354.7 | 7935.5 | 7552.9 | 7552.9 |
| After bulk validation change | 935.4 | 884.5 | 1060.7 | 935.4 |
| Final focused command | 920.1 | 892.1 | 1031.9 | 920.1 |
| Full database suite | 1263.1 | 1110.8 | 1046.0 | 1110.8 |

A temporary single-run probe initially used a three-run median index. After correcting the probe, insertMany took 4480 ms including 652 ms of driver writes, and duplicate lookup took 39 ms. Removed the probe. First imports now use a strict Zod validator, model defaults and ordered lean insertMany in the same transaction. Lean inserts bypass Mongoose document middleware. [Parity tests](../backend/test/importRow.test.js) compare all three outcomes against validated model documents and reject malformed or manual input. No schema, index or existing data changes.

- npm --prefix backend run check:phase1b passed 18/18. npm --prefix backend test passed 44/44. npm --prefix backend run test:db passed 36/36. npm --prefix backend run test:browser passed 1/1 including production build, desktop and mobile Edge flows. No skips. npm --prefix frontend run typecheck passed.
- Await owner verification before PR review or Phase 1C. Representative customer coverage and production performance remain unverified.

### Phase 1B final review

Owner verified Step 8 at cd1617a. Fetched origin/main (6fa053b) and origin/feat/phase-1b-ledger (cd1617a), confirmed ancestry and reviewed the nine commits and 40-file change set. git diff --check passed. No environment files, private PDFs or local dependency folders were added. Opened [draft PR #2](https://github.com/ajas-km/corporate-carbon-ledger/pull/2) against main. Hold merge for the following findings.

1. Direct JSON uploads serialize already parsed rows in backend/src/routes/uploads.js. A local conversion and parser probe with taxAmount 1e400 reproduced a file validation error but direct-path conversion to null and then zero tax. Reject non-finite input before this conversion and test both paths through HTTP.
2. backend/src/services/ledger.js converted the valid-looking numeric string 9007199254740993 to 9007199254740992. Agree on safe monetary bounds or exact decimal handling, then add tests for accepted and rejected values including unchanged database counts after rejection.

Final checks at cd1617a used isolated test databases. npm --prefix backend test passed 44/44, npm --prefix backend run test:db passed 36/36, npm --prefix backend run test:browser passed 1/1 and npm --prefix frontend run typecheck passed. npm --prefix backend run check:phase1b passed 18/18 with 10,000-row imports at 1629.3, 1314.3 and 1154.5 ms. The database rerun measured 1248.1, 1102.1 and 1182.1 ms. No skips. node scripts/check-health.mjs confirmed both endpoints connected. These passing suites do not cover the two review probes. TC-11 and TC-18 still need Phase 1C endpoints and TC-14 needs the Phase 1E rule creation endpoint.

### Phase 1B numeric validation fixes

The owner approved both review recommendations and requested a fresh-chat handoff. Approval to merge PR #2 is still outstanding.

- The new parser regression first exposed underflow to zero for 1e-400. Retained original direct JSON upload bytes within the existing 1 MB limit. The common parser checks original JSON number tokens using Node 24 reviver source text and checks CSV and numeric strings after grouping validation. It rejects overflow, nonzero underflow, lossy decimal conversion and amounts outside the D19 range.
- The technical bound is exclusive at 70,368,744,177,664 (2^46). Binary64 spacing reaches 0.015625 at this magnitude. Numeric comparisons allow equivalent trailing zeros and exponent notation for JSON numbers. Blank optional tax still defaults to zero. These input checks do not provide exact decimal arithmetic for subsequent calculations.
- node --test backend/test/ledger.test.js passed 10/10 after the fix. npm --prefix backend test passed 45/45. npm --prefix frontend run typecheck passed. npm --prefix backend run check:phase1b passed 19/19, including CSV, JSON file and literal direct HTTP JSON regressions with a valid first row, invalid second row, HTTP 400 VALIDATION_ERROR, field path, row number and unchanged batch, transaction and audit counts.
- The focused 10,000-row runs took 1298.6, 952.6 and 2203.1 ms (median 1298.6). npm --prefix backend run test:db passed 37/37 with 922.8, 916.9 and 904.3 ms (median 916.9). npm --prefix backend run test:browser passed 1/1 with the isolated build and Edge desktop and mobile flows. No skips. Both endpoints connected via node scripts/check-health.mjs. No normal workspace data writes.
- Keep PR #2 open pending explicit owner merge approval. TC-11 and TC-18 require Phase 1C and TC-14 rule creation requires Phase 1E.

## 2026-12-22 · Phase 1B merge

The owner approved merging PR #2 and stopping before Phase 1C. Marked it ready for review and confirmed clean mergeability and GitGuardian success. GitHub confirmed the squash merge of 8e1f963 into main at 35d6894.

- git fetch origin main, git switch main and git merge --ff-only origin/main synchronized the workspace. git diff --exit-code 8e1f963 HEAD showed identical trees. git status -sb was clean.
- node scripts/check-health.mjs initially reported ECONNREFUSED on port 5000. docker compose ps showed healthy MongoDB and netstat confirmed both listeners. The retry passed directly and through the frontend proxy without intervention. No reseeding or configuration changes.
- Regression evidence remains recorded under the numeric fixes above. No full suite rerun during the merge. TC-11 and TC-18 remain due in Phase 1C and TC-14 in Phase 1E.

## Phase 1C Step 1 · Review queue

- Owner approved the ten checkpoints and D20–D27. Fetched main and created feat/phase-1c-review-analytics from fc9b94f. Read the installed Next.js client component guide under docs/app/getting-started after the numbered path was absent. An initial edit script failed on newline escaping before writing files. Corrected the script and reapplied.
- Reused scoped ledger reads and added exact batch-code filtering. Pending rows show age since import and review cause. Review actions are disabled for reviewers and absent for auditors. No decision writes or history storage yet.
- npm --prefix backend test passed 45/45. npm --prefix backend run test:browser passed with an isolated production build, Edge and temporary MongoDB. Added immediate badge refresh after upload and reran npm --prefix frontend run typecheck and test:browser successfully (1/1). Coverage includes badge refresh, batch and invoice filtering, detail, disabled actions, retained search and mobile auditor access.
- node scripts/check-health.mjs connected directly and through Next.js. Normal demo data untouched. Awaiting manual verification before commit, push or Step 2. TC-11 and TC-18 remain open, TC-14 creation validation remains due in Phase 1E.

Owner manually verified Step 1 and authorized commit, push and Step 2 only.

## Phase 1C Step 2 · Individual review

- Committed the owner-verified Step 1 as b2be0d6 and pushed feat/phase-1c-review-analytics. git ls-remote confirmed the same tip. Main unchanged.
- Consulted E9–10, E22, approved D6 and D20–D24, the verification matrix and installed Next.js guidance. Added scoped impact preview and confirmation, individual corrections from Ledger, recorded deferral, exclusion and paginated transaction history. Positive manual exclusions use MANUAL_EXCLUSION with the separate required decision reason. Deferral preserves the classification and queue trigger. An unavailable or ambiguous factor blocks categorization.
- All decision writes share a MongoDB transaction. A stale preview is rejected. The isolated integration test failed initially on the old nine-collection expectation. Updated the model verification to check all ten collections and 34 secondary indexes.
- npm --prefix backend test passed 45/45. npm --prefix backend run test:db passed 38/38 including injected history failure rollback, cross-tenant denial, auditor protection, TC-11 and fresh TC-04 Packaging at 881.2695 tCO₂e. npm --prefix frontend run typecheck passed. npm --prefix backend run test:browser passed 1/1 with isolated build and Edge, including deferral and Professional Services at 852.4055 tCO₂e. node scripts/check-health.mjs connected directly and through Next.js.
- Test data isolated. Await manual verification before committing or pushing Step 2. No Step 3 implementation. TC-18 export and TC-14 creation API remain outstanding.

Owner verified Step 2 and authorized its commit and push followed by Step 3 only.

## Phase 1C Step 3 · Bulk review

- Owner verified Step 2. Committed and pushed ebaeb78 on feat/phase-1c-review-analytics and confirmed the remote ref with git ls-remote. Main unchanged.
- Reviewed FR-REV-04, US-303, E22 and D6/D22/D24. Added explicit cross-page selection within one batch, shared reason, impact preview and confirmation. Reused individual decision validation and one batch rollup. One audit event links all per-row history entries.
- npm --prefix backend test passed 45/45. npm --prefix backend run test:db passed 39/39 including 15-row confirmation, 100-row preview, rejection of 101 rows, duplicate IDs, mixed batches, invalid credit categorization, stale replay and tenant checks. Injecting failure at the second history write rolled back the entire operation. All three 10,000-row import runs passed (1372.2, 1091.6 and 1132.8 ms).
- The first browser run timed out on fixture upload. Direct parseLedger inspection showed mixed line endings affected row 4 currency. Normalized backend/test/bulk-review.csv and verified all four rows parse. npm --prefix frontend run typecheck and npm --prefix backend run test:browser passed on rerun with an isolated production build, Edge mobile categorization and exclusion, and auditor restrictions. node scripts/check-health.mjs connected to both endpoints. No regular demo records modified.
- Await owner verification per README before committing and pushing Step 3. No Step 4 work started. TC-18 and TC-14 remain due in later checkpoints.

Owner verified Step 3 and authorized its commit and push followed by Step 4 only.

## Phase 1C Step 4 · Batch recalculation

- Owner verified Step 3. Committed 664d00f on feat/phase-1c-review-analytics and confirmed git push with git ls-remote. Main unchanged.
- Applied S13, E10, E12, E22, D23 and D24. Reuse original tax policy, active rules and period-end factors. Preserve previous exclusions and duplicate decisions. Refresh manual factors without replacing manual categories by default. Forced mode requires reason, preview and confirmation. Recheck impact at save. Record every confirmed run, including unchanged runs, and link changed-row evidence to the audit event in the same MongoDB transaction.
- npm --prefix backend test passed 45/45. npm --prefix backend run test:db passed 40/40, then 41/41 after adding retired exclusion rule, manual exclusion and credit regression coverage. Confirmed 852.4055 tCO₂e on repeated standard runs, changed rule and factor behavior, preserved old factor evidence, stale preview rejection, scoped access and injected history failure rollback. Final 10,000-row import regression took 958.4, 866.6 and 810.2 ms. Those timings measure ingestion only.
- npm --prefix frontend run typecheck passed. npm --prefix backend run test:browser passed 1/1 including the isolated production build, standard and forced changes, mandatory reason, Review History, mobile auditor view and bulk regression. node scripts/check-health.mjs connected directly and through Next.js. Isolated test data only.
- Owner verified Step 4 and approved commit, push and Step 5 only. No analytics implementation. TC-18 export and TC-14 rule creation remain outstanding.

Owner verified Step 4 and authorized its commit and push followed by Step 5 only.

## Phase 1C Step 5 · Analytics overview API

- Owner verified Step 4. Committed and pushed 621adc9. git ls-remote confirmed feat/phase-1c-review-analytics. Main unchanged.
- Reviewed E10, E26, E45–47, E50, S35 and D8/D10/D17/D25. Implemented scoped GET /analytics/overview only. Omitted period means all time per E47. latest selects the latest populated ledger period by end date, preferring a month on ties. Exact labels prevent mixing month and quarter queries. Aggregation uses the same stored kg basis as batch rollups. Organization fiscal budget remains separate from the reporting period.
- npm --prefix backend test passed 45/45. npm --prefix backend run test:db passed 43/43 with isolated retirement and budget fixtures, tenant and role checks, periods, mixed currencies, empty and zero scopes, duplicates and queue reconciliation. TC-07 fixture returned 420.5 gross, 100 retired, 320.5 remaining and INR 1,188,000 budget left. Repeat against the actual simulation workflow in Phase 1D.
- Overview HTTP p95 was 69.1 ms against 30,022 scoped rows after one warmup and 20 sequential localhost reads using an auditor session. Target below 500 ms. Dashboard rendering and list-read checks remain separate.
- npm --prefix backend run test:browser passed 1/1 including isolated build and authenticated Next.js proxy request with 836.1695 tCO₂e, 89.52% coverage and one pending. node scripts/check-health.mjs connected to both endpoints. Live signed-out proxy returned HTTP 401. git diff --check passed. No regular demo writes.
- Step 5 awaits manual API verification per README. Do not commit or push Step 5 or begin the Step 6 UI before verification. TC-18 and TC-14 remain pending.

Owner verified Step 5 and authorized its commit and push followed by Step 6 only.

## Phase 1C Step 6 · Overview dashboard

- Owner verified Step 5. Committed 5122fb9 and pushed feat/phase-1c-review-analytics. git ls-remote confirmed the same tip. Main unchanged.
- Reviewed the approved prototype, S35, D10/D17/D25 and the installed Next.js client component guide. Overview reads Step 5 data on entry and scope changes. It links to scoped transaction, batch and review views, shows separate currency coverage, distinguishes missing data from zero and prepares sample/file uploads without automatic writes.
- npm --prefix frontend run typecheck and npm --prefix backend run test:browser passed twice with isolated builds and temporary Docker databases. Checked 1280px desktop and 375px mobile screenshots. Fixed active sidebar hover contrast and added retry, exclusions-only and filtered batch navigation tests before the second pass. Edge confirmed that 100 simulated tonnes leave gross 836.1695 unchanged and remaining 736.1695, mixed INR/USD coverage, fiscal budget, period restoration, empty states and read-only auditor navigation. Both endpoints connected via node scripts/check-health.mjs. No regular workspace data writes.
- No production API changes. Step 6 awaits owner verification before commit or push. Do not begin Step 7 until verified. TC-18 export and TC-14 rule creation remain pending.

Owner verified Step 6 and authorized its commit and push followed by Step 7 only.

## Phase 1C Step 7 · Hotspot analytics

- Owner verified Step 6. Committed 8ddf67f and pushed feat/phase-1c-review-analytics. git ls-remote confirmed 8ddf67f8bca3ffb45b531a706889b83147fb3ac9. Main unchanged.
- Checked E10, E23, E26, E44–45, S35, prototype, D10/D25/D26 and installed Next.js guidance. Verified npm peer requirements and the Recharts installation guide. Installed recharts 3.11.3 with react-is 19.3.1 matching installed React. Added scoped rankings, cumulative category shares, normalized vendor totals, separate currency spend, accessible tables and read-only invoice drill-down.
- npm --prefix backend test passed 45/45 and npm --prefix backend run test:db passed 44/44. US-402 checks include 669.12 tCO₂e and 80.02% of the unreviewed sample, period and tenant isolation, exact normalized vendor filters, mixed currencies and top-one denominator. Overview p95 was 68.5 ms on 30,022 rows. This is not a hotspot timing measurement.
- npm --prefix frontend run typecheck and npm --prefix backend run test:browser passed twice with isolated production builds and temporary Docker databases. Inspected desktop and mobile screenshots. Prioritized emissions and share on narrow screens. Final Edge run covered bar clicks, invoice and factor inspection, keyboard vendor selection, auditor mobile breakdown, filter preservation and empty results. node scripts/check-health.mjs connected on both ports. No regular demo data changes.
- Owner manually verified Step 7 and authorized commit and push. Step 8 is pending discussion and approval.

## Phase 1C Step 8 · Period comparison

- Step 7 pushed at 643ba91. Owner approved D28-A, D29-B and D30-B. Reviewed S27 PR-RPT-05, S29 AC-11, S36 FR-ANL-07, E26 and E47 and installed Next.js client guidance.
- Added snapshot comparison, exact month or quarter selection, gross and per-currency metrics, contributor changes and read-only source invoices. Legacy spend-based snapshots are assessed by unit, factor code, version and rate. External scope changes cannot be inferred.
- Corrected a Windows text encoding issue during editing. Verified the UTF-8 diff. Initial browser run covered regression only. Expanded Edge checks passed including mobile auditor access, desktop swapping, keyboard vendor inspection, both period scopes and a single populated month.
- Final backend unit tests 47/47 and isolated replica-set tests 45/45 passed. Frontend typecheck, isolated production build and browser integration passed including a fresh headless preview session. Both health endpoints connected. The optional visible preview awaits owner use. No changes to demo data.
- Owner manually verified Step 8 and authorized commit and push. Step 9 awaits discussion and approval.

## Phase 1C Step 9 · Reports and exports

- Step 8 pushed at a54004c. Owner approved D31-B, D32-B, D33-A and D34-B. Reviewed the reporting and privacy requirements in S26–27, S36 and S46, E10, E13, E23, E48, E50–51 and Appendix D (E56–58), plus installed Next.js client guidance.
- Added organization-scoped preview and on-demand CSV, ZIP (fflate 0.8.4) and JSON reports. Separate audit.export allows linked evidence for governance roles. Generation is logged before sending. No report archive. Direct CSV uses one invoice per row with report context once. Contributor filters omit unallocated simulated offsets and unrelated batch totals.
- Initial browser process result unavailable after session interruption. A rerun timed out locating Category on mobile. Added explicit accessible names to report filters and reran. Final isolated production Edge suite passed including standard ZIP and CSV, audit JSON, mobile layout, cancellation without an event, preview filters and audit history scope.
- Backend unit tests passed 48/48 and isolated MongoDB integration tests passed 46/46. TC-18 verified the auditor quote 403 and export 200. TC-24 covered formula characters, numeric credits and CSV parsing. Checked tenant boundaries, all standard roles, governance restrictions, forced history, scoping, empty packages, retired certificates and reconciliation. Both health endpoints connected. Anonymous preview returned 401.
- Existing demo data untouched. Owner manually verified Step 9 and authorized commit and push. Step 10 awaits discussion and approval.

## Phase 1C Step 10 · Integration and verification

- Step 9 verified and pushed at 115cc75. Owner approved D35-B, D36-B and D37-B. Checked standalone pp. 3–4, 25 and 29, engineering pp. 48–51, traceability, the implementation gates and installed Next.js client guidance.
- Reviewed calculation scope, history and export evidence, role guards and list behaviour. Added cross-view assertions for INV-1006 and independent benchmark coverage. Review History now accepts validated limits through 100. All nine reads passed. See [measurements and methodology](PHASE_1C_VERIFICATION.md).
- Rehearsal initially matched both gross and remaining balances. Scoped the timer to gross. Corrected mixed line endings in the new CSV after a currency validation error. A successful bulk decision on page two exposed an incorrect empty-state filter message. Corrected the pagination check. Added units and coverage guidance to Overview.
- Final automated checks passed 48/48 unit, 46/46 database, dedicated benchmark, TypeScript and production Edge workflow with responsive, keyboard, contrast and three automated exercises. Both local health endpoints connected. Existing demo data untouched.
- Owner supplied the completed usability:1c run (1 passed, 0 failed). Sample 16.22 s, custom CSV 56.90 s and 50-row review 227.93 s all met their targets. Owner manually verified Step 10, reported everything working as expected and authorized commit and push. TC-07 awaits Phase 1D simulation and TC-14 awaits Phase 1E creation checks. PR and merge await separate approval.

## Phase 1C · draft PR #4 corrections

- Verified remote branch 84dbc31 and main fc9b94f. Implemented approved D38–D41 locally. The owner manually verified all four corrections and authorized commit and push for final review.
- Added unresolved vendor evidence, kg-based reporting, operational response filtering, typed direct CSV records and resolved-period navigation. Covered both vendor directions, mixed coverage, tiny emissions and offset coverage, restricted history and nested responses, CSV metadata, failure handling and concurrent uploads.
- The first Edge regression used Box supplier. The existing box rule classified that invoice, so the small-total assertion timed out. Changed the isolated vendor to North supplier in both quarters and retained Packaging only on the earlier invoice. The rerun and final dual-session walkthrough passed. No production rule changes.
- Backend unit 48/48, isolated database 47/47 including injected export failure, benchmark 9/9 reads under 500 ms p95, frontend typecheck and production Edge passed. Both health endpoints connected. See PHASE_1C_VERIFICATION.md for timings. No demo data changes or new owner timings.

## Phase 1C merge · 2026-12-23

- [Phase 1C PR #4](https://github.com/ajas-km/corporate-carbon-ledger/pull/4) was squash-merged into main at `60a17b3` on 2026-12-23 with owner approval. The owner verified corrections at 3420357. GitGuardian passed and GitHub reported clean mergeability before and after marking the draft ready.
- GitHub confirmed the merge. Local and remote main advanced from fc9b94f to 60a17b3. The feature branch remains at 3420357 locally and remotely. The squash commit 60a17b3 and feature tip 3420357 share tree ecf15db942e269acce6ced8faa05d45e725cdab2.
- Backend and frontend health endpoints connected. The pre-merge results in PHASE_1C_VERIFICATION.md apply to this identical tree. No new full test run was performed after merge.
- Phase 1D has not started. Repeat TC-07 with its simulation and complete TC-14 via the Phase 1E rule creation API.

## Phase 1D Step 1 — simulated budget API

Branched from verified main d5f6d57. Approved D42–D49. Implemented S13 FR-TRS-01 and S17 US-501 backend using E13 and E22. Organization-scoped updates and BUDGET_UPDATED snapshots commit together. Unchanged submissions skip the write. The dashboard and current organization share the remaining balance calculation.

Backend unit suite passed 48/48. After sandbox loopback timeouts the isolated replica set suite passed 51/51 with local access, including role and tenant restrictions, numeric validation, spending locks, audit rollback and overview reconciliation. Both health endpoints connected. No demo changes. README contains manual checks. Owner manually verified Step 1. Pushed 90e43d9 with approval. Step 2 only is authorized.

## Phase 1D Step 2 — Treasury navigation and budget UI

Step 1 verification record pushed at 44a1716. Added a permission-aware Treasury tab, simulation notice, organization balances, budget editor and emissions context shared with Overview (S13, S17, S36 and E22). No catalog or retirement operations. No new production decisions.

TypeScript passed. The first Edge test timed out finding the currency field by exact label. Switched the test to its accessible combobox role. Full production Next.js build and Edge suite passed on an isolated replica-set database, including desktop setup, validation, cancellation, mobile spending locks and read-only roles. Both health endpoints connected. Owner manually verified Step 2 and authorized commit, push and Step 3 only.

## Phase 1D Step 3 — simulated provider and catalog API

Step 2 pushed at c1c1d86. Implemented S13, S14 and E23 catalog reads through OffsetProviderService and MockCatalogProvider. Active VERIFIED local seed projects only. Filters combine by intersection. See README for manual checks. No changes to demo data, provider credentials or frontend.

Backend tests passed 48/48 unit and 52/52 isolated database checks. Verified role access, forbidden tenant overrides, hidden projects, filter validation, empty matches and unchanged project and organization records and retirement and audit counts. Both health endpoints connected. Owner manually verified Step 3 and approved commit, push and Step 4 only.

## Phase 1D Step 4 — simulated project catalog UI

Step 3 pushed at 4c37539. Treasury now lists simulated projects below emissions with price, inventory, registry, type, location and expandable vintage details (S13, S36, E14). No new API, dependency or production decision. Step 5 remains pending.

TypeScript, production Next.js build and full Edge integration passed with a temporary database. Covered combined filters, inclusive price, invalid price, empty results, reset, recovery from a simulated 503 and mobile detail expansion for auditor, manager and analyst. Both health checks connected. README contains manual checks. Owner verified Step 4 and approved commit, push and Step 5 only.

## Phase 1D Step 5 — simulated quote API

Step 4 verified and pushed at b3e1437. Implemented S13 FR-TRS-02 and E23/E27 with D43–D44 explicit period and hundredth-tonne validation. Read the local provider project, organization budget and shared Overview period totals in one snapshot. Round final cost half up in cents. Valid but constrained previews return 200 with blockers and null for infeasible balances. No reservations, execution or UI changes.

49/49 backend unit tests and 53/53 isolated database tests passed. Checked repeat previews, unchanged budget, stock, retirements and audit count, access restrictions, exact footprint boundary, cost rounding, currency mismatch and empty periods. Both health endpoints connected. Owner verified Step 5 and approved commit, push and Step 6 only.

## Phase 1D Step 6 — simulated quote preview and cancellation

Step 5 verified and pushed at b8bf2c5. Added catalog preview and a disabled confirmation screen per S13, S37, S40, E14, E23 and D43–D44. Draft beneficiary and reason stay in memory. No retirement execution or backend changes.

TypeScript, production Next.js build and Edge integration passed on an isolated database. Verified explicit period selection, invalid quantities, three simultaneous blockers, INR 57,500 preview, changed inputs clearing projections, disabled confirmation, Back, Cancel, Escape, mobile layout and role restrictions. No retirement POST was observed and the fixture retirement count stayed unchanged. Both health endpoints connected. Owner verified Step 6 and authorized commit, push and Step 7 only.

## Phase 1D Step 7 — atomic simulated retirement

Step 6 pushed at 5037dcb. Implemented S13–14, S17 and E28/E42–43 with D43–D47. The confirmation binds a quote previewId to current terms and a UUID to the organization, actor and normalized request. One transaction updates budget and local inventory, stores immutable simulated evidence and appends OFFSET_RETIRED. A partial unique index preserves older receipts. Review and recalculation commits now coordinate with retirement through the organization document. Preview operations remain read-only.

49/49 units, 60/60 isolated database tests and production Edge integration passed. Both health endpoints connected. TC-05, TC-06, TC-15 and TC-16 covered rollback, duplicate retries, stale terms, last stock, funds and footprint races. D48 concurrent exclusion preserved the correction. Gross stayed 420.5 and remaining fell to 370.5 after a 50 tonne simulation. Repeat full TC-07 with 100 tonnes in Step 9. No demo retirement executed. UI execution stays disabled. Owner verified Step 7 and approved commit, push and Step 8 only.

## Phase 1D Step 8 — simulation execution, receipts and history

Step 7 verified and pushed at 59155c1. Implemented S37, S39 and E23/E28 with D45–D49. Confirmation uses a stable UUID for uncertain retries while the dialog is open. Treasury reloads balances, inventory and completed simulations. Scoped history has pagination and historical period/project filters. Actor and audit IDs require audit.read. Legacy records show their project ID if snapshot details are unavailable.

TypeScript, 49/49 backend units, 60/60 isolated database tests, production build and Edge integration passed. Verified cancellation, mobile recovery after a lost 201 response, a single deduction, reload and filtered receipt retrieval, desktop 0.01 tonne execution, tenant isolation, snapshot preservation, access limits and pagination. Both health endpoints connected. No regular demo retirement executed. The preview:treasury fixture setup was exercised headlessly. Owner manually verified Step 8 and authorized commit, push and Step 9 only.

## Phase 1D Step 9 — dashboard and report reconciliation

Step 8 owner verified and pushed at ef520d3. Implemented S24/S27, E50 TC-07 and E56–57. Shared the period calculation across quotes, Overview and reports. The completed retirement selects its specific period. Export schema 1.2.0 adds explicit simulation labels, historical certificate details, current organization budget and excess periods. D33 excludes organization metrics from filtered scopes. D48 preserves corrected ledgers and warns per affected period even in All time.

49/49 unit and 61/61 isolated database tests passed. TC-07 executed 100 simulated tonnes against 420.5 gross at INR 1,150, leaving 320.5 and INR 1,385,000. Verified JSON, ZIP, direct CSV, audit evidence, immutable pricing, gross hotspots and post-correction disclosures. TypeScript passed. Initial Edge expectation used the manual fixture balance before a separate 0.75-tonne bulk review. Updated the test to reflect the added ledger rows. Full production build and Edge rerun passed, including mobile report preview, scope and warnings across three views. Both health endpoints connected. No regular demo data changed. Owner verified Step 9 and authorized commit, push and Step 10 only.

## Phase 1D Step 10 — regression and PR preparation

Owner verified Step 9. Pushed 9f1335b and confirmed the remote branch tip. Extended the isolated benchmark and Edge checks. All 49 unit and 61 database tests passed, including contention, rollback, stale terms, corrections and export reconciliation. All 13 API paths measured below 500 ms p95 on 30,000 transactions. TypeScript, production build, Edge and both health checks passed. See [verification and proposed PR text](PHASE_1D_VERIFICATION.md) for measurements and limits. The owner manually verified Step 10 and authorized commit, push and a draft PR only. Merge and further work require separate approval.

## Phase 1D correction 1D-R1 — quote review and validation

PR #6 remains a draft at c0ae989. The owner approved the four correction checkpoints and authorized 1D-R1 only. Quotes now return the project snapshot used for review and revalidated at confirmation. A change from the loaded catalog is disclosed. Preserved specific populated periods and defaulted other selections to the latest populated period. Applied the engineering PRD page 30 quantity and beneficiary limits.

50/50 unit tests, 61/61 isolated database tests and TypeScript passed. The first Edge assertion expected an explicit option value attribute. Updated the assertion to compare the selected value with the latest option text. The full production build and Edge rerun passed, including a temporary project rename between catalog load and quote, the period fallback, oversized quantity, beneficiary controls and five responsive widths. No regular demo data changed. Owner verified 1D-R1 and authorized commit, push and 1D-R2 only.

## Phase 1D correction 1D-R2 — Treasury audit history

Owner verified 1D-R1 and the remote branch matched 1ad9119. Added expandable simulated retirement and budget entries behind audit.read, with actor, time, references, and recorded before and after balances. New retirement events capture available funds. Missing historical values remain unavailable. The audit response excludes unrestricted snapshots and personal free text.

52/52 unit tests and 61/61 disposable database tests passed. TypeScript passed. The first browser test tried to access Audit history as a treasury manager. Corrected the test to assert that restriction and sign in as an auditor. The full production Edge rerun passed, including keyboard expansion of budget changes, the original receipt and recorded balances after corrections, and five viewport widths. No regular demo data changed. Owner verified 1D-R2 and authorized commit, push and 1D-R3 only.

## Phase 1D correction 1D-R3 — coverage and Treasury snapshot

Owner verified 1D-R2 and the remote feature branch matched aa8ea16. Added offsetCoveragePercent to export schema 1.3.0 and Reports using the shared Overview calculation. Missing or zero gross and contributor filters give null. Positive gross with no retirements gives zero. Excess remains visible above 100%. Treasury uses the Overview snapshot for both balances and refreshes it after a budget edit.

53/53 unit and 61/61 isolated database tests passed. TypeScript and production Edge passed, including Treasury without a separate organization budget read, filtered report suppression, normal and excess coverage. API checks cover JSON, direct CSV and ZIP. Regular demo data unchanged. Owner verified 1D-R3 and authorized commit, push and 1D-R4 only.

## Phase 1D correction 1D-R4 — changed terms and full regression

Owner verified 1D-R3. The remote feature branch matched 363338b. Added six production Edge confirmation cases for changes to price, eligibility, allocation and remaining footprint. Each rejected attempt left retirement accounting unchanged and required a fresh quote. The subsequent valid retry flow and historical audit checks passed. See [verification evidence](PHASE_1D_VERIFICATION.md) for the cases and measurements.

53/53 unit, 61/61 isolated database, TypeScript, production build and Edge passed. All 13 measured paths stayed below 500 ms p95 on the 30,000-row benchmark. Both health endpoints connected. No regular demo data changed. Owner verified 1D-R4 and authorized commit, push and review only.

## Phase 1D post-review refresh

Owner verified R4 at 0ace2e0. Updated draft PR #6 description and verified its head and draft status. Closing a rejected confirmation now refreshes Treasury, including after recalculation. TypeScript and the production Edge suite passed. Tested Cancel after an allocation change and Escape after a footprint correction. The owner verified the refresh fix and authorized commit, push and squash merge of PR #6. Phase 1E awaits separate approval.

## Phase 1E Step 1 — Administration navigation and permissions

Verified remote main and local main at e2eae6c, then created feat/phase-1e-admin-acceptance. Owner approved D50–D64 and Step 1 only. Read installed Next.js client boundary and CSS guidance. Reused the scoped Team and Audit history views under Administration and added permission definitions for later resources.

- `npm --prefix backend test` passed 53/53.
- `node --test backend/integration/access.test.js` passed 14/14 including the five-role directory matrix on a disposable replica-set database.
- `npm --prefix frontend run typecheck` passed.
- `npm --prefix backend run test:browser` passed 1/1 including isolated production build, Next.js proxy, Edge desktop/mobile, reporting and Treasury regression.
- `npm --prefix backend run preview:admin -- --rehearse` passed 1/1 after adding the headless walkthrough check. All five preview sessions opened with the expected role. No regular demo data or credentials changed.

[Verification](PHASE_1E_VERIFICATION.md) passed owner walkthrough. Owner authorized Step 1 commit and push followed by Step 2 only.

## Phase 1E Step 2 — Existing user access

Owner verified Step 1. Commit `28eb2fc1dc0513c956fd2c7da740d476c3566eed` matched GitHub after push. Only Step 2 authorized. Read the installed Next.js client and CSS Modules guidance. Added scoped edit controls, confirmation and rationale, seed-only elevation protection, version checks and safe access audit evidence. No migration or regular demo writes.

- Targeted replica-set access suite 16/16. Full `npm --prefix backend run test:db` passed 64/64 with zero skips on disposable databases. Three 10,000-row ingestion runs took 2271.7, 1292.5 and 2196.8 ms. Overview p95 was 103.3 ms for 30,022 rows.
- `npm --prefix backend test` passed 53/53. `npm --prefix frontend run typecheck` passed.
- Initial Edge run timed out on exact label matching. Used the named combobox and mounted dialog contents only while open. The next run found the single-page browser context could not create a second page. Used a separate context with the same disposable session. Final `npm --prefix backend run test:browser` passed 1/1 including isolated production build, five roles, access changes, operational and Treasury regression.
- `npm --prefix backend run preview:access -- --rehearse` passed 1/1 for both isolated administrator sessions. Owner verification is separate.

[Step 2 verification](PHASE_1E_VERIFICATION.md) passed owner review. Owner authorized commit, push and Step 3 only.

## Phase 1E Step 3 — Employee provisioning and reissue

Owner verified Step 2. Commit `07362bfb1a731b0ae40bca7c6e778577e86ac042` pushed and verified against the remote feature tip. Step 3 only authorized. Reviewed the installed Next.js client directive and CSS Modules guidance. Implemented scoped user creation and confirmed credential reissue, one-time handoff, safe audit presentation and separate preview sessions.

- `npm --prefix backend test` passed 53/53. First database run reused an invalidated analyst session and received 401. Used a fresh active analyst for the 403 permission check. Rerun of `npm --prefix backend run test:db` passed 67/67 without skips. Three 10,000-row uploads under 5 s, median 988.6 ms. Overview p95 84.3 ms on 30,022 rows.
- `npm --prefix frontend run typecheck` passed. `npm --prefix backend run test:provision` and `npm --prefix backend run test:browser` each passed 1/1 with isolated production builds and Edge. No regular demo records or credentials changed.
- Owner verified Step 3 and authorized commit, push and Step 4 only.

## Phase 1E Step 4 — Organization management and suspension

Owner verified Step 3. Local and remote feature tips matched at `59921265ad06e3220ed9540d637234c6c18e983b`. Only Step 4 authorized. Reviewed installed Next.js client and CSS guidance. Added system-only directory, membership overview, scoped investigation links, confirmed versioned suspension/reactivation, audit evidence, session invalidation and transaction-time access checks. Existing organizations require no bulk migration.

- `npm --prefix backend test` passed 53/53. `npm --prefix backend run test:db` passed 70/70 without skips on disposable databases. Three 10,000-row ingestion runs took 1145.8, 997.5 and 1031.4 ms. Overview p95 was 76.3 ms for 30,022 rows.
- `npm --prefix frontend run typecheck`, `npm --prefix backend run test:organizations` and `npm --prefix backend run test:browser` passed. Both Edge runs used isolated production builds. `node scripts/check-health.mjs` connected directly and through Next.js.
- Owner verified Step 4 and authorized commit, push and Step 5 only. No regular demo records or credentials changed.

## Phase 1E Step 5 — Organization reporting preferences

Owner verified Step 4. Commit `92f5a085990e92f7da1dbab06a25ac607ac1c3f9` matched the remote feature branch. Only Step 5 authorized. Read the installed Next.js client and CSS guidance. Implemented own-organization GET/PATCH, audit evidence, reporting basis locks, confirmation and isolated preview.

- `npm --prefix backend test` passed 53/53. `npm --prefix backend run test:db` passed 74/74, zero skips. Three 10,000-row runs took 3158.8, 1900.7 and 1861.5 ms. Overview p95 was 187.2 ms for 30,022 rows.
- `npm --prefix frontend run typecheck` and `npm --prefix backend run test:browser` passed. The focused Edge test first waited for an explicit option value where the browser used option text. Reading the labeled control immediately after reload could still read the old draft. Waited for the server response and checked both its saved value and the rendered selection. Final `npm --prefix backend run test:settings` passed 1/1. Both browser suites used isolated production builds.
- No regular demo records or credentials changed. Owner confirmed Step 5 works as expected and authorized commit, push, remote verification and Step 6 only.

## Phase 1E Step 6 — Emission factor API

- Owner verified Step 5. Committed and pushed 0ec07598f79bd924f211f39cdd7a2d57a4fc29b9. GitHub and local HEAD matched before Step 6. Relevant original S14/18/24/34/35/37/40 and E10/20/23/50/51 text matched local extracts after whitespace normalization.
- Backend unit tests passed 53/53. The first access check reused an invalidated session. Fresh role accounts now exercise authorization. TC-20 initially sent a full timestamp after moving from direct insertion to HTTP. The fixture now sends a calendar date. Final replica-set suite passed 77/77 with zero skips. Ingestion of 10,000 rows took 1338.4, 1239.6 and 1294.7 ms (median 1294.7 ms). Overview p95 was 110.6 ms for 30,022 rows.
- Both disposable preview runs passed with 0.35 and 0.50. Observed 42 kg CO2e before start, during deactivation and after expiry, and 35 or 50 kg CO2e on the inclusive boundary. Both saved rows stayed unchanged. Direct and proxied health connected. No frontend changes or browser suite in this API checkpoint.
- Owner verified Step 6 and authorized commit, push, remote verification and Step 7 only.

## Phase 1E Step 7 — Factor administration UI

- Owner verified Step 6. Committed and pushed 02f8e8f0fde084f6ec7fc1cd4967e61a4bf27387. Live GitHub HEAD matched the clean local branch before Step 7.
- Frontend typecheck passed. The focused production Edge check initially timed out matching a nested select label. The corrected test uses the accessible combobox role and name. Final test:registry passed 1/1 with no skips. Two isolated sessions covered read-only access, draft cancellation, decimal precision, publication, filtering, stale edits, availability changes, 375px layout and platform audit evidence.
- Full production test:browser passed 1/1 with no skips including the existing five-role regression checks. Both runs used disposable databases. Direct and proxied health connected. No backend API changes. Unit and replica-set suites were last run at Step 6.
- Owner verified Step 7 and authorized commit, push, remote verification and Step 8 only.

## Phase 1E Step 8 — Mapping rule API and TC-14

- Owner verified Step 7. Committed and pushed 33ed9a5e8eab0406c6437b2a5d7c8cf0e6aeec6b. GitHub matched local HEAD before Step 8. S14/18/34/37/38 and E9/10/13/21/23/31/38/39/50/55 matched the original PDFs after whitespace normalization.
- Backend unit suite passed 53/53. Final replica-set suite passed 81/81 with zero skips. TC-14 rejected unsupported syntax through HTTP and classified 100 KiB with the stored nested repetition in 1.34 ms including compilation. The focused preview passed 5/5 with 2.54 ms measured separately. Scope, priority, rollback, concurrency and historical evidence checks passed.
- Three 10,000-row runs took 1509.5, 1328.3 and 1306.8 ms. Median 1328.3 ms. Overview p95 was 125.4 ms at 30,022 rows. Direct and proxied health connected. Tests used disposable databases. No frontend edits or Edge run in this API checkpoint.
- Owner verified Step 8 and authorized commit, push, remote verification and Step 9 only.

## Phase 1E Step 9 — Mapping rules and explicit recalculation

- Owner verified Step 8. Committed and pushed ee51ba0062f889c462a1e2af506aca190bf12d05. GitHub matched local HEAD before Step 9.
- Frontend typecheck passed. Production Edge test:mapping passed 1/1 with zero skips on isolated data. Two roles, 375px layout, global exclusion, read-only global access, invalid regex, draft cancellation, exact account mapping, explicit preview/close/confirm, stale edit, inactive filtering and history passed. The sample moved from 836.1695 to 852.4055 tCO₂e only after confirmation. Deactivation left the revised total intact and the reverse preview showed 836.1695.
- Shared decimal input validation was extracted from the factor screen. Production test:registry and test:browser both passed 1/1 with zero skips. Both health endpoints connected. Backend unit and database suites were last run in Step 8. No backend API changes.
- Owner verified Step 9 and authorized commit, push, remote verification and Step 10 only.

## Phase 1E Step 10 — Simulated offset project API

- Owner verified Step 9. Committed and pushed f402fa8ac6835c53193028018a5073242005d705. Live GitHub and local HEAD matched before Step 10. S14/18/37 and E5/10/11/13/21/23/32 matched the original PDFs after whitespace normalization.
- Backend unit tests passed 53/53. The isolated project preview passed 6/6. It exercised shared inventory, the D43 numeric boundary, failed retirements, checkout conflicts, price changes, receipt replay and audit rollback. Production Edge test:browser passed 1/1 including five roles and Treasury regression. Direct and proxied health connected.
- The initial schema count still expected 35 secondary indexes. Added the project/status index to the expected total of 36 and retained per-index checks. A subsequent run overlapping the Edge regression recorded 5632.2, 1566.5 and 1895.1 ms for 10,000 rows, failing the first upload's five-second target. The threshold was unchanged.
- Final standalone test:db passed 86/86, zero skips. All three 10,000-row runs passed at 1643.6, 1515.3 and 1246.1 ms. Median 1515.3 ms. Overview p95 was 107.6 ms on 30,022 rows. The sample remained 836.1695 tCO₂e.
- Owner verified Step 10 and authorized commit, push, remote verification and Step 11 only.

## Phase 1E Step 11 — Offset project UI and checkout regression

- Owner verified Step 10. Committed and pushed 063596f8553c0d9e82aec0549a153769ba2a0c69. GitHub matched clean local HEAD before Step 11 began.
- Frontend typecheck passed. Focused production Edge test:catalog passed 1/1 with zero skips. The two-window test exercised project administration at 375px, Treasury visibility, stale checkout, the INR 240 receipt, INR 9,760 balance, retirement-aware inventory limit, stale editor protection and scoped project evidence.
- Full production test:browser passed 1/1 with zero skips, including the five-role checks and existing Treasury regressions. Both suites used disposable databases. Direct and proxied health connected. No backend API changes. Backend unit and database suites were last run at Step 10.
- The project form starts pending review and defaults to the simulated registry. Owner verified Step 11. The isolated preview exited successfully. Owner authorized commit, push, remote verification and Step 12 only.

## Phase 1E Step 12 — Platform settings and governance

- Owner verified Step 11. Pushed 0df8fdf6164d0d3c520aa09b75d2f9025be7d26c and matched local HEAD, tracking and live GitHub with a clean tree before Step 12.
- Added platform warning settings, scoped overdue indicators, active factor date notices, platform audit evidence and controlled internal disclosure v1.0.0. Owner verified Step 12 and the isolated preview exited successfully.
- First focused run rejected test PATCH requests missing Origin. Supplied the isolated web origin in the harness. Application origin checks unchanged. Final production test:governance and test:browser passed 1/1 each with zero skips. Focused checks include two roles, 375px, stale and invalid writes, one audit entry, inclusive dates and Overview disclosure.
- Frontend typecheck and backend unit tests passed (53/53). Standalone test:db passed 86/86 with zero skips. Three 10,000-row uploads took 1716.6, 1436.6 and 1225.6 ms. Overview p95 was 109.3 ms for 30,022 rows. No performance threshold changes.

## Phase 1E Step 13 — Audit inspector and combined TC-08

- Owner verified Step 12. The preview exited cleanly. Pushed 8b264a6ab1a5157372637581714b6862bfd82843 and matched local HEAD, upstream and GitHub before Step 13.
- Focused test:audit passed 1/1 with zero skips. The same production Edge scenario disabled the freight factor and simulated two tonnes for INR 2,300. It checked both scoped audit responses, IDs, timestamps, before/after evidence, denied scope override and mobile filters.
- The browser regression initially matched both the action option and event text. Exact event labels resolved the ambiguity. Full test:browser passed 1/1 with zero skips. Standalone test:db passed 87/87 including UTC boundaries, paging, scope and private field checks. All three 10,000-row uploads passed in 2590.4, 2064.9 and 2079.0 ms.
- Typecheck passed. A unit test caught missing report metadata when the action type was absent. Restored compatibility and tested the nested report filter allowlist. Final backend unit tests passed 54/54. Owner verified Step 13 and the isolated preview exited cleanly.

## Phase 1E Step 14 — Local acceptance

- The owner verified Step 13 and the two-window preview exited successfully. Committed 18 files and pushed a4113025e577481fdc06f638b9031cdc1073c92c. Local HEAD, upstream and live GitHub agreed before Step 14 and the worktree was clean.
- Compared text from both original private PDFs with every local page extract after whitespace normalization. All 49 standalone and 60 engineering pages matched. The traceability matrix includes AC-01 through AC-18 and TC-01 through TC-25. The owner subsequently verified the five-role walkthrough.
- Local Node 24.12.0 and npm 11.6.2, Docker MongoDB 8 replica set rs0 and Edge. The normal service and frontend proxy both returned connected. The clean run used temporary sources, fresh npm ci installs, isolated databases and production Next.js builds. Seed functions were tested against disposable records. The persistent demo seed CLI was not run.
- Fresh typechecking initially lacked the generated Next.js declarations. Added next typegen. The scoped audit paging fixture originally reused an account subject to a concurrent suspension test. Switched to an independent foreign auditor. The rehearsal now waits for registration before filling the form and scopes category selection to the decision dialog.
- Typecheck passed. Backend unit 54/54, replica-set integration 88/88. Three independent 10,000-row samples took 1845.6, 1378.5 and 1281.2 ms. Overview p95 was 123.3 ms over 30,022 rows. Persisted TC-14 evaluation including compilation took 1.43 ms on 100 KiB. TC-08 passed through the production rewrite.
- The 30,000-row benchmark passed all 13 paths after warmup. P95 in ms for ledger transactions 106.9, batches 25.2, pending queue 30.1, review history 17.4, overview 207.9, categories 89.9, vendors 129.9, comparison 347.7, export preview 183.0, organization 20.4, projects 25.5, retirement history 33.6 and quote 91.4. CSV, JSON and ZIP generation completed in 2627.7, 2394.1 and 2213.2 ms respectively. Thresholds unchanged.
- Both npm audits reported zero critical findings. Backend tar high and re2 moderate are documented in PRODUCTION_UPGRADES.md. Frontend zero findings. No dependency or lockfile changes.
- Final clean acceptance command exited 0. TC-01–TC-25 all passed with zero skips. Full Edge regression and five-role rehearsal each passed 1/1. Eight views at five widths, keyboard and grayscale checks passed.
- Owner confirmed Step 14 manual verification. The isolated five-window preview exited successfully with zero skips. All 14 checkpoints are owner verified. Draft PR review is next.

## Phase 1E PR #7 · Correction 1

Owner verified the [historical rule evidence walkthrough](PHASE_1E_VERIFICATION.md#correction-1). Unit 54/54, isolated database 88/88, frontend typecheck, production Edge mapping and full browser suites (1/1 each) and diff checks passed. Final 10,000-row uploads took 1786.7, 1436.2 and 1546.8 ms. No skips. Audit export 1.3.0 retains its existing shape.

## Phase 1E PR #7 · Correction 2

Owner verified the [queue summary and age](PHASE_1E_VERIFICATION.md#correction-2). Unit 54/54, isolated database 88/88, typecheck, production Edge governance and full regression (1/1 each), manual preview exit and diff checks passed. The 30,000-row benchmark passed all 13 paths with queue p95 26.5 ms. Uploads of 10,000 rows took 2074.8, 1350.6 and 1501.0 ms.

## Phase 1E PR #7 · Correction 3

Owner verified [audit detail and UTC timestamps](PHASE_1E_VERIFICATION.md#correction-3). Unit 54/54, isolated database 88/88, typecheck, production Edge audit and full regression (1/1 each), manual preview exit and diff checks passed. The three 10,000-row uploads took 1922.5, 1314.2 and 1263.3 ms. No skips.

## Phase 1E PR #7 · Correction 4

Owner verified the five-role preview. Runner self-tests 4/4. Clean acceptance passed both installs, typecheck, unit 54/54, isolated database 88/88, all 13 benchmark paths, eight focused Edge suites, full browser regression and five-role rehearsal with zero skips. TC-01–TC-25 passed. Queue p95 was 28.8 ms and comparison was slowest at 262.0 ms. Both audits reported zero critical issues. Backend tar high and re2 moderate remain open. No dependency changes.

## Phase 1E PR #7 · Correction 5

- Recorded approved D65-B. Session permissions govern platform user administration, audit access and private review and recalculation evidence. Tenant grants remain unchanged.
- Earlier Correction 5 checks passed with 55/55 unit tests, 89/89 isolated database tests, frontend typecheck and separate Edge suites `test:audit`, `test:browser` and `test:acceptance` (1/1 each, no skips). The full clean acceptance command and 13-path benchmark last ran for Correction 4.
- The sandboxed Edge launch failed during startup. The owner subsequently confirmed all four preview windows passed and authorized documentation, commit and push. Correction 6 and merge remain pending separate approval.

## Phase 1E PR #7 · Correction 6

- Reused the UTC audit formatter for mapping-rule summaries. Targeted rule checks passed 5/5. Rendering checks passed in UTC, Asia/Kolkata and America/Los_Angeles.
- The sandbox run passed typecheck, 55 unit tests, 89 database tests and the 13-path benchmark before Edge startup failed. All four acceptance runner checks passed separately. Dependency audits reported one moderate and one high backend finding, no critical findings and no frontend findings. Dependencies were unchanged.
- The owner confirmed the successful Edge mapping regression, all 25 engineering cases in clean acceptance and manual verification. Commit and push authorized. No merge authorized.
