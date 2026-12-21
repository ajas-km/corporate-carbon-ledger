# Corporate Carbon Ledger & Green Treasury Manager

An internship project for estimating Scope 3 emissions from spending records and exploring simulated carbon offset retirements.

**Status** — The local demo plan is approved. The [verification matrix](docs/TRACEABILITY.md), [MVP decisions](docs/DECISIONS.md) and [production upgrades](docs/PRODUCTION_UPGRADES.md) track scope. See the [implementation plan](IMPLEMENTATION_PLAN.md) for milestones and acceptance tests.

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
