import "server-only";
import Stripe from "stripe";
import { getEnv } from "@/config/env";

let client: Stripe | undefined;

/** The Stripe API client (server only). Throws if no secret key is configured. */
export function getStripe(): Stripe {
  if (client) return client;
  const key = getEnv().STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured (STRIPE_SECRET_KEY is missing).");
  client = new Stripe(key, {
    appInfo: { name: "bos-website" },
    maxNetworkRetries: 2,
    timeout: 20_000,
  });
  return client;
}
