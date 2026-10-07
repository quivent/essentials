# Report for `shortener.ess`

Lowered blind from `INTERPRETER.md` and `shortener.ess` alone. `tsc --noEmit` is clean; `npm test` (node --test) runs 22 tests, all passing. Checked by hand with curl: create (201), redirect (302, twice), stats (`hits: 2`, unchanged by reading stats), unknown code (404), ftp url (400).

**Decisions**
- `? storage`: in-memory map. Simplest option, stays within `use hono, zod`, and Node's single thread makes `hits += 1` with no `await` between read and write atomic. Links are lost on restart.
- Test runner: `node --test`; Node 22 runs TypeScript directly, so no tsx or vitest.
- Server bridge: `@hono/node-server` is not in `use`, so `src/server.ts` is a small `node:http` → `app.fetch` bridge. Port from `PORT`, default 3000.
- Errors: `BadRequest`, `NotFound`, `Conflict` are `Error` subclasses mapped to 400/404/503 in one place (`app.onError`); anything else is 500. Bodies are `{error: message}`.
- Codes: `crypto.randomInt` over the 62 allowed characters (no modulo bias).
- `shorten` takes `ttlMs`; the handler converts `ttl_seconds`.
- Times are `Date`, sent as ISO strings; absent `expires` is `null`.
- `createShortener(clock?, makeCode?)` injects the clock (as the source asks) and a code generator so the collision path is testable.
- Bad JSON, missing url, or non-integer / non-positive `ttl_seconds` give 400. The url itself is validated in `shorten`: `new URL()` must parse and the protocol must be `http:` or `https:`.
- Stats for a missing or expired code give 404.
- A link is expired when `expires < now` (strictly).
- `{origin}` is the incoming request's origin.

**Deviations**
- "retry on collision, up to 5 times" is 5 attempts in total, not 1 + 5 retries.

**Conflicts**
- none

## Interpreter feedback
1. `use hono, zod` excludes better-sqlite3, yet `? storage` offers it. Does a `?` option extend `use`?
2. `target … · hono` on Node needs `@hono/node-server` in practice. Does a framework imply its adapter?
3. Does `use` constrain dev dependencies?
4. The body of a `test` block (prose steps, inner `!`, trailing `~`) is never described.
5. `!` appears as a field modifier (`!unique`), inside a type (`int ! > 0`), and as a trailing clause; only the last is documented. `int ! > 0` was hardest to read.
6. `term code` mixes three markers (`random ! unguessable ~ crypto random`); which part is the definition?
7. `code` is a term, a field name and a parameter at once.
8. `{origin}` is undefined: request origin or configured base URL.
9. `duration` has no unit, next to `ttl_seconds` and `1s`.
10. Unspecified: stats for missing/expired codes, absent `expires`, time format, error bodies.
11. "retry up to 5 times": 5 or 6 attempts?
12. "before now" leaves the expiry boundary implicit.
13. `! increment hits atomically` holds by construction in single-threaded Node and is hard to test meaningfully.
14. A `#` note carries a real requirement (error mapping in one place, with the status table).
15. No reporting guidance for `style`.
16. "One fenced block per file" doesn't fit writing files to disk.
17. Routes the source doesn't mention are implicit (`GET /links` falls into `/{code}`).
