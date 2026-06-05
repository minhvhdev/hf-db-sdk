export class HfDbError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly body: unknown;

  constructor(status: number, detail: string, body: unknown) {
    super(`HF DB request failed (${status}): ${detail}`);
    this.name = "HfDbError";
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
}
