import "server-only";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { type DB, assertMigrated, openDatabase } from "@/lib/db/database";
import { clientAddress } from "./network";
import { sessionUser } from "./store";

/**
 * Admin sign-in for Server Components and Server Actions. The proxy
 * (src/proxy.ts) already returns 404 for /admin when the feature is off or
 * the visitor isn't on an allowed network; these checks repeat the feature
 * check and add the session.
 *
 * Session cookie: random token (only its hash is stored), HttpOnly so page
 * scripts can't read it, SameSite=Strict so other sites can't send it, scoped
 * to /admin, Secure whenever the site is served over HTTPS.
 */
export const SESSION_COOKIE = "bos_admin_session";

/** A writable connection for admin data (the product connection is read-only). */
let connection: DB | undefined;
export function getAdminDatabase(): DB {
  if (connection) return connection;
  const path = getEnv().DATABASE_PATH;
  if (!path) throw new Error("DATABASE_PATH is not set");
  const db = openDatabase(path);
  try {
    assertMigrated(db);
  } catch (error) {
    db.close();
    throw error;
  }
  connection = db;
  return db;
}

export const cookieOptions = (expires: Date) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/admin",
  secure: getEnv().siteUrl.protocol === "https:",
  expires,
});

/** The signed-in admin, or null. 404 when the admin area is off. */
export async function currentAdmin(): Promise<{ id: number; username: string } | null> {
  // Cookies first: this keeps the whole check in the request-time part of the page.
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!features.admin) notFound();
  await io(); // sessionUser reads the clock
  return sessionUser(getAdminDatabase(), token);
}

/** For admin pages and actions: the signed-in admin, or a redirect to sign in. */
export async function requireAdmin(): Promise<{ id: number; username: string }> {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

/** The visitor's address as recorded for sign-in attempts. */
export async function requestAddress(): Promise<string> {
  return clientAddress((await headers()).get("x-forwarded-for")) ?? "unknown";
}
