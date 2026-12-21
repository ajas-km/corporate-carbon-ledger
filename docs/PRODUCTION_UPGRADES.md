# Production upgrades

Update this register whenever an MVP decision leaves work for production. Record the current behavior, intended change, decision status and verification needed. Keep future work outside local demo acceptance.

## P1 · Employee email invitations — planned

[D5](DECISIONS.md) uses temporary passwords in the demo. For production, send an invitation to the employee’s email so they set their own password. Preserve the admin-selected organization and role.

Proposed acceptance checks include successful activation, single-use links, expiration, revocation and resend invalidating the previous link. Choose the delivery service and expiry policy before implementation.

## P2 · Manual review controls — baseline retained, additions conditional

Keep [D6](DECISIONS.md) for individual and bulk changes. During pilot review, check whether reviewers can reconstruct the reason, actor and impact for each changed row. Evaluate extra controls only if the pilot or governance requirements justify them. Examples for discussion include a second reviewer for high-impact edits or supporting evidence for certain exclusions. No extra approval step or threshold has been approved.

## Database permissions — before real data

Mongoose guards audit and retirement history in the demo. For production, restrict the application database user to find and insert on audit_logs and offset_retirements. Verify direct edits and deletes are denied. Manage collection and index changes separately with deployment privileges.

## Authentication before deployment

Review revocation requirements for copied tokens after logout. Configure trusted proxy boundaries and shared rate-limit storage for the target hosting environment. Test real client separation, secure cookies and secret rotation.

## Other production readiness work

Replace the [D7 demo defaults](DECISIONS.md) with documented effective dates for approved factors. Verify issued, previously used and available quantities independently before any real inventory import. Keep the local bootstrap account and credentials out of production.

Before real data or users, revisit approved factors and licensing, privacy and retention, backup restoration, monitoring, hosting and support under the [implementation plan](../IMPLEMENTATION_PLAN.md#after-local-approval). Live registry transactions require a separate decision.
