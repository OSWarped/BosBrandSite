import type { Features } from "@/config/features";

export type Fulfillment = "shipping" | "pickup";

/** How orders can be received, from the feature flags (both need commerce on). */
export function fulfillmentMethods(features: Pick<Features, "shipping" | "localPickup">): Fulfillment[] {
  return [...(features.shipping ? (["shipping"] as const) : []), ...(features.localPickup ? (["pickup"] as const) : [])];
}

export const fulfillmentLabels: Record<Fulfillment, { title: string; detail: string }> = {
  shipping: { title: "Ship it to me", detail: "Enter your address at checkout." },
  pickup: { title: "Local pickup", detail: "Collect your order in Fulshear, Texas. We’ll contact you to arrange a time." },
};
