import "server-only";
import Stripe from "stripe";
import { getEnv } from "@/config/env";

let client: Stripe | undefined;

/** The Stripe API client (server only). Throws if no secret key is configured. */
export function getStripe(): Stripe {
  if (client) return client;
  const { STRIPE_SECRET_KEY: key, STRIPE_API_BASE: testApi } = getEnv();
  if (!key) throw new Error("Stripe is not configured (STRIPE_SECRET_KEY is missing).");
  // Automated tests only (refused on deployments, see env.ts): a local fake Stripe.
  const fake = testApi ? new URL(testApi) : null;
  client = new Stripe(key, {
    appInfo: { name: "bos-website" },
    maxNetworkRetries: 2,
    timeout: 20_000,
    ...(fake && { host: fake.hostname, port: Number(fake.port), protocol: fake.protocol === "http:" ? "http" : "https" }),
  });
  return client;
}
