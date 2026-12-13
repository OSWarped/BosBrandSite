import "server-only";
import { headers } from "next/headers";

/**
 * Identifies a visitor for rate limiting: their IP from the proxy headers.
 * On Vercel these headers are set by the platform and can't be spoofed; on
 * other hosts the proxy must overwrite X-Forwarded-For (see docs/deployment.md).
 */
export async function clientKey(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
