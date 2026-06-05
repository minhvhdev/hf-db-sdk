import { createHash } from "node:crypto";

import type { HfDbClient } from "./client.js";
import type { Migration, MigrationInput, MigrationReport } from "./types.js";

const CREATE_MIGRATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS _hf_db_sdk_migrations (
  version text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
)`.trim();

const READ_MIGRATIONS = `
SELECT version, checksum
FROM _hf_db_sdk_migrations
ORDER BY applied_at, version
`.trim();

const RECORD_MIGRATION = `
INSERT INTO _hf_db_sdk_migrations (version, checksum)
VALUES (:version, :checksum)
`.trim();

function migrationChecksum(input: MigrationInput): string {
  return createHash("sha256").update(JSON.stringify(input.statements)).digest("hex");
}

export function defineMigration(input: MigrationInput): Migration {
  if (!input.version.trim()) {
    throw new TypeError("Migration version cannot be empty.");
  }
  if (input.statements.length === 0) {
    throw new TypeError(`Migration "${input.version}" must contain at least one statement.`);
  }
  return {
    version: input.version,
    statements: input.statements,
    checksum: migrationChecksum(input),
  };
}

function assertUniqueVersions(migrations: Migration[]): void {
  const versions = new Set<string>();
  for (const migration of migrations) {
    if (migrationChecksum(migration) !== migration.checksum) {
      throw new Error(`Migration "${migration.version}" changed after defineMigration().`);
    }
    if (versions.has(migration.version)) {
      throw new Error(`Duplicate migration version "${migration.version}".`);
    }
    versions.add(migration.version);
  }
}

export async function runMigrations(
  client: HfDbClient,
  migrations: Migration[],
): Promise<MigrationReport> {
  assertUniqueVersions(migrations);

  const health = await client.health();
  if (health.status !== "ok") {
    throw new Error(`HF DB service is not healthy: ${health.status}.`);
  }

  await client.ensureDatabase();
  await client.transaction([CREATE_MIGRATIONS_TABLE]);
  const appliedResult = await client.query<{ version: string; checksum: string }>(READ_MIGRATIONS);
  const applied = new Map((appliedResult.rows ?? []).map((row) => [row.version, row.checksum]));

  for (const migration of migrations) {
    const checksum = applied.get(migration.version);
    if (checksum !== undefined && checksum !== migration.checksum) {
      throw new Error(`Applied migration "${migration.version}" has a different checksum.`);
    }
  }

  const pending = migrations.filter((migration) => !applied.has(migration.version));
  const skipped = migrations
    .filter((migration) => applied.has(migration.version))
    .map((migration) => migration.version);
  if (pending.length === 0) {
    return { applied: [], skipped, backup: null };
  }

  const backup = await client.runBackup();
  const appliedVersions: string[] = [];
  for (const migration of pending) {
    await client.transaction([
      ...migration.statements,
      {
        sql: RECORD_MIGRATION,
        params: { version: migration.version, checksum: migration.checksum },
      },
    ]);
    appliedVersions.push(migration.version);
  }

  return { applied: appliedVersions, skipped, backup };
}
