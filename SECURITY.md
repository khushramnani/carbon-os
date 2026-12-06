# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting: **Security tab > Report a vulnerability** on this repository.

Include what you found, how to reproduce it, and the impact. You will get an acknowledgement; this is a small project, so there is no guaranteed response time.

## Scope

In scope: authentication and organization isolation, the database role and RLS setup, upload handling, AI budget bypass, injection, information leaks in errors.

Out of scope: findings that need a compromised owner account, and the synthetic demo data.

## What is in place

- Organization-scoped repositories, deny-all RLS, a restricted runtime database role (`packages/db/roles.sql`), append-only audit tables.
- Upload content checked by signature, not by name or declared type; files that fail are deleted.
- Per-organization AI token budget reserved atomically before every model call.
- Errors return a generic body with a request id; details stay in server logs.
- CSP, HSTS, frame and sniffing protections on all responses.
- Spike routes are closed unless a secret token is set.

Known limits: CSP still allows inline scripts; rate limiting needs its binding configured in production; spike routes exist until the real upload flow replaces them.
