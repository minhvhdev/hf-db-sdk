# HF DB SDK Design

## Goal

Build a zero-runtime-dependency TypeScript SDK for applications that access
`hf-db-service` through its HTTP API.

## Scope

The public client supports:

- `health()`
- `ensureDatabase()`
- `query<T>()`
- `typedQuery()` with an application-provided row parser
- `transaction()`
- `runBackup()`
- `migrate()`

Destructive database, backup deletion, restore, table browser, and AI APIs are
outside SDK v1.

## Runtime And Distribution

- Node.js 20 or newer
- ESM-only
- Native `fetch` and `AbortSignal.timeout`
- No runtime dependencies
- Installed directly from a private GitHub repository
- TypeScript, Vitest, and ESLint are development dependencies only

## Architecture

`HfDbClient` is the only stateful public API. It owns application database
configuration and delegates HTTP behavior to an internal transport. The
transport combines custom headers, applies a request timeout, parses JSON, and
throws a structured `HfDbError` for every non-2xx response.

Migration behavior lives in a focused internal module invoked by the client.
It creates `_hf_db_sdk_migrations`, compares migration versions and checksums,
backs up before applying pending migrations, and applies each migration plus
its version record in one HTTP transaction.

## Type Safety

`query<T>()` supplies compile-time typing only. `typedQuery()` accepts a parser
function and parses every returned row, providing runtime validation without
depending on a validation library. Applications may pass Zod's `.parse`,
Valibot, or a handwritten parser.

## Safety

- Every SQL request includes the configured application database.
- Database names must match `^[a-z0-9_]{1,63}$`.
- Dynamic values use named SQL parameters.
- Write operations are never retried automatically.
- `migrate()` checks health and ensures the database exists.
- A backup runs once before any pending migrations are applied.
- Duplicate migration versions and changed checksums fail before execution.

## Testing

Vitest tests use an injected fetch implementation to validate request shapes,
timeouts, errors, typed row parsing, database creation, backup behavior, and
migration ordering without network access.
