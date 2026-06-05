import { describe, expect, test, vi } from "vitest";

import { createDbClient } from "../src/index.js";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("HfDbClient", () => {
  test("rejects invalid application database names", () => {
    expect(() =>
      createDbClient({ baseUrl: "https://db.example", database: "Blog-App" }),
    ).toThrow("Invalid database name");
  });

  test("ensures a missing database and leaves an existing database unchanged", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(jsonResponse({ ok: true, databases: [] }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, database: "blog_app" }))
      .mockResolvedValueOnce(
        jsonResponse({ ok: true, databases: [{ name: "blog_app", size: "8 MB" }] }),
      );
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    expect(await client.ensureDatabase()).toEqual({ created: true });
    expect(await client.ensureDatabase()).toEqual({ created: false });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test("includes the configured database in queries and transactions", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ ok: true, database: "blog_app", rows: [{ id: 1 }], rowcount: 1 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ ok: true, database: "blog_app", rowcount: 1, message: "ok" }),
      );
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    const query = await client.query<{ id: number }>("SELECT id FROM users WHERE id = :id", {
      id: 1,
    });
    await client.transaction([{ sql: "DELETE FROM users WHERE id = :id", params: { id: 1 } }]);

    expect(query.rows).toEqual([{ id: 1 }]);
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toMatchObject({
      database: "blog_app",
      params: { id: 1 },
    });
    expect(JSON.parse(fetch.mock.calls[1]![1]!.body as string)).toMatchObject({
      database: "blog_app",
      statements: [{ sql: "DELETE FROM users WHERE id = :id", params: { id: 1 } }],
    });
  });

  test("parses every typed query row with the application parser", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      jsonResponse({
        ok: true,
        database: "blog_app",
        rows: [{ id: "1" }, { id: "2" }],
        rowcount: 2,
      }),
    );
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    const rows = await client.typedQuery(
      (row) => ({ id: Number(row.id) }),
      "SELECT id FROM users",
    );

    expect(rows).toEqual([{ id: 1 }, { id: 2 }]);
  });

  test("exposes health and backup operations", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ status: "ok", db: "connected", timestamp: "2026-06-05T00:00:00Z" }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true, message: "Backup completed.", output: "file" }));
    const client = createDbClient({
      baseUrl: "https://db.example",
      database: "blog_app",
      fetch,
    });

    expect((await client.health()).status).toBe("ok");
    expect((await client.runBackup()).message).toBe("Backup completed.");
  });
});
