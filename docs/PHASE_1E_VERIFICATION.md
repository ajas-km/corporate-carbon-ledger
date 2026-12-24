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
