# CarbonOS

Traceable carbon-methodology requirements, evidence mapping and findings.

CarbonOS helps a project team see, for a carbon-credit methodology, which requirements are covered by which evidence, where the evidence is thin or inconsistent, and who decided what. Every claim links back to a quote in a source document or a row in a dataset.

> **Status: work in progress.** The logic and data layers are built and tested (see below). The signed-in product screens, uploads and live AI extraction are not wired yet. See [What works today](#what-works-today).

## What it does and does not do

- It **maps** evidence to requirements, **flags** possible gaps and inconsistencies, and **records** human decisions.
- It does **not** certify, verify or approve anything. Findings are hedged: "possible", "needs review". A person always decides.
- AI suggestions (requirement extraction, evidence links, date facts) are labelled as AI, start unreviewed, and only count toward coverage after a human accepts them. Every AI quote is checked against the source text before it is stored. See [docs/ai-safety.md](docs/ai-safety.md).
- The repository ships **no methodology text**. You supply your own methodology PDF locally. See [docs/licensing.md](docs/licensing.md).

## Try the demo data

The demo is a read-only organization with a synthetic, fictional project ("GreenWells") that has planted problems: a replaced certificate, a date mismatch, gaps and outliers in monitoring data. Nothing in it is real or based on any published methodology.

```
pnpm install
pnpm --filter @carbonos/demo test      # builds the demo in an in-memory Postgres and checks the story
MIGRATION_DATABASE_URL=postgres://... pnpm --filter @carbonos/demo seed   # seed a real database
```

The demo organization is flagged `is_demo`; every write path refuses it.

## What works today

| Area | State |
| --- | --- |
| Methodology extraction pipeline, quote verification, chunking, scan detection | Built, tested with a fake extractor |
| Evidence matching, coverage, detectors, dates, CSV monitoring, lifecycle | Built, tested |
| Provenance graph, summary, print report, CSV export | Built, tested |
| Database schema, RLS, append-only audit, org-scoped repositories | Built, tested on in-process Postgres |
| Security: upload checks, AI budget, safe errors, headers, role grants | Built, tested |
| Cloud deployment (Worker, queue, DLQ) | Deployed spike, see [docs/deployment.md](docs/deployment.md) |
| Sign-in, upload UI, project and review screens | **Not built** (needs Supabase project) |
| Live Gemini extraction, evaluation run | **Not run** (needs API key and methodology PDF) |

## Layout

```
apps/web            Next.js-on-Vite (vinext) app on Cloudflare Workers
workers/processor   Queue consumer for background jobs
packages/core       Pure logic: methodology, evidence, monitoring, traceability, security
packages/db         Drizzle schema, migrations, repositories, roles.sql
packages/platform   AI client wrapper, budget guard
demo/               Synthetic seed and its tests
docs/               ADR, deployment, AI safety, licensing
```

## Develop

Needs Node 22+ and pnpm.

```
pnpm install
NODE_OPTIONS=--experimental-strip-types pnpm lint
NODE_OPTIONS=--experimental-strip-types pnpm typecheck
NODE_OPTIONS=--experimental-strip-types pnpm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## Licence

No licence has been chosen yet, so all rights are reserved until one is added. See [docs/licensing.md](docs/licensing.md).
