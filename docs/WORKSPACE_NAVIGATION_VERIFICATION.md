# Workspace navigation and UI reconciliation

## MB10 local review

The maintenance branch starts from main at `97b59bb`. It adapts browser navigation from `f291baf` and loading feedback from `7707a14`. All changes remain local pending review. Owner acceptance has not been recorded.

## Behaviour

- Workspace tabs, Ledger and Review views, permitted Administration sections, reporting periods and comparison choices follow browser history. Invalid or restricted tabs fall back to Overview.
- A temporary opaque history key distinguishes same-period batch selections. Batch details stay in the mounted Ledger. Reloading or leaving the Ledger clears the temporary selection.
- A cached authenticated page is hidden until reload on restoration. Session checks show progress and offer a retry on failure. Loading animation respects reduced-motion preferences.
- Local registration, sample and file uploads, illustrative-data labels and simulation disclosures remain available. No backend, dependency or deployment changes are included.

## Verification

The project type check and production build passed. Headless Edge exercised the locally built frontend with synthetic API responses. Desktop and mobile viewport runs passed all nine top-level sections, Back, Forward, refresh, restricted and malformed links, reporting periods, Review history, Ledger sample and file selection, same-period batch A/B restoration, comparison swap, Administration scope and sign-out. The sign-out check handled logout in memory. No live service or database was used.

The included role test covers five synthetic identities with selected grants, keyboard activation, local sample access, restricted administration, duplicate tab parameters, forced password change routing, delayed session checks, retry and registration. It blocks non-GET requests. From frontend, after installing the locked frontend and backend development dependencies and Edge, run:

    npm run typecheck
    npm run build
    node test/workspace-navigation.cjs

The local run resolved Playwright Core from the existing backend installation. The wider desktop and mobile checks used separate local fixtures. The included test does not reproduce the entire wider run.

## Limits

Synthetic role checks exercise frontend visibility and routing. They do not certify backend authorization, real account changes, file ingestion, exports or financial operations. Mobile checks used emulation. Physical-device checks, screen-reader testing and personal acceptance remain unverified. The original demonstration closure and local documentation were left intact.