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
