# Contributing

Thanks for helping. Short version: small changes, with a test, that keep the honesty rules intact.

## Setup

Node 22+ and pnpm. `NODE_OPTIONS=--experimental-strip-types` is needed for `.ts` configs and tests.

```
pnpm install
pnpm lint && pnpm typecheck && pnpm test
```

CI runs the same plus `cf workers types`.

## Rules that are not negotiable

- **No methodology text in the repo**, not in code, tests, fixtures or docs. See `docs/licensing.md`.
- **No overclaiming.** Do not add words from `docs/banned-words.txt` (verified, compliant, valid, certified, approved, guaranteed) to product text. A test enforces this.
- **AI output stays unreviewed** until a human accepts it, and every quote is verified against the source.
- **Writes go through org-scoped repositories** that check role and the read-only demo flag. Do not query tables directly from routes.
- **Errors**: throw `ValidationError` only with messages meant for users; everything else is logged and hidden by `errorResponse`.

## Database changes

Edit `packages/db/src/schema.ts`, run `pnpm --filter @carbonos/db generate`, and keep the generated SQL free of a BOM. Add a test on the in-process Postgres. If you add a table, `roles.sql` already covers it; re-run it on deployed databases.

## Pull requests

Describe the change and how you tested it. Keep commits focused.

By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
