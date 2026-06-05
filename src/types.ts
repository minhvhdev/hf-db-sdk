export type QueryParams = Record<string, unknown>;

export type Statement =
  | string
  | {
      sql: string;
      params?: QueryParams;
    };

export type Fetch = typeof globalThis.fetch;

export interface TransportOptions {
  baseUrl: string;
  headers?: HeadersInit;
  timeoutMs?: number;
  fetch?: Fetch;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: HeadersInit;
}

export interface ClientOptions extends TransportOptions {
  database: string;
}

export interface HealthResponse {
  status: "ok" | "degraded" | string;
  db: string;
  timestamp: string;
}

export interface QueryResponse<T = Record<string, unknown>> {
  ok: boolean;
  database: string;
  rows?: T[];
  rowcount?: number;
  message?: string;
}

export interface BackupResponse {
  ok: boolean;
  message: string;
  output: string;
}

export interface EnsureDatabaseResult {
  created: boolean;
}

export interface MigrationInput {
  version: string;
  statements: Statement[];
}

export interface Migration extends MigrationInput {
  checksum: string;
}

export interface MigrationReport {
  applied: string[];
  skipped: string[];
  backup: BackupResponse | null;
}
