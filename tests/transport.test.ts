import { describe, expect, test, vi } from "vitest";

import { HfDbError } from "../src/errors.js";
import { HttpTransport } from "../src/transport.js";

describe("HttpTransport", () => {
  test("sends JSON requests with configured headers and timeout signal", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const transport = new HttpTransport({
      baseUrl: "https://db.example/",
      headers: { Authorization: "Bearer token" },
      timeoutMs: 1234,
      fetch,
    });

    await transport.request("/query", {
      method: "POST",
      body: { database: "blog_app", sql: "SELECT 1" },
    });

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://db.example/query");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      authorization: "Bearer token",
      "content-type": "application/json",
    });
    expect(init?.body).toBe(JSON.stringify({ database: "blog_app", sql: "SELECT 1" }));
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test("throws a structured error for non-2xx responses", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Database not found." }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );
    const transport = new HttpTransport({ baseUrl: "https://db.example", fetch });

    await expect(transport.request("/query")).rejects.toMatchObject({
      name: "HfDbError",
      status: 404,
      detail: "Database not found.",
    } satisfies Partial<HfDbError>);
  });
});
