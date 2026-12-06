# Deployment guide

Target: Cloudflare Workers (web + processor), Cloudflare Queues and R2, Supabase Postgres, Gemini for extraction.

## Accounts and secrets you need

| Item | Where it goes |
| --- | --- |
| Cloudflare account (free plan works) with R2 enabled | `cf auth login` |
| Supabase project (Postgres) | `MIGRATION_DATABASE_URL` (owner) for migrations; app role URL for the Worker |
| Gemini API key | Worker secret. Check the data-use terms of your tier before sending client documents |
| Methodology PDF | Local file in `local/` (git-ignored). Never committed |

Never commit `.dev.vars`, `.env*` or keys. They are git-ignored; CI runs a secret-pattern check by hand before releases (see below).

## 1. Database

1. Create the Supabase project.
2. Run migrations as the owner role: `packages/db/migrations/*.sql` (drizzle `migrate`).
3. Run `packages/db/roles.sql` as the owner, then set the app role password: `ALTER ROLE carbonos_app PASSWORD '...'`. Re-run `roles.sql` after any migration that adds tables (it is idempotent).
4. Point the Worker at the `carbonos_app` connection string. Do not give the Worker the owner credentials.
5. Optional demo: `MIGRATION_DATABASE_URL=... pnpm --filter @carbonos/demo seed`.

`roles.sql` removes all access to schema `app` for Supabase's `anon` and `authenticated` roles, so the Supabase Data API cannot reach these tables. This is tested in `demo/src/roles.test.ts`.

## 2. Cloudflare

```
cd apps/web
npx cf r2 bucket create carbonos-files          # needs R2 enabled on the account
npx cf queues create carbonos-jobs
npx cf queues create carbonos-jobs-dlq
pnpm run deploy:vinext                          # web Worker "carbon-os"
cd ../../workers/processor && npx wrangler deploy
```

Build, then deploy with secrets: `pnpm run build:vinext && npx cf deploy --secrets-file <file>`. The `vinext-cloudflare deploy` wrapper does not pass `--secrets-file` through.

### Spike routes

`/api/jobs` and `/api/files` are spike routes without user auth. They answer 404 unless the `SPIKE_TOKEN` secret (16+ characters) is set and sent in `x-spike-token`. The config declares it as a required secret, so a deploy must supply a value. Use a random one you never hand out. **Remove these routes when the real upload and job flow lands.**

### Rate limiting

`apps/web/lib/rate.ts` expects a Workers rate-limit binding and **fails closed** when `APP_ENV=production` and no binding exists. Add the binding before wiring real routes.

## 3. Checks before a release

- `pnpm audit` returns no findings (overrides in the root `package.json` pin patched transitive versions).
- `pnpm licenses list` shows nothing you cannot ship (see [licensing.md](licensing.md)).
- `git grep -nI -E "AIza|sb_secret_|PRIVATE KEY"` returns nothing.
- Live checks: unauthenticated `POST /api/jobs` returns 404; response headers include CSP and HSTS.

## Known gaps

- Hyperdrive and Supabase JWKS verification from a Worker are not yet exercised.
- Free-plan Workers CPU limits are untested against large PDFs, which is why PDF text is extracted in the browser.
