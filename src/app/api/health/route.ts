import { connection } from "next/server";
import { getEnv } from "@/config/env";
import { readAllProducts } from "@/lib/products";

/**
 * Health check for deployment verification and monitoring. Runs on every
 * request (never prerendered), and when products come from the database it
 * checks they can be read: a missing, unmigrated or invalid database answers
 * 503, so a deployment that can't show products is rolled back. The reason is
 * logged, never returned.
 */
export async function GET() {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  if (getEnv().PRODUCT_SOURCE === "database") {
    try {
      readAllProducts();
    } catch (error) {
      console.error("Health check: products can't be read:", error instanceof Error ? error.message : error);
      return Response.json({ status: "error" }, { status: 503, headers });
    }
  }
  return Response.json({ status: "ok" }, { headers });
}
