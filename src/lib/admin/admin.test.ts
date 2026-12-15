// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { type DB, migrate, openDatabase } from "../db/database";
import { clientAddress, isAllowed, parseNetworks } from "./network";
import { decoyHash, hashPassword, passwordProblem, verifyPassword } from "./password";
import {
  MAX_FAILURES,
  SESSION_HOURS,
  createSession,
  createUser,
  deleteSession,
  findUser,
  isThrottled,
  listUsers,
  recordAttempt,
  sessionUser,
  setDisabled,
  setPassword,
} from "./store";

const PASSWORD = "correct horse battery";
const now = new Date("2026-12-14T12:00:00Z");
const later = (minutes: number) => new Date(now.getTime() + minutes * 60 * 1000);

describe("allowed networks", () => {
  it("parses CIDR lists and matches addresses in them", () => {
    const networks = parseNetworks("192.168.20.0/24, ::1/128");
    expect(isAllowed(networks, "192.168.20.5")).toBe(true);
    expect(isAllowed(networks, "192.168.21.5")).toBe(false);
    expect(isAllowed(networks, "::1")).toBe(true);
    expect(isAllowed(networks, "2001:db8::1")).toBe(false);
    expect(isAllowed(networks, null)).toBe(false);
    expect(isAllowed(networks, "not-an-address")).toBe(false);
  });

  it("rejects anything that isn't a CIDR network", () => {
    for (const bad of ["", " , ", "192.168.20.0", "192.168.20/24", "192.168.20.0/33", "::1/129", "example.com/24", "10.0.0.0/x"]) {
      expect(() => parseNetworks(bad), bad).toThrow();
    }
  });

  it("takes the first X-Forwarded-For address and normalises it", () => {
    expect(clientAddress("192.168.20.7, 10.0.0.1")).toBe("192.168.20.7");
    expect(clientAddress("::ffff:192.168.20.7")).toBe("192.168.20.7");
    expect(clientAddress("fe80::1%eth0")).toBe("fe80::1");
    expect(clientAddress(null)).toBeNull();
    expect(clientAddress("")).toBeNull();
    expect(clientAddress("garbage")).toBeNull();
  });
});

describe("passwords", () => {
  it("hashes with a fresh salt and verifies only the right password", async () => {
    const a = await hashPassword(PASSWORD);
    const b = await hashPassword(PASSWORD);
    expect(a).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, a)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}!`, a)).toBe(false);
    expect(await verifyPassword(PASSWORD, "not a hash")).toBe(false);
    expect(await verifyPassword(PASSWORD, await decoyHash())).toBe(false);
  });

  it("refuses short passwords", async () => {
    expect(passwordProblem("short")).toMatch(/at least 12/);
    expect(passwordProblem(PASSWORD)).toBeNull();
    await expect(hashPassword("short")).rejects.toThrow(/at least 12/);
  });
});

describe("admin accounts and sessions", () => {
  let db: DB;
  beforeEach(async () => {
    db = openDatabase(":memory:", { create: true });
    migrate(db);
    await createUser(db, "bo", PASSWORD, now);
  });

  it("creates accounts with unique, case-insensitive usernames", async () => {
    expect(findUser(db, "BO")?.username).toBe("bo");
    await expect(createUser(db, "Bo", PASSWORD)).rejects.toThrow(/already/);
    await expect(createUser(db, "bad name", PASSWORD)).rejects.toThrow(/Usernames/);
    expect(listUsers(db)).toEqual([{ username: "bo", disabled: false, createdAt: now.toISOString() }]);
  });

  it("stores only a hash of the session token, and sessions expire", () => {
    const user = findUser(db, "bo")!;
    const { token, expiresAt } = createSession(db, user.id, now);
    expect(expiresAt.getTime() - now.getTime()).toBe(SESSION_HOURS * 60 * 60 * 1000);
    const stored = db.prepare("SELECT token_hash FROM admin_sessions").pluck().all() as string[];
    expect(stored).toHaveLength(1);
    expect(stored[0]).not.toBe(token);
    expect(sessionUser(db, token, later(60))).toEqual({ id: user.id, username: "bo" });
    expect(sessionUser(db, token, later(SESSION_HOURS * 60))).toBeNull();
    expect(sessionUser(db, "wrong", later(60))).toBeNull();
    expect(sessionUser(db, undefined, later(60))).toBeNull();
  });

  it("ends sessions on sign-out, password change and disabling", async () => {
    const user = findUser(db, "bo")!;
    const one = createSession(db, user.id, now).token;
    deleteSession(db, one);
    expect(sessionUser(db, one, now)).toBeNull();

    const two = createSession(db, user.id, now).token;
    await setPassword(db, "bo", "another long password", now);
    expect(sessionUser(db, two, now)).toBeNull();
    expect(await verifyPassword("another long password", findUser(db, "bo")!.passwordHash)).toBe(true);

    const three = createSession(db, user.id, now).token;
    setDisabled(db, "bo", true);
    expect(findUser(db, "bo")?.disabled).toBe(true);
    expect(sessionUser(db, three, now)).toBeNull();
    setDisabled(db, "bo", false);
    expect(findUser(db, "bo")?.disabled).toBe(false);
  });

  it("throttles a username or an address after repeated failures, for a while", () => {
    for (let i = 0; i < MAX_FAILURES - 1; i++) recordAttempt(db, "bo", "192.168.20.9", false, now);
    expect(isThrottled(db, "bo", "192.168.20.9", now)).toBe(false);
    recordAttempt(db, "BO", "192.168.20.10", false, now);
    // Five failures for the name, from two addresses.
    expect(isThrottled(db, "bo", "192.168.20.11", now)).toBe(true);
    // Four from one address, whichever name was tried.
    expect(isThrottled(db, "someone", "192.168.20.9", now)).toBe(false);
    recordAttempt(db, "someone", "192.168.20.9", false, now);
    expect(isThrottled(db, "anyone", "192.168.20.9", now)).toBe(true);
    // Successes don't count, and the window passes.
    expect(isThrottled(db, "bo", "192.168.20.11", later(16))).toBe(false);
  });

  it("prunes old sign-in attempts", () => {
    recordAttempt(db, "bo", "192.168.20.9", false, now);
    recordAttempt(db, "bo", "192.168.20.9", true, later(31 * 24 * 60));
    expect(db.prepare("SELECT COUNT(*) FROM admin_login_attempts").pluck().get()).toBe(1);
  });
});
