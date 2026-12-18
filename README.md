# PulseOps — The 10-minute operations briefing

PulseOps is a decision-focused dashboard for reviewing service traffic and health. It presents daily trends, highlights Search degradation, and calls out data-quality issues in the supplied usage dataset.

## Technology

React, TypeScript, and Vite power the dashboard. An Express API runs on Node.js. Vitest runs the tests; Lucide supplies the interface icons.

## Features

- **Service filter:** Switch between all services and an individual service label.
- **Operational KPIs:** Total requests, weighted error rate, and a per-service latency view. The latency card shows the mean of available daily p95 readings for a selected service.
- **Daily trends:** Requests are summed by date. Error rate is total errors divided by total requests for that date. Missing service days appear as gaps.
- **Search alert:** Compares the latest Search p95 and error count with their respective means over the prior 20 observations. An alert appears when both exceed 1.5 times their baseline.
- **Data quality:** Shows duplicate, missing latency, negative cost, suspicious label, and coverage flags for the supplied data.

## Project structure

```text
data/service-usage.json     Original usage data
server/index.ts             Express API
src/analytics.ts            Cleaning, aggregation, KPI, and alert calculations
src/App.tsx                 Dashboard and chart
src/main.tsx                React entry point
src/styles.css              Dashboard styles
tests/analytics.test.ts     Analytics tests
index.html                  Vite HTML entry point
vite.config.ts              Vite configuration and API proxy
tsconfig.json               TypeScript configuration
package.json                Scripts and dependencies
package-lock.json           Locked dependency versions
```

## Setup

Use Node.js 22.12 or later in the Node 22 release line, or Node.js 24 or later, with npm. From the project folder:

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. The development command starts both Vite and the API; Vite proxies `/api` to `http://localhost:3001`. If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

To run the existing tests or build the frontend:

```bash
npm test
npm run build
```

## API

| Endpoint | Response |
| --- | --- |
| `GET /api/health` | `{ "status": "ok" }` |
| `GET /api/usage` | Analysis records, source and duplicate counts, conflicting keys, dates, services, regions, and quality flags |

The API reads `data/service-usage.json` from the project folder. A read or parse failure returns HTTP 500 with an error message.

## Data decisions and limitations

- The source JSON is never rewritten. Identical records with the same date, service, and region are removed from the analysis view. Conflicting versions are retained and flagged for review; their metrics can therefore affect totals.
- Null p95 values are excluded from latency averages. The displayed mean of daily p95 values is not a percentile calculated from individual requests.
- The negative Search cost on October 9 is flagged for review. The suspicious `Payments-API` label on October 19 is retained; it is not automatically reassigned to `web-gateway`.
- The expected service list excludes that suspicious label for coverage checks. Quality descriptions and parts of the page copy refer to the supplied October 2026 dataset, so they would need updating for a different dataset.
- The Search alert uses error counts rather than an error-rate comparison and needs at least 21 valid Search observations. It does not establish the cause of degradation.
- `npm run build` creates the frontend build in `dist`; the development proxy is not a production deployment setup.

## With more time

I would make quality descriptions and expected services configurable, add request-level latency distributions for true period percentiles, and compare Search error rates alongside counts. I would also add API and browser integration tests and define a production hosting setup.
