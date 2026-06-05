import { describe, expect, test, vi } from "vitest";

import { createDbClient, defineMigration } from "../src/index.js";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createFetch(applied: Array<{ version: string; checksum: string }> = []) {
  return vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      jsonResponse({ status: "ok", db: "connected", timestamp: "2026-06-05T00:00:00Z" }),
    )
    .mockResolvedValueOnce(
      jsonResponse({ ok: true, databases: [{ name: "blog_app", size: "8 MB" }] }),
    )
    .mockResolvedValueOnce(
      jsonResponse({ ok: true, database: "blog_app", rowcount: 0, message: "ok" }),
    )
    .mockResolvedValueOnce(
      jsonResponse({ ok: true, database: "blog_app", rows: applied, rowcount: applied.length }),
    );
}

describe("migrations", () => {
  test("returns without backup when every migration is already applied", async () => {
    const migration = defineMigration({
      version: "001_users",
      statements: ["CREATE TABLE users (id bigint PRIMARY KEY)"],
    });
    const fetch = createFetch([{ version: migration.version, checksum: migration.checksum }]);
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    const report = await client.migrate([migration]);

    expect(report).toEqual({ applied: [], skipped: ["001_users"], backup: null });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  test("backs up once then applies pending migrations in order", async () => {
    const fetch = createFetch()
      .mockResolvedValueOnce(
        jsonResponse({ ok: true, message: "Backup completed.", output: "backup-1.sql.gz" }),
      )
      .mockImplementation(() =>
        Promise.resolve(
          jsonResponse({ ok: true, database: "blog_app", rowcount: 1, message: "ok" }),
        ),
      );
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });
    const migrations = [
      defineMigration({ version: "001_users", statements: ["CREATE TABLE users (id bigint)"] }),
      defineMigration({ version: "002_email", statements: ["ALTER TABLE users ADD email text"] }),
    ];

    const report = await client.migrate(migrations);

    expect(report.applied).toEqual(["001_users", "002_email"]);
    expect(report.backup?.output).toBe("backup-1.sql.gz");
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://db.example/health",
      "https://db.example/databases",
      "https://db.example/transaction",
      "https://db.example/query",
      "https://db.example/backups/run",
      "https://db.example/transaction",
      "https://db.example/transaction",
    ]);
    const firstMigration = JSON.parse(fetch.mock.calls[5]![1]!.body as string);
    expect(firstMigration.statements.at(-1)).toMatchObject({
      sql: expect.stringContaining("INSERT INTO _hf_db_sdk_migrations"),
      params: { version: "001_users", checksum: migrations[0]!.checksum },
    });
  });

  test("rejects duplicate migration versions before making requests", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    await expect(
      client.migrate([
        defineMigration({ version: "001", statements: ["SELECT 1"] }),
        defineMigration({ version: "001", statements: ["SELECT 2"] }),
      ]),
    ).rejects.toThrow('Duplicate migration version "001"');
    expect(fetch).not.toHaveBeenCalled();
  });

  test("rejects a migration changed after it was defined", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const migration = defineMigration({ version: "001", statements: ["SELECT 1"] });
    migration.statements.push("SELECT 2");
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    await expect(client.migrate([migration])).rejects.toThrow(
      'Migration "001" changed after defineMigration()',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  test("rejects changed migrations before backup or execution", async () => {
    const migration = defineMigration({ version: "001", statements: ["SELECT 1"] });
    const fetch = createFetch([{ version: "001", checksum: "different-checksum" }]);
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    await expect(client.migrate([migration])).rejects.toThrow(
      'Applied migration "001" has a different checksum',
    );
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
