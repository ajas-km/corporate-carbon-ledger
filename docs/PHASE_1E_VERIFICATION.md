# Phase 1E verification

## Step 1 · Administration navigation and permissions

Base `e2eae6c` on `feat/phase-1e-admin-acceptance`. Owner verified Step 1. See the [README walkthrough](../README.md#phase-1e-step-1--administration-navigation).

| Session | Administration | User list | Audit history |
| --- | --- | --- | --- |
| System administrator | Visible | Platform | Platform organization |
| Organization administrator | Visible | Own organization | Own organization |
| Auditor | Visible | Denied | Own organization |
| Treasury manager or analyst | Hidden | Denied | Denied |

The existing workspace header identifies the active organization and role. The UI derives visible sections from users.manage and audit.read. Each directory remounts on selection to clear previous rows and pagination. The server enforces each permission independently. New organizations.manage and platformSettings.manage grants are system-only. reportingSettings.manage is for both administrators within their own organization. No endpoint consumes these new grants yet. No new mutations, collections, audit actions or migration.

Automated checks on the Step 1 working tree passed. The permission tests cover all five roles, unknown roles and temporary sessions. Direct API checks cover both directories for each role. Production Edge exercised desktop and phone navigation, keyboard selection, scoped results and the existing operational regression. The separate preview rehearsal confirmed each isolated session opens with the intended role. See [run log](RUN_LOG.md).

Owner confirmed the walkthrough passed. No Step 2 changes or release sign-off. Full database regression, screen reader checks, TC-08 and TC-14 creation remain later work.

## Step 2 · Existing user access

Local work on top of verified origin commit `28eb2fc`. [Manual walkthrough](../README.md#phase-1e-step-2--user-access-management) passed. Existing users only. No provisioning or password reissue in this checkpoint.

- S23–24, S29–30, S38–39, S46, E5, E24 and TC-17 — scoped list, last login and mandatory password indicator, eligible role changes, suspension, reactivation and protection of the last active organization or platform administrator.
- D52 and D60 — system role grants rejected even on platform accounts. Confirmed edits require a reason and the user document version returned as accessVersion. Every effective edit increments that version and records actor, target, role/status snapshots and reason atomically. Earlier events without reasons remain readable.
- D61 — current tenant by default. System administrators can explicitly enter an organization ID for users and audit only. The organization directory remains Step 4. Business pages remain scoped to the signed-in workspace.
- Integration coverage includes concurrent suspensions, stale access, foreign IDs, temporary sessions, suspended and invalidated cookies, rollback after injected audit failure and unchanged retries at the current version. Edge checked a second session with an outdated edit, cancellation, role/status updates, last-admin denial, audit display and narrow-screen system scope switching.
- All automated checks passed after test harness corrections documented in RUN_LOG. Owner verified and authorized commit and push.

## Step 3 · Employee provisioning and reissue

On top of verified Step 2 commit `07362bf`. [Owner walkthrough](../README.md#phase-1e-step-3--employee-provisioning) passed. D5, D51, D52, D60 and D61 govern S14 FR-ADM-04, S23 PR-ACC-05, S38 FR-OAD-01 and E5/E24 user administration.

- The server generates credentials, hashes them with bcrypt and returns a secret only with a successful creation or reissue. Only scoped administrators may act. The administrator session stays separate. No schema migration or email delivery.
- Reissue requires a current access version, confirmation and reason. It invalidates old credentials and sessions. Password replacement advances the version so stale administrator actions cannot overwrite it. Reissue excludes self, system administrators and inactive accounts. System administrator grants stay seed-controlled.
- Database tests covered scope and permission denials, case-insensitive duplicates, unexpected credential fields, mandatory replacement, rejected old credentials, race handling, secret exclusion and audit rollback. Existing identity and role restrictions remain in effect.
- The separate Edge exercise used isolated employee and administrator contexts, checked the forced screen across navigation, successful replacement, cancelled and confirmed reissue, phone-width dialog, session invalidation and audit output. The full operational regression also passed. See [run log](RUN_LOG.md).

## Step 4 · Organization management and suspension

Owner verified Step 3. Step 4 is local on top of `5992126`. [Manual verification](../README.md#phase-1e-step-4--organization-management) passed. Covers S37 FR-SAD-01/06 and D3, D53, D60 and D61.

- Paginated platform directory and scoped details expose identity and membership counts. Explicit links open only the authorized user or audit directory. Suspended organizations are read-only for these administration views. Platform and archived lifecycle changes are denied.
- The dedicated statusVersion defaults to zero for existing records. Suspension commits organization status, member session and access version increments and tenant audit together. Account roles, individual statuses and passwords remain intact. Reactivation requires fresh sign-in. Access, ledger and budget writes recheck session state inside transactions.
- Database tests covered malformed requests, role denial, protected targets, simultaneous suspension, rollback of session changes on audit failure, stale transitions, preserved sample transactions, budget, membership and fresh login. Independent Edge sessions verified cancellation, denied sign-in, scoped evidence, read-only membership, narrow-screen reactivation and access after fresh login. Full operational regression passed. See RUN_LOG.md.

## Step 5 · Organization reporting preferences

Step 4 was verified and pushed at `92f5a08`. [Step 5 manual verification](../README.md#phase-1e-step-5--reporting-settings) passed. S38 FR-OAD-02, E4, E19 and D3, D54-B, D60-B and D61-B apply.

- Administrators read and update their own reporting settings. Explicit directory scope cannot redirect settings, even for platform administrators. A confirmed edit with rationale and settingsVersion is atomic with REPORTING_SETTINGS_UPDATED. The version defaults to zero on older organizations. Stale edits fail. No-op saves create no audit event.
- Country and base currency lock once there is a batch, configured budget or retirement. Treasury stays independently managed. Legal entity code is editable profile metadata. The name remains fixed because it also affects Treasury beneficiary defaults. New file forms read the tax and currency defaults. The sample retains its explicit choices.
- Tests verified tenant isolation, denied roles, platform scope, validation, concurrent edits, audit rollback, new upload defaults and report preview metadata. Prior ledger documents were compared before and after. Edge verified mobile confirmation, cancellation, stale tabs, sample calculations, locked fields and audit evidence. No change to export schema 1.3.0. No Step 6 implementation.

## Step 6 · Emission factor registry and versioning API

Step 5 was verified and pushed at `0ec0759`. [Step 6 owner verification](../README.md#phase-1e-step-6--emission-factor-api) passed. References include S14, S18, S24, S35, S37, S40, E10, E20, E23, E50–51 and decisions D18, D55-B, D60-B and D61-B.

- Registry reads are paginated for both administrator roles. Publication and lifecycle changes require a current system administrator in the seeded platform organization. A confirmed reason and platform audit event accompany each change. A stale edit fails and a no-op emits no event.
- The calculation basis stays immutable. The API checks the original numeric token, active same-start conflicts and inclusive dates. The existing period-end selector still handles legacy ambiguity. A superseded version stays open unless explicitly changed.
- The isolated walkthrough uses fresh uploads before, on and after the effective window. It compares both saved rows after lifecycle changes. TC-20 now publishes through the API. The access suite tests simultaneous publication, denied writes, stale changes, failed audit rollback and event scope.
- Step 7 UI and Step 13 combined TC-08 remain outstanding. No change to report schema 1.3.0, rules, Treasury or historical data.

## Step 7 · Factor administration UI

Step 6 was verified and pushed at 02f8e8f. [Step 7 owner verification](../README.md#phase-1e-step-7--factor-administration-ui) passed. Same registry requirements and decisions as Step 6.

- System and organization administrators can inspect the global registry with category, exact code and availability filters. Only the system administrator can publish or edit availability. Organization scope stays limited to Users & access and Audit history.
- New version copies basis fields for review and requests a new code, version and start. A reason and explicit confirmation are required. Activity-based metadata is reference only. Old versions stay visible. A stale editor must return to the registry to load current data.
- Platform audit history displays the actor, factor details, reason and availability evidence. The general audit inspector and combined TC-08 remain Step 13 work. No automatic recalculation or change to business exports.

## Step 8 · Mapping rule API and TC-14

Step 7 was verified and pushed at 33ed9a5. [Step 8 owner verification](../README.md#phase-1e-step-8--mapping-rule-api) passed. S14, S18, S34, S37–38, E5, E9–10, E13, E21, E23, E31, E38–39, E50 and E55 apply with D12, D56-B, D60-B and D61-B.

- Scoped reads use the classifier's execution order. The system administrator writes global records. Organization administrators write only their own records. Cross-scope edits return 404. No organization override or promotion of an existing rule is available.
- Publication and edits require confirmation and rationale. Partial edits validate the final rule without resetting omitted fields. A change of kind clears the obsolete outcome. Only changed saves increment ruleVersion and emit scoped evidence. The effective timestamp is the saved revision time.
- US-603 and TC-14 exercise the HTTP creation path with invalid and accepted expressions. The timed check classifies a 100 KiB nonmatch using the persisted expression and separately verifies a match. Rejected requests leave no document or event.
- Two tenant uploads check priority, deactivation and exact account exclusions. The original saved row remains identical. Tests also cover simultaneous edits, audit failures and isolated history. The rule UI and explicit recalculation walkthrough remain Step 9. No change to export schema 1.3.0.

## Step 9 · Mapping rules and explicit recalculation

Step 8 was owner verified and pushed at ee51ba0. [Step 9 owner verification](../README.md#phase-1e-step-9--mapping-rules-and-explicit-recalculation) passed. This covers the Step 8 rule requirements and E10 FR-REV-05 with D6, D12, D23, D56-B, D57-B, D60-B and D61-B.

- System administrators manage global rules. Organization administrators can inspect global defaults and edit local rules. The directory shows numeric execution order, status, dates, pattern details and scope. Confirmation shows the affected scope and reason. Audit history shows the stored change. The directory's organization selection never changes the rule or ledger scope.
- The focused Edge run created a global exclusion, checked a tenant's read-only view, rejected a backreference and exercised a local exact account mapping at 375px. Blank reasons, cancellation, stale edits, inactive filtering and scoped evidence were checked.
- Fixture Industries started with one Q3 sample at 836.1695 tCO₂e. Saving the 5990 rule left it unchanged. Closing the preview preserved the total. Confirming standard recalculation changed INV-1006 to Professional services, bringing the total to 852.4055 tCO₂e and pending count to zero. Disabling the rule preserved the saved result. A new preview showed 836.1695 tCO₂e and the prior run remained visible.
- The link opens existing batch controls in the authenticated organization. No recalculation service, matching logic, Treasury behaviour or business export schema changes. Catalog work and combined TC-08 remain open.

## Step 10 · Simulated offset project API

Step 9 was owner verified and pushed at f402fa8. [Step 10 owner verification](../README.md#phase-1e-step-10--simulated-offset-project-api) passed. S14, S18, S37, E5, E11, E13, E21, E23 and E32 apply with D7, D43, D45–D47, D58, D60 and D61.

- The system-only administrative list includes inactive and unverified local projects for later reactivation. Treasury still exposes only active verified local entries. The local provider handles all administration operations. No live provider calls, payments or ownership claims.
- Code, identity, currency and issuance cannot change. Both writes require a reason and confirmation. Changes and scoped platform events commit together. The project revision advances on successful retirement as well as administrative changes. A stale stock edit cannot undo a retirement.
- D58 caps availability at issuance less RETIRED quantities across all organizations. The preview includes a two-organization ceiling, precision near the D43 boundary, failed records, stock exhaustion, concurrent writes, stale quotes, replay after suspension, audit scope and rollback. Prior receipts preserve their original terms.
- Step 11 owns the project administration UI and its checkout walkthrough. Combined TC-08 remains Step 13 work. No change to export schema 1.3.0.

## Step 11 · Offset project UI and checkout regression

Step 10 was owner verified and pushed at 063596f. [Step 11 owner verification](../README.md#phase-1e-step-11--offset-project-ui-and-checkout-regression) passed. The Step 10 project requirements and decisions apply, including D43, D45–D47, D58, D60 and D61.

- The projects.manage permission controls the global Offset projects directory. It includes hidden records and shows the maximum available tonnes. Creation defaults to Pending review in the UI. Changes require a reason and confirmation. Only price, availability, verification status and activation can be edited after creation. Platform audit history shows the actor, terms and reason.
- The focused production Edge run used two isolated roles. It checked a 375px form and confirmation, cancellation, invalid precision and stock, publication, pending, suspended, inactive and reactivated listings, filter reset, stale stock rejection and seven successful project events.
- Fixture Industries began with INR 10,000 and one Q3 batch. The price change invalidated an INR 200 quote. A fresh confirmation at INR 120 for two tonnes recorded INR 240 and left INR 9,760. Stock fell from 10 to 8. The stale editor could not restore stock. The current editor rejected 9 and accepted 5. The original receipt retained INR 120 and INR 240 after reactivation at INR 150.
- All projects, statuses, stock and charges are simulated. No changes to the backend API, Treasury calculation, receipt or export schema. Combined TC-08 remains Step 13 work.

## Step 12 · Platform configuration and governance indicators

Owner verification [walkthrough](../README.md#phase-1e-step-12--platform-settings-and-governance) passed. Covers standalone pp. 34, 37, 40, 45–46 and D59–D63.

- GET and PATCH `/api/v1/admin/platform-settings` require platformSettings.manage. PATCH accepts only reviewDays, factorDays, policyVersion, confirmed true and a nonblank reason up to 500 characters. Positive whole days up to 365 are supported. Defaults 7 and 30 require no migration. Stale versions return 409. A real change commits with platform audit evidence in one transaction.
- Active start and end dates include today and both window boundaries in UTC. Review counts use the authenticated organization and current filters across all pages. The warning begins on the import date plus the configured days, measured at UTC midnight. Reopen the queue to refresh. No automatic delivery.
- Disclosure v1.0.0 centralizes the existing two unconditional report statements. Context-specific warnings remain conditional. Overview and platform settings show the external approval dependency. Export schema 1.3.0 is unchanged.

## Step 13 · Audit inspector and combined TC-08

Owner [walkthrough](../README.md#phase-1e-step-13--audit-inspector-and-combined-tc-08) passed. Standalone pp. 37–38, engineering pp. 24, 32, 34 and 50, D24, D40 and D61-B.

- Audit history accepts an inclusive UTC event date range, actor ID, action type and affected area. ISO timestamps with offsets retain exact instants. Applied filters survive pagination. A new organization scope resets the directory. System administrators explicitly select one organization. Organization administrators and auditors remain in their own scope.
- Expand event evidence for the actor, target and audit reference. Batch summaries show processing outcomes. Individual and bulk decisions expose recorded categories, calculation states and reason codes without free-text reviewer notes. Reports retain only known filter fields. No business export changes.
- The focused production Edge rehearsal exercises factor availability and retirement through the UI, then reads both via GET /api/v1/admin/audit-logs in their authorized scopes. It checks identity, timestamps, targets, snapshots, denied scope overrides, invalid dates, filter combinations, empty results, scope changes and 375px layout. This is the combined TC-08 check. Full local acceptance remains Step 14.

## Step 14 · Local acceptance and owner demonstration

Owner verification passed. Reproduce the [five-role demonstration](LOCAL_ACCEPTANCE.md). D64-B governs this local checkpoint. Source review covered all 49 standalone and 60 engineering pages by comparing whitespace-normalized original PDF text with the private page extracts. The [traceability matrix](TRACEABILITY.md) links individual requirements and the [run log](RUN_LOG.md#phase-1e-step-14--local-acceptance) records results.

- `npm --prefix backend run acceptance` uses a clean source copy, fresh dependencies, repeatable isolated seed tests, scoped API tests, a separate benchmark and browser rehearsals. [Correction 4](#correction-4) requires exact scenario evidence. TC-10 verifies two distinct fingerprints. TC-25 checks rejection before account lookup.
- AC-04 and AC-05 use effective dates recorded at calculation time for new snapshots. Existing data stays untouched. Historical records without dates expose that limitation. The export version remains 1.3.0 and a regression check guards the audit export shape.
- PR-SEC-03 checks sign-out, cookie removal and a visible confirmation after the login page verifies the session is absent. Role controls, keyboard navigation, grayscale labels, errors and recovery are exercised through the isolated Edge build. Record human screen-reader results separately.
- This checkpoint does not authorize release, a pull request, a merge, hosting or live Treasury activity.

## Correction 1

Owner verified historical rule evidence in the isolated mapping preview. Run `npm --prefix backend run preview:mapping`. In Fixture Industries inspect INV-1001 (global freight), INV-1005 (automatic GST exclusion without confidence) and INV-1006 (no match). Map code 5990 to Professional services at priority 5. Recalculate and check 852.4055 tCO₂e. Disable the rule and confirm INV-1006 retains organization revision 0 until explicit reprocessing. Legacy gaps remain visible and no historical records are backfilled.

## Correction 2

Owner verified the filtered review queue and UTC calendar age with `npm --prefix backend run preview:governance`. INV-1006 shows seven days in the list and detail, one pending category match issue and one overdue item. An unmatched search clears counts and groups. Reset restores them. Increasing the warning threshold to eight days and reopening Needs Review clears only the overdue flag.

## Correction 3

Owner verified the isolated `npm --prefix backend run preview:audit` walkthrough. Inspect the deferred transaction in Fixture Industries, show its private explanation, hide it and collapse the event. Check UTC timestamps for standard and Treasury entries against the date filters. Platform administrators must select the tenant to inspect its decision. Returning to platform clears the tenant view.

## Correction 4

Owner verified the [five-role walkthrough](LOCAL_ACCEPTANCE.md). The preview exited successfully. All 25 cases passed the explicit scenario checks, including quote denial and export for TC-18 and both immutable models for TC-23. Four runner self-tests cover missing and mismatched evidence. The automated result does not certify screen-reader accessibility.

## Correction 5

The owner confirmed all four windows passed the [platform access walkthrough](../README.md#phase-1e-correction-5--platform-access). The platform organization administrator retained authorized settings, factors and rules. Both restricted sessions showed only the standard report. The system administrator retained platform administration and could inspect the deferred explanation after selecting Fixture Industries. Its organization administrator retained user management, audit history, private explanations and audit reporting.

D65-B applies only to the reserved organization. The isolated API checks cover all four non-system roles, denied user changes and audit requests (403), unchanged user and audit counts, and redaction of private review data. Standard reporting remains available.

## Correction 6

The owner manually verified mapping-rule effective times and confirmed that `npm --prefix backend run test:mapping` and all 25 engineering cases in `npm --prefix backend run acceptance` passed.

Rule summaries share the audit UTC formatter across listings, change previews and historical snapshots. The original instant remains in the datetime attribute. The Edge regression uses Asia/Kolkata and compares the API value with the saved rule, its creation event and revision 0 in the Before snapshot of the update. Reproduce manually with `npm --prefix backend run preview:mapping`.
