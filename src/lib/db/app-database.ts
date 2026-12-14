import "server-only";
import { getEnv } from "@/config/env";
import { type DB, assertMigrated, openDatabase } from "./database";

/**
 * The site's connection to the database at DATABASE_PATH (one per server
 * process). It never creates the file or runs migrations: those are
 * deliberate steps (npm run db:migrate, run by the deploy script).
 *
 * Read-only for now (`query_only`): nothing on the site writes yet. The admin
 * stage will open a separate writable path with its own safeguards.
 */
let connection: DB | undefined;

export function getAppDatabase(): DB {
  if (connection) return connection;
  const path = getEnv().DATABASE_PATH;
  if (!path) throw new Error("DATABASE_PATH is not set");
  const db = openDatabase(path);
  try {
    assertMigrated(db);
    db.pragma("query_only = ON");
  } catch (error) {
    db.close();
    throw error;
  }
  connection = db;
  return db;
}
