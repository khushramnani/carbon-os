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
