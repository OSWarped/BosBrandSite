"use server";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { features } from "@/config/features";
import { SESSION_COOKIE, cookieOptions, getAdminDatabase, requestAddress } from "@/lib/admin/auth";
import { decoyHash, verifyPassword } from "@/lib/admin/password";
import { FAILURE_WINDOW_MINUTES, createSession, deleteSession, findUser, isThrottled, recordAttempt } from "@/lib/admin/store";

export type SignInState = { status: "idle" | "error"; message?: string; username?: string };

/**
 * Admin sign-in. Next.js checks that Server Action requests come from this
 * site (Origin must match Host), and the SameSite=Strict cookie is never sent
 * by other sites. The same message is shown whether the username or the
 * password was wrong, and an unknown username takes as long to check.
 */
export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  if (!features.admin) notFound();
  const username = String(formData.get("username") ?? "").trim().slice(0, 64);
  const password = String(formData.get("password") ?? "");
  if (!username || !password) return { status: "error", message: "Enter your username and password.", username };

  const db = getAdminDatabase();
  const address = await requestAddress();
  if (isThrottled(db, username, address)) {
    return {
      status: "error",
      message: `Too many unsuccessful attempts. Try again in ${FAILURE_WINDOW_MINUTES} minutes.`,
      username,
    };
  }

  const user = findUser(db, username);
  const matches = await verifyPassword(password, user?.passwordHash ?? (await decoyHash()));
  if (!user || user.disabled || !matches) {
    recordAttempt(db, username, address, false);
    return { status: "error", message: "That username and password don’t match.", username };
  }

  recordAttempt(db, user.username, address, true);
  const { token, expiresAt } = createSession(db, user.id);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
  redirect("/admin");
}

export async function signOut(): Promise<void> {
  if (!features.admin) notFound();
  const jar = await cookies();
  deleteSession(getAdminDatabase(), jar.get(SESSION_COOKIE)?.value);
  jar.delete({ name: SESSION_COOKIE, path: "/admin" });
  redirect("/admin/login");
}
