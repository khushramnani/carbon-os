# CarbonOS — Blueprint Audit, Architecture, Design & Build Plan

Dec 6, 2026 · @FIG-DEV

## Verdict

The blueprint is buildable and most of it should stay as written. Its scope discipline, the source-traceability rule and the spike-before-features order are the right calls. It is not yet complete enough to start coding: the schema cannot express several things the product promises, and five stack assumptions need a decision first.

The changes that matter most, in priority order:

1. **Pick the authorization model now.** Drizzle through Hyperdrive connects as a database role that bypasses Row Level Security. Supabase Auth alone protects nothing on that path. Make an org-scoped data-access layer the primary control.
2. **Specify quote verification.** The core promise is that every requirement traces to an exact passage. Nothing in the pipeline checks that the passage the model returns exists on the page it cites. Add a deterministic check.
3. **Fix the schema gaps.** Evidence versions, per-project applicability, a shared files table, chunk-level source anchors and many-to-many finding links are all missing.
4. **Commit to Workers Paid.** The 10 ms free CPU limit cannot parse a PDF. The blueprint notes the limit but never decides.
5. **Use Supabase's current key system.** `SUPABASE_ANON_KEY` and the service-role key are being retired.
6. **Change the upload path for the MVP.** Presigned R2 uploads need S3 credentials, do not work in local `wrangler dev`, and leave the checksum uncomputed.
7. **Resolve the demo methodology's status and licence.** The obvious candidate for an orphan-well project is inactive and carries no stated redistribution terms.
8. **Correct two references.** Open Carbon Protocol is a registry, not a data schema. CDOP is already at version 2.0.
9. **Add what is absent:** an extraction evaluation set, CI, observability, accessibility targets, a UI component system and a named primary user.

Nothing needs removing outright. Four items should move out of the first release: XLSX, the Admin role, PDF report generation and the nine-package split.

## Audit: stack claims checked against current docs

Eleven blueprint assumptions were checked on 6 December 2026. The Action column says what changes.

| Blueprint assumption | What the docs say now | Action |
| --- | --- | --- |
| vinext is the Next.js path, pending a compatibility spike | [Vinext 1.0](https://blog.cloudflare.com/vinext-nextjs-on-vite/) shipped 28 September 2026 and Cloudflare's [Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) uses it by default. The stated gap is limited support for `use cache` and Cache Components. | Keep. Do not use Cache Components. The Vite + Hono fallback is now unlikely to be needed, but keep the spike. |
| Workers Free has a 10 ms CPU limit | Correct. [Workers Paid](https://developers.cloudflare.com/workers/platform/limits/) defaults to 30 s and can be raised to 5 min. Memory is 128 MB on both plans. | Commit to Workers Paid (USD 5 per month minimum). Memory, not CPU, is the binding limit for PDFs, so cap upload size. |
| Queue consumers have execution limits | [Queue limits](https://developers.cloudflare.com/queues/platform/limits/): 15 min wall clock per consumer invocation, 128 KB per message, up to 100 retries. | Messages carry IDs only, never document content. Set `max_retries` and a dead-letter queue. |
| Queues is part of the stack | Queues has been on the [free plan](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/) since February 2026, with 10,000 operations per day and 24-hour retention. | No change. Contributors can run the pipeline without paying for Queues. |
| Hyperdrive "where appropriate" for Postgres | [Hyperdrive supports Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/). It needs the direct connection string, not Supabase's pooled one, and works with `pg` or Postgres.js under Drizzle. | Adopt it from the spike. Create a dedicated database role for it instead of the `postgres` user. |
| "If Supabase RLS is used, write explicit policies" | A direct connection as `postgres` [bypasses RLS](https://orm.drizzle.team/docs/rls). Policies only apply if each transaction switches role and sets JWT claims. | Decide now. See the architecture plan: app-layer authorization first, RLS as an optional second layer. |
| `.env.example` uses `SUPABASE_ANON_KEY`; a service-role key exists | Supabase is [retiring `anon` and `service_role`](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys) in favour of publishable and secret keys. [Signing keys](https://supabase.com/docs/guides/auth/signing-keys) allow local JWT verification through a JWKS endpoint. | Use `SUPABASE_PUBLISHABLE_KEY` and verify JWTs in the Worker against JWKS. The app should not need a secret key at all. |
| Browser uploads straight to R2 through "secure upload authorization", using bindings | [Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) come from the S3 API with access keys, not from the R2 binding. The [S3 API is not available](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/) under local `wrangler dev`. | MVP: stream uploads through the Worker to the R2 binding and hash in the same stream. Add presigned uploads later behind the storage interface. |
| PDF parsing may not fit in a Worker | [unpdf](https://github.com/unjs/unpdf) ships a serverless PDF.js build that runs on Workers. Parsing runs on the main event loop. | Use unpdf, extract page by page, and test the real methodology PDF against the 128 MB limit in the spike. |
| Gemini first, behind an abstraction | Gemini accepts [PDFs natively](https://ai.google.dev/gemini-api/docs/document-processing) up to 1,000 pages and returns structured output. Model names in the docs have already moved through several 3.x versions. | Keep the model ID in configuration. Native PDF input is the later route for scanned documents, with no OCR service to build. |
| "Investigate CDOP and Open Carbon Protocol specifications" | CDOP [version 2.0](https://carbonherald.com/carbon-data-open-protocol-releases-version-2-0-to-standardize-credit-lifecycle/) covers 11 data categories across the credit lifecycle. [Open Carbon Protocol](https://open-carbon-protocol.gitbook.io/ocp-handbook) is a registry for methodologies and projects, not a data schema. | Name project fields after CDOP where they overlap. Treat OCP as a possible methodology source, not an integration format. |

One more item affects the demo. ACR's [Plugging Orphaned Oil and Gas Wells methodology](https://acrcarbon.org/methodology/plugging-orphaned-oil-and-gas-wells/) is the natural fit for the GreenWells project. Version 1.0 has been inactive since 9 May 2025, version 2.0 is planned but unpublished, and the page states no reuse terms. That makes it a good subject for the version-comparison module later and a licensing question now.

## Audit: gaps in the blueprint

The database section cannot yet store several things the product sections require. These are the gaps, grouped by where they sit.

### Data model

| Gap | Why it matters | Change |
| --- | --- | --- |
| No version chain on evidence | Module C says a replacement creates a new version and history is kept. `evidence_files` has no way to express that. | Add `evidence_items` (the logical piece of evidence) and make `evidence_files` its versions, with `version_no`, `supersedes_id`, `is_current`. |
| No files table | `methodology_versions.source_file_id` points at nothing. Reports also need stored files. | Add `files` (storage key, SHA-256, MIME type, size, uploader). Evidence versions, methodology versions and reports all reference it. |
| Applicability is global | Review status and applicability live on `methodology_requirements`, shared by every project. Applicability is a per-project human decision. | Add `project_requirements` (project, requirement, applicability, rationale, decided by, decided at). Completeness is computed over this table. |
| Methodologies have no owner | Every other table is organization-scoped. A user-uploaded methodology would be visible to all tenants. | Add nullable `organization_id` and `visibility` (public library or private). |
| Requirement columns are incomplete | Module B lists mandatory/conditional status, expected evidence, monitoring frequency, rule, and model and prompt version. The table has none of them. | Add those columns plus `ai_run_id`, `source_char_start`, `source_char_end` and `quote_verified`. |
| No requirement identity across versions | Version comparison needs to know that requirement 4.2 in v1.0 and v2.0 are the same requirement. | Add `lineage_key` and `previous_requirement_id`. |
| Findings link to one requirement and one file | A date inconsistency involves two documents. | Replace the two foreign keys with `finding_requirements` and `finding_evidence` join tables. |
| Findings cannot be deduplicated | Re-running detection would create the same finding again. | Add a unique `dedupe_key`, plus `detector_id`, `detector_version` and `ai_run_id`. |
| Evidence links point at whole files | "Explain why evidence appears relevant" needs the passage. | Add `evidence_chunk_id`, `source_page` and `quote` to `requirement_evidence_links`. |
| Project table drops fields | Start date, crediting period and developer organization are in Module A but not in `projects`. | Add them, plus `deleted_at` for soft delete. |
| Observations cannot be traced to a CSV row | An anomaly finding must cite its source record. | Add `row_number`, unique per dataset, and reference observation IDs from findings. |
| Audit log is mutable | An audit trail that can be edited is not one. | Revoke UPDATE and DELETE on `audit_events` with a trigger and role grants. |
| No reports, profiles or job-task tables | The API has report endpoints. User display names need a home. Chunk fan-out needs per-task state. | Add `reports`, `profiles` and `job_tasks`. |

### Pipeline

- **Quote verification is missing.** After extraction, normalize whitespace and check that `source_text` occurs in the stored text of `source_page`. Pass sets `quote_verified`. Fail routes the requirement to review with a visible warning.
- **Job state and document state are mixed** in one list. Jobs need `queued`, `running`, `succeeded`, `failed`, `cancelled`. Documents keep their own extraction status.
- **Duplicate requirements across overlapping chunks** are not addressed. Key each requirement on a hash of version ID plus normalized source text, with a unique index.
- **No dead-letter queue or stuck-job sweeper.** Add both. A cron trigger marks jobs with no heartbeat as failed.
- **Prompt-injection defence is stated, not designed.** Put document text in a delimited data field, accept only schema-valid JSON, give the model no tools, and treat any extracted "requirement" that fails quote verification as untrusted.
- **No extraction evaluation.** Hand-label the requirements of the demo methodology once. Report precision and recall per prompt version in CI. Without this, prompt changes are guesses.
- **No AI budget.** Add a per-organization daily token ceiling checked before each call.

### Product and scope

- **No primary user is named.** "Carbon-market participants" covers developers, verifiers and buyers, who want different screens. The plan below assumes the project developer's monitoring lead preparing for verification.
- **Evidence completeness has no definition.** Use: applicable requirements with at least one human-accepted evidence link, over all applicable requirements. Show the count beside any percentage.
- **API gaps.** No endpoints for organizations, members, editing a requirement, creating a link or finding by hand, evidence versions, download URLs, the graph, or health. Section 7 also has an empty heading before Findings.
- **DELETE endpoints contradict immutability.** Make them archive operations.
- **Hosted demo abuse.** Open signup plus AI calls is an open bill. Ship the public demo as a read-only seeded organization.
- **Confidentiality.** Real evidence can hold personal data and commercially sensitive figures. State what is sent to the AI provider and check the data-use terms of the Gemini tier used.

### Engineering practice

- No CI pipeline, no error tracking, no structured logging and no job metrics are specified.
- No accessibility target. Adopt WCAG 2.2 AA and never signal status by colour alone.
- No UI component system or styling approach is named.
- The docs list and repository tree disagree (`security.md` in one, `ai-safety.md` in the other). Add a `docs/adr/` folder for decisions.

### Defer from the first release

| Item | Reason | Replace with |
| --- | --- | --- |
| XLSX evidence | The blueprint already hedges on it. Parsing libraries are heavy for Workers memory. | CSV only. |
| Admin role | Four roles before there is one user. | Owner, Member, Reviewer. |
| PDF report generation | Needs a rendering service. | A print-styled HTML report and CSV export. |
| Nine packages | Boundaries are guesses until code exists. | Five workspaces, listed in the architecture plan. Split when a boundary proves real. |

## Architecture plan

CarbonOS runs as two Workers that share one domain codebase: a web Worker serving UI and API, and a processor Worker consuming the job queue. Everything vendor-specific sits behind four interfaces: database, storage, queue and AI.

&#91;embedded content: system architecture · 2 Workers, 5 external services\]

Only the web Worker talks to Supabase Auth and only the processor calls Gemini. Both reach Postgres, R2 and the queue through the shared packages.

### Decisions

| Area | Decision | Reason |
| --- | --- | --- |
| App framework | vinext 1.x, App Router. Server Components for reads, route handlers under `/api` for writes. No Cache Components. | Matches the blueprint and Cloudflare's default path. Route handlers keep the API documented and testable. |
| Plan | Workers Paid. Processor sets `limits.cpu_ms` explicitly. | PDF parsing cannot run in 10 ms. |
| Database access | Drizzle with `pg` through Hyperdrive, as a dedicated `carbonos_app` role. Migrations run from CI over a direct connection as `carbonos_migrator`. | Separates runtime from schema-change privileges. |
| Schema exposure | All tables live in an `app` schema that Supabase's Data API does not expose. RLS is enabled on every table with no policies for `anon` and `authenticated`. | Supabase serves the `public` schema over REST to anyone holding the publishable key. Tables must not be reachable that way. |
| Authentication | Supabase Auth with cookie sessions. The Worker verifies each JWT against the project's JWKS. | No secret key in the application. |
| Authorization | Every repository function takes an `OrgContext` (user, organization, role). The raw Drizzle client is not exported from `packages/db`. | One enforced choke point. Isolation is proven by integration tests, not by convention. |
| Storage | R2 through the binding. Keys are `org/{orgId}/{fileId}`. Uploads and downloads stream through authorized routes. The bucket is never public. | Works identically in local dev. The upload stream is hashed as it passes. |
| Limits | 25 MB per file, 300 pages per PDF, 100,000 rows per CSV. | Starting values. Confirm against the 128 MB memory limit in the spike. |
| Jobs | One queue and one dead-letter queue. Messages are `{jobId, taskId}`. A job is split into tasks, each idempotent on `(job_id, task_key)`. | Retries and reprocessing cannot create duplicates. |
| PDF text | unpdf, page by page, into a `document_pages` table (file, page number, text). | Page text is the reference for quote verification and source links. |
| Scanned PDFs | Flag `needs_ocr` when most pages yield almost no text. Stop there. | The blueprint's rule: never treat a scan as an empty document. |
| AI calls | A `StructuredExtractor` interface. Gemini's stable `generateContent` API over `fetch`, temperature 0, JSON schema derived from Zod. Every call writes an `ai_runs` row. | No SDK lock-in. The model ID is configuration. |
| Evidence matching | Postgres full-text search selects candidate chunks per requirement. The model judges only the top candidates and must quote the passage. | No embedding infrastructure in the first release. pgvector can replace the candidate step later. |
| Detectors | Pure TypeScript functions, each with an ID and version, writing findings through one service. | Deterministic checks stay out of the model, as the blueprint requires. |
| Provenance graph | One endpoint returns nodes and edges from SQL joins. Rendered client-side with `@xyflow/react`. | The graph can only show real database relationships. |
| UI system | Tailwind CSS, shadcn/ui on Radix, TanStack Table, Recharts, PDF.js for the source viewer. | Accessible primitives, no bespoke component library to maintain. |
| Observability | Structured JSON logs with a request ID that travels into queue messages. Job duration and failure counts by task type. | A failed extraction must be traceable from the UI to a log line. |
| CI | GitHub Actions: lint, typecheck, Vitest, migration check, Playwright against a preview deployment, deploy on merge. | "Keep the application deployable" needs a gate. |

### Methodology processing, step by step

1. The browser posts the file to an authorized upload route. The Worker checks role, size and file signature, then streams to R2 while computing SHA-256.
2. One transaction writes the `files` row, the `methodology_versions` row, a `processing_jobs` row and an audit event. The job ID goes to the queue.
3. **Parse task.** The processor reads the file, extracts text per page into `document_pages`, and counts characters. A scan is flagged and the job ends.
4. **Chunk task.** Pages are grouped into overlapping windows that respect headings. One extract task is queued per chunk.
5. **Extract tasks.** Each sends one chunk with page markers and receives requirements as schema-valid JSON, each with a page number and verbatim passage.
6. **Verify task.** Each passage is searched for in the cited page's text. Character offsets are stored on a match. A miss marks the requirement unverified.
7. **Merge task.** Duplicates from overlapping chunks collapse on the source-text hash. Requirements are written with status `pending_review`.
8. The job is marked succeeded and the version moves to `awaiting_review`. A person accepts, edits or rejects each requirement. Every decision is an audit event.

Evidence files follow steps 1 to 4, then a matching job runs per project instead of extraction.

### Final table set

- **Tenancy:** `organizations`, `organization_members`, `profiles`
- **Files:** `files`, `document_pages`, `document_chunks`
- **Methodology:** `methodologies`, `methodology_versions`, `methodology_requirements`
- **Project:** `projects`, `project_requirements`
- **Evidence:** `evidence_items`, `evidence_files`, `requirement_evidence_links`
- **Monitoring:** `monitoring_datasets`, `monitoring_observations`
- **Findings:** `findings`, `finding_requirements`, `finding_evidence`, `finding_reviews`
- **Operations:** `processing_jobs`, `job_tasks`, `ai_runs`, `ai_budgets`, `audit_events`, `reports`

`document_chunks` replaces `evidence_chunks` and `evidence_extractions`, since methodology and evidence documents are chunked the same way.

### Workspace layout

```text
carbonos/
  apps/web/                 vinext app: routes, components, API handlers
  workers/processor/        queue consumer and cron sweeper
  packages/db/              Drizzle schema, migrations, org-scoped repositories
  packages/core/            domain services, detectors, Zod contracts
    projects/ methodology/ evidence/ monitoring/ findings/ audit/
  packages/platform/        ports and adapters: storage, queue, AI, PDF
  docs/                     architecture, adr/, deployment, security, ai-safety
  eval/                     labelled requirements and the extraction scorer
  demo/                     synthetic GreenWells seed data
```

### Bindings and secrets

| Name | Kind | Used by |
| --- | --- | --- |
| `HYPERDRIVE` | Hyperdrive binding | web, processor |
| `FILES` | R2 bucket binding | web, processor |
| `JOBS` | Queue producer binding | web, processor |
| `carbonos-jobs`, `carbonos-jobs-dlq` | Queue consumer config | processor |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Plain variables | web |
| `GEMINI_API_KEY` | Secret | processor |
| `AI_MODEL_ID`, `APP_ENV`, `APP_URL` | Plain variables | both |
| `MIGRATION_DATABASE_URL` | CI secret only | migrations |

## Design plan

The interface has one job: let a reviewer see at a glance where a statement came from and who stands behind it. Every design choice below serves that.

### Principles

1. **Origin is always visible.** Every finding, link and requirement carries one of four origin marks: Rule, Statistic, AI, Person. The mark is an icon plus a word, never colour alone.
2. **Source text looks different from generated text.** Verbatim passages are set in a serif face on a tinted block with a page reference. AI explanations are set in the UI sans with an AI mark. Nobody should mistake a summary for the methodology.
3. **Unreviewed is a state, not a footnote.** AI suggestions render with a dashed outline until a person accepts them. Accepted items become solid and show the reviewer's name.
4. **Counts before percentages.** "14 of 37 requirements evidenced" before "38%". No score without its formula one click away.
5. **Hedged language is built in.** Copy says "appears to support" and "no evidence linked". It never says "verified", "compliant" or "valid". Keep a banned-words list in the repo.
6. **Dense, calm, keyboard-friendly.** Tables over cards. Review screens work without a mouse.

### Visual tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| Background | `#FAFAF8` | `#0E1110` | Page |
| Surface | `#FFFFFF` | `#161A18` | Panels, tables |
| Border | `#E3E5E1` | `#272C29` | Hairlines, 1 px |
| Text | `#141A17` | `#ECEFEA` | Body |
| Muted text | `#5C665F` | `#98A29B` | Metadata |
| Accent | `#1F5F4A` | `#5FB894` | Primary actions, selection |
| Source tint | `#F3F0E6` | `#1E1C16` | Verbatim passage blocks |
| Critical | `#B3261E` | `#F2867E` | High severity |
| Warning | `#9A5B00` | `#E3B25C` | Medium severity |
| Info | `#1D5FA8` | `#7FB2EC` | Low severity, notices |

Check every text and background pair for 4.5:1 contrast before adopting these values.

| Element | Setting |
| --- | --- |
| UI typeface | Inter, 14 px base, 13 px in tables |
| Source typeface | Source Serif 4, 15 px |
| Identifier typeface | JetBrains Mono, for requirement codes, checksums, job IDs |
| Scale | 12, 13, 14, 16, 20, 28 px |
| Spacing | 4 px grid. Table rows 36 px. |
| Radius | 6 px controls, 8 px panels |
| Elevation | Borders only. Shadows on popovers alone. |
| Motion | 120 ms fades. Nothing animates on review screens. |

### Layout

A fixed left rail holds organization, Dashboard, Projects, Methodologies, Findings and Settings. Inside a project, a tab row replaces deep nesting: Summary, Requirements, Evidence, Monitoring, Findings, Graph. A jobs indicator in the header opens a tray of running and failed jobs. Minimum supported width is 1280 px for review screens. Lists and dashboards reflow to tablet width.

The blueprint's top-level Evidence item is dropped. Evidence only makes sense inside a project.

### Core components

| Component | What it does |
| --- | --- |
| Origin mark | Rule, Statistic, AI or Person, with detector or model version on hover |
| Source passage | Serif quote, document name, page, "Open at page" action, verified or unverified indicator |
| Review bar | Accept, Edit, Reject, with shortcuts A, E, R and J/K to move |
| Status chip | One vocabulary across requirements, links, findings and jobs |
| Severity mark | Shape and label, with colour as reinforcement |
| Evidence card | Filename, category, period, version number, checksum prefix, processing state |
| Coverage bar | Segments for accepted, suggested, missing and not applicable, with counts |
| PDF pane | PDF.js viewer that opens at a page and highlights the passage when offsets exist |
| Job row | Task progress, attempt count, readable error, Retry |
| Empty state | Says what is missing and offers the one next action |

### Screens to design first

| Order | Screen | Layout | Hard part |
| --- | --- | --- | --- |
| 1 | Requirement review | Requirement list left, detail centre, PDF pane right | Reviewing 100 or more items quickly. Unverified quotes must be unmissable. |
| 2 | Requirement-to-evidence mapping | Requirement rows, each expanding to candidate evidence with quoted passage and rationale | Showing why a suggestion was made without implying sufficiency |
| 3 | Project summary | Coverage bar, open findings by severity, unreviewed AI count, recent activity | Honest numbers with no vanity metrics |
| 4 | Findings list and detail | Filterable table. Detail shows origin, sources, linked items, review history. | Two-document inconsistencies shown side by side |
| 5 | Evidence library and upload | Table by category. Drop zone with per-file progress and validation errors. | Version history that is clear without clutter |
| 6 | Monitoring dataset | Column-mapping step, then chart with flagged points and a row table beneath | Linking a chart point to its CSV row and finding |
| 7 | Provenance graph | Left-to-right columns: project, version, requirements, evidence, findings, decisions | Staying readable past 50 nodes. Filter by requirement category and collapse by default. |
| 8 | Dashboard | Projects table with coverage and open findings per row | Useful with a single project |

Design screens 1 and 2 before any others. They carry the product's claim, and the remaining screens reuse their components.

### States every screen needs

Loading, empty, processing, partial failure, needs OCR, unverified quote, permission denied and archived. Write the copy for each before building the happy path.

### Accessibility

WCAG 2.2 AA. Full keyboard operation of review flows. Visible focus rings. Charts have a table alternative. The graph has a list alternative, which is also the fallback on small screens.

## Build roadmap

Seven phases, each closed by a gate that can be tested. Start with Phase 0 and do not begin Phase 1 until its gate passes.

&#91;embedded content: build roadmap · 7 phases and their gates\]

### Phase 0: Infrastructure spike

- [ ] A vinext app serves one Server Component and one route handler from a deployed Worker
- [ ] The route handler verifies a Supabase JWT against the JWKS endpoint
- [ ] A Drizzle query runs through Hyperdrive as `carbonos_app`
- [ ] A 25 MB upload streams to R2 with SHA-256 computed in the stream, then streams back
- [ ] The web Worker enqueues a message, the processor consumes it, and a forced failure lands in the dead-letter queue
- [ ] unpdf extracts per-page text from the candidate methodology PDF in the processor, with peak memory and CPU recorded
- [ ] One Gemini call from the processor returns JSON that passes its Zod schema
- [ ] Each result is written up as an ADR, including any limit found

### Phase 1: Foundation

- [ ] Monorepo, strict TypeScript, lint, CI pipeline
- [ ] Schema for tenancy, files and audit, with migrations
- [ ] Sign-up creates an organization. Members and three roles.
- [ ] Org-scoped repositories and the isolation test suite
- [ ] Append-only audit service
- [ ] App shell, design tokens, status chip, origin mark
- [ ] Project create, edit, archive

### Phase 2: Methodology engine

- [ ] Upload route, jobs and tasks, job tray with retry
- [ ] Parse, chunk, extract, verify and merge tasks
- [ ] Scanned-PDF detection
- [ ] Requirement review screen with PDF pane
- [ ] Labelled evaluation set and scorer running in CI

### Phase 3: Evidence and mapping

- [ ] Evidence items, versions, categories, download
- [ ] Evidence text extraction through the shared document pipeline
- [ ] Per-project applicability decisions
- [ ] Matching job and link review screen
- [ ] Coverage calculation and the missing-evidence detector

### Phase 4: Monitoring and findings

- [ ] CSV import with column mapping
- [ ] Detectors: missing values, duplicates, missing period, threshold breach, cross-document date mismatch
- [ ] Finding lifecycle, reviews, manual findings
- [ ] Time-series chart with flagged points

### Phase 5: Traceability views

- [ ] Project summary and dashboard
- [ ] Provenance graph with list alternative
- [ ] Print-styled report and CSV export
- [ ] Playwright test of the full journey in blueprint section 14

### Phase 6: Public release

- [ ] GreenWells seed script and a read-only demo organization
- [ ] README, deployment guide, CONTRIBUTING, SECURITY, code of conduct
- [ ] Dependency and methodology licence review
- [ ] Security pass: upload validation, rate limits, AI budget, error sanitization

Methodology version comparison, OCR, presigned uploads, pgvector matching and CDOP export follow the release.

## Open decisions

Eight decisions belong to the project owner. The first three block Phase 0.

| Decision | Recommendation | What it changes |
| --- | --- | --- |
| Demo methodology and its licence | Ask ACR for permission to use the orphan-well methodology, or pick a methodology with explicit open terms. Until then, users upload their own copy and the repo ships none. | Stored verbatim passages are excerpts of a copyrighted document. A public demo database redistributes them. |
| Workers Paid | Not needed for a founder demo: extract PDF text in the browser with PDF.js and keep the Workers to light work and AI calls, all on the free plan. Yes once documents get large or text must be extracted server-side. | USD 5 per month minimum. Without it, PDF text extraction cannot run inside a hosted Worker, so the browser does it. |
| Gemini tier and data terms | Read the data-use terms for the tier you plan to use before real evidence goes through it. | Whether confidential project documents can be processed at all. |
| Primary user | The project developer's monitoring lead. | Screen order, vocabulary and which module gets polish first. |
| RLS as a second layer | Deny-all RLS now. Per-request role switching only if a second client ever reads the database. | Extra policies and tests against simpler queries. |
| Hosted demo access | Read-only seeded organization, no public sign-up. | AI cost exposure and abuse handling. |
| Upload path | Through the Worker for the first release. | Simpler dev and hashing, at the cost of a 25 MB ceiling. |
| Project name | Check that "CarbonOS" is free as a GitHub organization, package scope, domain and trademark before publishing. | Renaming after release is expensive. |
