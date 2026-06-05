# hf-db-sdk

Zero-runtime-dependency TypeScript SDK for applications using
[`hf-db-service`](https://huggingface.co/spaces/minhvhdev/db-service).

The SDK communicates through the service HTTP API. It does not connect directly
to PostgreSQL and does not require Prisma, Drizzle, Zod, or another runtime
dependency.

## Requirements

- Node.js 20 or newer
- An accessible `hf-db-service` deployment
- One PostgreSQL database name per application, matching `^[a-z0-9_]{1,63}$`

## Install From GitHub

```bash
npm install github:minhvhdev/hf-db-sdk
```

For a private repository, configure GitHub authentication for npm/Git first.

## Create A Client

```ts
import { createDbClient } from "@minhvhdev/hf-db-sdk";

const db = createDbClient({
  baseUrl: process.env.HF_DB_BASE_URL!,
  database: "blog_app",
  headers: {
    Authorization: `Bearer ${process.env.HF_TOKEN}`,
  },
  timeoutMs: 30_000,
});

await db.ensureDatabase();
```

The SDK never supplies a default database. Every SQL request automatically uses
the database configured on the client.

## Query

Always use named parameters for dynamic values:

```ts
const result = await db.query<{ id: number; email: string }>(
  "SELECT id, email FROM users WHERE id = :id",
  { id: 1 },
);

console.log(result.rows ?? []);
```

The generic on `query<T>()` provides compile-time typing only. It does not
validate server data.

## Runtime Type Safety

Use `typedQuery()` with any row parser:

```ts
interface User {
  id: number;
  email: string;
}

function parseUser(row: Record<string, unknown>): User {
  if (typeof row.id !== "number" || typeof row.email !== "string") {
    throw new TypeError("Invalid user row");
  }
  return { id: row.id, email: row.email };
}

const users = await db.typedQuery(parseUser, "SELECT id, email FROM users");
```

Validation libraries remain optional:

```ts
const users = await db.typedQuery(
  (row) => UserSchema.parse(row),
  "SELECT id, email FROM users",
);
```

## Transactions

All statements are sent to `/transaction` and execute atomically:

```ts
await db.transaction([
  "CREATE TABLE IF NOT EXISTS users (id bigserial PRIMARY KEY, email text NOT NULL)",
  {
    sql: "INSERT INTO users (email) VALUES (:email)",
    params: { email: "user@example.com" },
  },
]);
```

## Migrations

Keep application-specific migrations inside each application:

```ts
import { defineMigration } from "@minhvhdev/hf-db-sdk";

const migrations = [
  defineMigration({
    version: "001_create_users",
    statements: [
      `CREATE TABLE users (
        id bigserial PRIMARY KEY,
        email text NOT NULL UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  }),
  defineMigration({
    version: "002_add_user_status",
    statements: [
      "ALTER TABLE users ADD COLUMN status text NOT NULL DEFAULT 'active'",
    ],
  }),
];

const report = await db.migrate(migrations);
console.log(report);
```

`migrate()`:

1. Checks service health.
2. Ensures the application database exists.
3. Creates `_hf_db_sdk_migrations` when needed.
4. Detects duplicate versions and modified applied migrations.
5. Creates one backup if pending migrations exist.
6. Applies each pending migration and its version record atomically.

Do not modify a migration after it has been applied. Create a new migration
instead.

## Errors

Every non-2xx response throws `HfDbError`:

```ts
import { HfDbError } from "@minhvhdev/hf-db-sdk";

try {
  await db.query("SELECT * FROM missing_table");
} catch (error) {
  if (error instanceof HfDbError) {
    console.error(error.status, error.detail, error.body);
  }
}
```

Write and destructive operations are never retried automatically.

## Development

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
```
