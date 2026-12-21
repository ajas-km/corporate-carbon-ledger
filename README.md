# Corporate Carbon Ledger & Green Treasury Manager

An internship project for estimating Scope 3 emissions from spending records and exploring simulated carbon offset retirements.

**Status** — The local demo plan is approved. The [verification matrix](docs/TRACEABILITY.md) is ready for review. Application development has yet to start. See the [implementation plan](IMPLEMENTATION_PLAN.md) for milestones and acceptance tests.

## Planned demo

1. Load seven sample invoices and inspect the five calculated rows, one exclusion and one unresolved transaction.
2. Review INV-1006 and trace the change from 836.1695 to 852.4055 tCO₂e.
3. Explore vendor and category hotspots, then simulate a retirement within a treasury budget. Gross emissions remain unchanged.

The demo uses illustrative emission factors. It provides no verified carbon credits or assured reporting.

## Planned stack

Next.js with TypeScript, Express with JavaScript ES modules, and MongoDB via Mongoose on a Docker replica set.

Use synthetic data only. Keep credentials, local database volumes and private ledgers outside version control.
