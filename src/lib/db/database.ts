import Database from "better-sqlite3";
import { LATEST_SCHEMA_VERSION, type Migration, migrations as allMigrations } from "./migrations";

/**
 * Opening the SQLite database and applying migrations. Shared by the site
 * (src/lib/db/app-database.ts) and the command-line tools (scripts/db.ts),
 * so it uses relative imports only and nothing Next.js-specific.
 */
export type DB = Database.Database;

export function openDatabase(path: string, options: { create?: boolean } = {}): DB {
  const db = new Database(path, { fileMustExist: !options.create });
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  return db;
}

/** The highest migration applied, or 0 for an empty database. */
export function schemaVersion(db: DB): number {
  const table = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get();
  if (!table) return 0;
  const row = db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get() as { version: number | null };
  return row.version ?? 0;
}

/** Applies every pending migration, each in its own transaction. Returns those applied. */
export function migrate(db: DB, migrations: Migration[] = allMigrations, now: () => Date = () => new Date()): Migration[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`);
  const current = schemaVersion(db);
  const pending = migrations.filter((m) => m.version > current).sort((a, b) => a.version - b.version);
  const record = db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)");
  for (const migration of pending) {
    db.transaction(() => {
      db.exec(migration.sql);
      record.run(migration.version, migration.name, now().toISOString());
    })();
  }
  return pending;
}

/** Refuses a database whose schema is older than this code expects. */
export function assertMigrated(db: DB): void {
  const version = schemaVersion(db);
  if (version < LATEST_SCHEMA_VERSION) {
    throw new Error(
      `The database schema is at version ${version}; this code needs ${LATEST_SCHEMA_VERSION}. Run npm run db:migrate.`,
    );
  }
}
