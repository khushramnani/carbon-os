# ADR 0001: Phase 0 starting decisions

Date: 2026-12-06. Status: accepted.

## Decisions
- **Cloudflare plan: Free.** PDF text is extracted in the browser with PDF.js; Workers do light work and AI calls only. Revisit (Workers Paid, unpdf in the processor) when documents get large or server-side extraction is needed. The Phase 0 unpdf item is deferred until then.
- **Spike methodology PDF:** supplied locally by the owner in a git-ignored `local/` folder. The repo ships no methodology text.
- **Accounts:** Cloudflare, Supabase and Gemini are not set up yet. Deployed Phase 0 items are blocked on them.

## Findings so far
- vinext 1.4.7 serves a Server Component and a route handler locally (`pnpm --filter web dev:vinext`).
- `vinext init` asked for CDN cache, data cache and image options. Chose none for all (not specified in the plan).
- `cloudflare.config.ts` needs Node >= 22.18 (native type stripping). On 22.17, set `NODE_OPTIONS=--experimental-strip-types`.
- Deployed web Worker (Server Component + route handler) to Cloudflare Workers; both routes verified live. Deploy uses the `cf` CLI (`cf auth login`), separate from wrangler, and also needs the Node type-stripping flag.
- Worker renamed `carbon-os`; account workers.dev subdomain changed to `khushramnani`. Live at https://carbon-os.khushramnani.workers.dev.
- Queues: created `carbonos-jobs` and `carbonos-jobs-dlq`. Web Worker produces via `POST /api/jobs` (`?fail=1` forces failure); `carbon-os-processor` consumes (max_retries 2, DLQ set). Observed 3 attempts then exception. DLQ arrival not yet read back directly. Processor uses plain wrangler config (`cf deploy` needs a Vite/wrangler dev server). Free plan queues: 10k ops/day, 24h retention.
- R2: not enabled on the account yet (API error 10042); owner must enable it in the dashboard.
- R2 upload spike (local only): `POST /api/files` tees the body into R2 (FixedLengthStream) and a `crypto.DigestStream` SHA-256; `GET /api/files/:id` streams back. 25 MB roundtrip locally: hashes identical. Needs Content-Length. Over-limit 413 path not yet confirmed (local dev proxy errored instead). Not deployed: the `FILES` binding in `cloudflare.config.ts` makes web deploys fail until R2 is enabled and `carbonos-files` exists.
- JWT: `apps/web/lib/auth.ts` verifies Supabase JWTs against JWKS (jose); 4 unit checks pass with a local key. `/api/whoami` needs `SUPABASE_URL` set.
- Gemini: `packages/platform/src/ai.ts` `StructuredExtractor` over fetch, temperature 0, Zod-derived schema; 5 mocked checks pass. Not yet called live (no key).

## Phase 1 notes
- DB tests run on PGlite (in-process Postgres), so the isolation suite needs no Supabase. Migrations are Drizzle-generated plus one custom SQL file (deny-all RLS, append-only audit triggers). Not yet run against real Supabase/Hyperdrive.
- UI: plain CSS variables (tokens contrast-checked at 4.5:1 for all text/background pairs, both themes), no Tailwind/shadcn yet; web fonts not loaded (system fallback). Banned UI words live in docs/banned-words.txt (not yet enforced).

## Phase 2 notes
- `packages/core/src/methodology`: normalize/findQuote (offsets map back to original page text, min 15 chars, case-sensitive, no de-hyphenation), page-boundary chunking with 1-page overlap, needsOcr (>50% sparse pages), dedupe key (SHA-256 of versionId + normalized text), merge (prefers verified copy), `extractMethodology` pipeline, and an evaluation scorer. 10 tests pass using a fake extractor. Not yet run against a real PDF or Gemini.
- DB: methodology, version, requirement, page, chunk, job, task, ai_run and ai_budget tables added with deny-all RLS. Requirement review columns, dedupe unique index and job-task idempotency key are in place.
- Not built yet: upload route + queue task wiring, browser PDF.js text extraction (free plan), job tray, requirement review screen and PDF pane, eval run in CI, AI budget check.

## Phase 3 notes
- DB: evidence items + versions (one current per item, enforced by a partial unique index), per-project applicability (no row = undecided), requirement-evidence links (AI suggestions pending until a person decides; dedupe on quote hash), findings with requirement join table and dedupe key. `projects.methodology_version_id` added; a project may only use a public methodology or its own org's.
- Decision: a Reviewer can accept/reject link suggestions but cannot create projects, evidence, applicability decisions or findings.
- Decision: only links on the CURRENT evidence version count toward coverage; replacing a file means re-linking.
- Candidate search is Postgres full-text (OR of requirement title/category/expected-evidence words). Matcher quotes are verified like requirement quotes; unmatched quotes are kept flagged, invented chunk ids dropped.
- Not built: evidence upload and download routes (need R2), parse/chunk task wiring for evidence, the matching job, the link review screen and PDF pane, project pages.

## Phase 4 notes
- CSV: own RFC 4180 parser (no dependency), 100,000 row cap. Only YYYY-MM-DD and YYYY-MM periods are read; other formats (e.g. 03/04/2025) become null and are flagged rather than guessed. Values are plain decimals.
- Detectors (rule, v1): missing_values, duplicate_periods, missing_periods (needs dataset frequency), threshold_breach (needs min/max). Each returns one aggregated finding per dataset citing its rows via finding_observations; dedupe keys make re-runs idempotent. Threshold limits are part of the key, so changing limits raises a new finding.
- Cross-document date mismatch: the model extracts dated facts, quotes are verified on the page, a rule compares them. Origin is recorded as AI since a wrong extraction would raise a wrong finding; both quotes are in the explanation. Facts are not persisted yet.
- Lifecycle: open -> resolved/dismissed and back to open; dismissing needs a reason; finding_reviews is append-only (trigger). Decision: any member including a Reviewer may review findings and raise manual findings; only owner/member may import datasets or run detectors.
- Chart: SVG with diamond markers for flagged points plus a table alternative. Dashboard shows labelled SAMPLE data only; replace when projects exist.
- Not built: CSV upload route and column-mapping screen (need R2/auth), the job that runs detectors, finding list/detail screens, persistence for date facts.

## Phase 5 notes
- Summary/dashboard: db returns plain inputs (`summaryInputs`, `dashboardRows`), core `buildSummary` shapes them. Counts first, open findings by severity, and unreviewed AI (pending requirements + pending links + open AI findings) are always shown. Recent activity is audit events about the project's own records. Dashboard is N+1 queries per project; fine for a few projects.
- Provenance graph: `provenanceGraph` builds nodes/edges from joins only (project, version, requirements, evidence versions, findings, decisions). Collapsed by category by default; category filter; left-to-right column layout; list alternative generated from the same graph. DEVIATION from the plan: drawn as plain SVG, not `@xyflow/react`. Add xyflow when pan/zoom/drag is needed.
- Report: print-styled static HTML (all dynamic values escaped, wording tested against the banned-words list) and a requirements CSV with spreadsheet formula-injection guarding. Reports are generated on demand; the `reports` table is not created (nothing to store yet).
- Gallery at /design uses SAMPLE data.
- Not built: API routes serving report/CSV/graph (need auth + Hyperdrive), real project/dashboard pages, graph expand/filter controls, the Playwright journey (needs the app wired end to end; blueprint section 14 is not in the audit doc).

## Phase 6 notes
- Demo: org flag `is_demo` makes `resolveContext` return `readOnly`, which every write path refuses. Seed is synthetic, idempotent, flips the flag last, fixed owner id. `markDemo` lives in db so the seed never mixes drizzle copies (pnpm installs variants per peer set; their types are not interchangeable, hence casts at driver call sites).
- Security: atomic AI budget (single upsert with a WHERE guard; tested with 12 concurrent reservations), upload validation by signature with delete-on-failure, `errorResponse` (known errors fixed codes, unknown logged with request id), security headers via next.config, rate-limit helper that fails closed in production, `roles.sql` (runtime role, anon/authenticated denied, append-only grants) tested on PGlite.
- Spike routes gated by `SPIKE_TOKEN` (404 otherwise) and the live Worker redeployed with a random, undisclosed token. The deploy had to drop the R2 binding temporarily because R2 is not enabled; the committed config keeps it. Redeploy after enabling R2.
- Dependencies: audit clean after updating vite and overriding ws, fflate and the esbuild under drizzle-kit's loader. Licence review in docs/licensing.md.
- Open: project LICENSE choice, name availability check, CSP nonces, rate-limit binding, real auth.
