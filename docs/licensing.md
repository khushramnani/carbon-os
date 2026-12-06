# Licensing review

Reviewed 2026-12-06 with `pnpm licenses list`. This is an engineering check, not legal advice.

## Project licence

**None chosen yet.** Without a licence file, all rights are reserved. Pick one (MIT, Apache-2.0, AGPL-3.0 and others are common) before inviting contributors.

## Dependencies

| Licence | Count | Notes |
| --- | --- | --- |
| MIT, ISC, BSD-2/3, Apache-2.0, MIT OR Apache-2.0 | 253 | Permissive |
| MPL-2.0 | 5 | `@resvg/resvg-wasm`, `@vercel/og`, `lightningcss`, `satori`. File-level copyleft; fine when used unmodified |
| CC-BY-4.0 | 1 | `caniuse-lite` (data, attribution) |
| BlueOak-1.0.0, CC0-1.0 | 2 | Permissive |
| Apache-2.0 AND LGPL-3.0-or-later | 1 | `@img/sharp-win32-x64`, a platform binary pulled in by the framework's image tooling. Dynamically linked libvips; fine for server use. Re-check if you ever bundle or redistribute it |

No GPL or AGPL dependency was found.

## Methodology text

This repository contains **no text from any carbon methodology**. Methodologies are usually published under their owner's terms, which may forbid redistribution or derived datasets.

- Operators supply their own PDF locally (`local/` is git-ignored).
- The demo data is invented. Its requirement wording is original and not modelled on any published standard.
- The evaluation set must also be built from material you have the right to use. Do not commit methodology excerpts.

## Name

"CarbonOS" has not been checked for trademark, package-scope, GitHub-organization or domain conflicts. Check before a public launch.
