import type { Verifiable } from "./schema";

/** Mark a business fact as confirmed by Bo’s and safe to publish. */
export const verified = <T>(value: T) => ({ status: "verified" as const, value });

/**
 * Mark a business fact as not yet confirmed. `draft` is an internal working
 * value: it is never rendered in production.
 */
export const pending = <T>(note: string, draft?: T) => ({ status: "pending" as const, note, draft });

/** The publishable value, or `undefined` while pending. */
export function published<T>(v: Verifiable<T>): T | undefined {
  return v.status === "verified" ? v.value : undefined;
}

export function isVerified<T>(v: Verifiable<T>): v is { status: "verified"; value: T } {
  return v.status === "verified";
}
