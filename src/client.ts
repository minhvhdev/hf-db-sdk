import { HttpTransport } from "./transport.js";
import { runMigrations } from "./migrations.js";
import type {
  BackupResponse,
  ClientOptions,
  EnsureDatabaseResult,
  HealthResponse,
  Migration,
  MigrationReport,
  QueryParams,
  QueryResponse,
  Statement,
} from "./types.js";

const DATABASE_NAME = /^[a-z0-9_]{1,63}$/;

interface DatabaseListResponse {
  ok: boolean;
  databases: Array<{ name: string; size?: string }>;
}

export class HfDbClient {
  readonly database: string;
  private readonly transport: HttpTransport;

  constructor(options: ClientOptions) {
    if (!DATABASE_NAME.test(options.database)) {
      throw new TypeError(
        `Invalid database name "${options.database}". Expected ${DATABASE_NAME.source}.`,
      );
    }
    this.database = options.database;
    this.transport = new HttpTransport(options);
  }

  health(): Promise<HealthResponse> {
    return this.transport.request("/health");
  }

  async ensureDatabase(): Promise<EnsureDatabaseResult> {
    const result = await this.transport.request<DatabaseListResponse>("/databases");
    if (result.databases.some((database) => database.name === this.database)) {
      return { created: false };
    }

    await this.transport.request("/databases", {
      method: "POST",
      body: { name: this.database },
    });
    return { created: true };
  }

  query<T = Record<string, unknown>>(
    sql: string,
    params?: QueryParams,
  ): Promise<QueryResponse<T>> {
    return this.transport.request("/query", {
      method: "POST",
      body: { database: this.database, sql, params },
    });
  }

  async typedQuery<T>(
    parse: (row: Record<string, unknown>) => T,
    sql: string,
    params?: QueryParams,
  ): Promise<T[]> {
    const result = await this.query(sql, params);
    return (result.rows ?? []).map(parse);
  }

  transaction(statements: Statement[]): Promise<QueryResponse> {
    return this.transport.request("/transaction", {
      method: "POST",
      body: { database: this.database, statements },
    });
  }

  runBackup(): Promise<BackupResponse> {
    return this.transport.request("/backups/run", { method: "POST" });
  }

  migrate(migrations: Migration[]): Promise<MigrationReport> {
    return runMigrations(this, migrations);
  }
}

export function createDbClient(options: ClientOptions): HfDbClient {
  return new HfDbClient(options);
}
