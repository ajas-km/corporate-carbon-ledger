# Corporate Carbon Ledger & Green Treasury Manager

An internship project for estimating Scope 3 emissions from spending records and exploring simulated carbon offset retirements.

**Status** — The local demo plan is approved. The [verification matrix](docs/TRACEABILITY.md), [MVP decisions](docs/DECISIONS.md) and [production upgrades](docs/PRODUCTION_UPGRADES.md) track scope. See the [implementation plan](IMPLEMENTATION_PLAN.md) for milestones and acceptance tests.

## Run the Phase 1A foundation

Use Node.js 24, npm and Docker Desktop with Linux containers. From the project root run the following commands once for setup.

```sh
npm --prefix backend ci
npm --prefix frontend ci
docker compose up -d --wait
```

The database uses a named volume and initializes a single-node replica set named rs0. Port 27018 is bound to loopback. This unauthenticated local database is for synthetic data only. The application uses direct connection mode because the replica member's Docker hostname is private to the Compose network.

In separate terminals from the root run:

```sh
npm --prefix backend run dev
```

```sh
npm --prefix frontend run dev
```

Open [System status](http://127.0.0.1:3000) and select **Check again**. Both rows should say **Connected**. The [proxied health endpoint](http://127.0.0.1:3000/api/v1/health) checks the API and writable database primary. No user accounts or seeds are needed at this checkpoint.

Local defaults work without environment files. For overrides, copy the relevant package's .env.example to backend/.env or frontend/.env.local. Keep PORT and API_INTERNAL_URL in sync. Restart after editing.

Run the following checks with both services running.

```sh
npm --prefix backend test
npm --prefix frontend run typecheck
node scripts/check-health.mjs
```

Stop each development server with Ctrl+C. Use `docker compose stop` to stop the database without deleting its volume. To resume, run `docker compose up -d --wait` and start the two servers again.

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
