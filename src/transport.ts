import { HfDbError } from "./errors.js";
import type { RequestOptions, TransportOptions } from "./types.js";

function responseDetail(body: unknown, fallback: string): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "detail" in body &&
    typeof body.detail === "string"
  ) {
    return body.detail;
  }
  return fallback;
}

export class HttpTransport {
  private readonly baseUrl: string;
  private readonly headers: Headers;
  private readonly timeoutMs: number;
  private readonly fetch: typeof globalThis.fetch;

  constructor(options: TransportOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.headers = new Headers(options.headers);
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers = new Headers(this.headers);
    const hasBody = options.body !== undefined;
    if (hasBody) {
      headers.set("Content-Type", "application/json");
    }
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));

    const init: RequestInit = {
      method: options.method ?? "GET",
      headers: Object.fromEntries(headers.entries()),
      signal: AbortSignal.timeout(this.timeoutMs),
    };
    if (hasBody) {
      init.body = JSON.stringify(options.body);
    }

    const response = await this.fetch(`${this.baseUrl}${path}`, init);

    const contentType = response.headers.get("content-type") ?? "";
    const body: unknown = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      throw new HfDbError(response.status, responseDetail(body, response.statusText), body);
    }

    return body as T;
  }
}
