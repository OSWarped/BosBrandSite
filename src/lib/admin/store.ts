import { createHash, randomBytes } from "node:crypto";
import type { DB } from "../db/database";
import { hashPassword } from "./password";

/**
 * Admin accounts, sessions and sign-in attempts in the database. Relative
 * imports only: the command-line tool (scripts/db.ts) uses this too.
 */
export const SESSION_HOURS = 12;
/** Sign-in throttling: this many failures within the window blocks further tries. */
export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MINUTES = 15;

export type AdminUser = { id: number; username: string; passwordHash: string; disabled: boolean };

const USERNAME = /^[a-z0-9][a-z0-9._-]{1,31}$/i;

type UserRow = { id: number; username: string; password_hash: string; disabled: number };
const toUser = (row: UserRow | undefined): AdminUser | null =>
  row ? { id: row.id, username: row.username, passwordHash: row.password_hash, disabled: row.disabled === 1 } : null;

export function findUser(db: DB, username: string): AdminUser | null {
  return toUser(db.prepare("SELECT id, username, password_hash, disabled FROM admin_users WHERE username = ?").get(username) as UserRow | undefined);
}

export function listUsers(db: DB): { username: string; disabled: boolean; createdAt: string }[] {
  return (db.prepare("SELECT username, disabled, created_at FROM admin_users ORDER BY username").all() as {
    username: string;
    disabled: number;
    created_at: string;
  }[]).map((r) => ({ username: r.username, disabled: r.disabled === 1, createdAt: r.created_at }));
}

export async function createUser(db: DB, username: string, password: string, now = new Date()): Promise<void> {
  if (!USERNAME.test(username)) throw new Error("Usernames are 2–32 letters, digits, dots, dashes or underscores.");
  if (findUser(db, username)) throw new Error(`There is already an admin called "${username}".`);
  const hash = await hashPassword(password);
  db.prepare(
    "INSERT INTO admin_users (username, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, ?)",
  ).run(username, hash, now.toISOString(), now.toISOString());
}

/** Sets a new password and signs the person out everywhere. */
export async function setPassword(db: DB, username: string, password: string, now = new Date()): Promise<void> {
  const user = findUser(db, username);
  if (!user) throw new Error(`No admin called "${username}".`);
  const hash = await hashPassword(password);
  db.transaction(() => {
    db.prepare("UPDATE admin_users SET password_hash = ?, password_changed_at = ? WHERE id = ?").run(hash, now.toISOString(), user.id);
    db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").run(user.id);
  })();
}

/** Disables (or re-enables) an account. Disabling signs it out everywhere. */
export function setDisabled(db: DB, username: string, disabled: boolean): void {
  const user = findUser(db, username);
  if (!user) throw new Error(`No admin called "${username}".`);
  db.transaction(() => {
    db.prepare("UPDATE admin_users SET disabled = ? WHERE id = ?").run(disabled ? 1 : 0, user.id);
    if (disabled) db.prepare("DELETE FROM admin_sessions WHERE user_id = ?").run(user.id);
  })();
}

// --- Sessions ------------------------------------------------------------------

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Starts a session. Returns the token for the cookie; only its hash is stored. */
export function createSession(db: DB, userId: number, now = new Date()): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000);
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now.toISOString());
  db.prepare("INSERT INTO admin_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    hashToken(token),
    userId,
    now.toISOString(),
    expiresAt.toISOString(),
  );
  return { token, expiresAt };
}

/** The signed-in admin for a cookie token, or null if missing, expired or disabled. */
export function sessionUser(db: DB, token: string | undefined, now = new Date()): { id: number; username: string } | null {
  if (!token || token.length > 100) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`,
    )
    .get(hashToken(token), now.toISOString()) as { id: number; username: string } | undefined;
  return row ?? null;
}

export function deleteSession(db: DB, token: string | undefined): void {
  if (token) db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(hashToken(token));
}

// --- Sign-in attempts ----------------------------------------------------------

/** Attempts are kept this long (for review), then pruned. */
export const ATTEMPT_RETENTION_DAYS = 30;

export function recordAttempt(db: DB, username: string, address: string, succeeded: boolean, now = new Date()): void {
  const cutoff = new Date(now.getTime() - ATTEMPT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("DELETE FROM admin_login_attempts WHERE at < ?").run(cutoff);
  db.prepare("INSERT INTO admin_login_attempts (username, address, succeeded, at) VALUES (?, ?, ?, ?)").run(
    username.slice(0, 64),
    address.slice(0, 64),
    succeeded ? 1 : 0,
    now.toISOString(),
  );
}

/** True when the username or the address has failed too often recently. */
export function isThrottled(db: DB, username: string, address: string, now = new Date()): boolean {
  const since = new Date(now.getTime() - FAILURE_WINDOW_MINUTES * 60 * 1000).toISOString();
  const { failures } = db
    .prepare(
      `SELECT MAX(
         (SELECT COUNT(*) FROM admin_login_attempts WHERE succeeded = 0 AND at > @since AND username = @username COLLATE NOCASE),
         (SELECT COUNT(*) FROM admin_login_attempts WHERE succeeded = 0 AND at > @since AND address = @address)
       ) AS failures`,
    )
    .get({ since, username, address }) as { failures: number };
  return failures >= MAX_FAILURES;
}
