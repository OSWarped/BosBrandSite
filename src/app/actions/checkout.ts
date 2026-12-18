"use server";

import { redirect } from "next/navigation";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { priceBag, sanitizeBag } from "@/lib/commerce/catalog";
import { CheckoutError, createCheckoutSession } from "@/lib/commerce/checkout";
import {
  type DeliveryField,
  availableMethods,
  checkDeliveryDistance,
  fulfillmentOptions,
  parseFulfillmentChoice,
} from "@/lib/commerce/fulfillment";
import { SalesLimitError, assertWithinSalesLimit } from "@/lib/commerce/revenue";
import { otherSalesThisYear } from "@/lib/commerce/sales-log";
import { getStripe } from "@/lib/commerce/stripe";
import { clientKey } from "@/lib/client-key";
import { getCatalog, getFulfillment, todayInTexas } from "@/lib/content";
import { createRateLimiter } from "@/lib/forms/spam";
import { geocodeAddress } from "@/lib/geo/census";
import { COTTAGE_FOOD_DISCLOSURE } from "@/lib/regulatory";

/** Fields echoed back after an error, so the shopper doesn't retype them. */
const ECHO = ["fulfillment", "day", "name", "line1", "line2", "city", "zip", "phone", "location", "window"] as const;

export type CheckoutState = {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: Partial<Record<DeliveryField, string>>;
  values?: Partial<Record<(typeof ECHO)[number], string>>;
};

// At least 10 attempts per visitor per 10 minutes (more if FORM_RATE_LIMIT is raised, e.g. for tests).
const limiter = createRateLimiter({ limit: Math.max(10, getEnv().FORM_RATE_LIMIT), windowMs: 10 * 60 * 1000 });
const UNAVAILABLE = "Online checkout isn’t available right now. Please try again later, or find us at the market.";
const PAUSED = "Online ordering is paused right now. Please contact us, or find us at the market.";

/**
 * Re-prices the bag on the server, checks the delivery or pickup choice and
 * the annual sales limit, checks prices against Stripe and sends the shopper
 * to Stripe Checkout. Nothing from the browser is trusted.
 */
export async function startCheckout(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const get = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : "";
  };
  const values = Object.fromEntries(ECHO.map((key) => [key, get(key)]));

  const data = await getFulfillment();
  const options = fulfillmentOptions(features, data);
  if (!features.commerce || availableMethods(options).length === 0) return { status: "error", message: UNAVAILABLE };

  let raw: unknown = [];
  try {
    raw = JSON.parse(get("bag") || "[]");
  } catch {
    // Treated as an empty bag below.
  }
  const { lines, unavailable, subtotalCents } = priceBag(sanitizeBag(raw), await getCatalog());
  if (unavailable.length > 0) {
    return { status: "error", message: "Some items in your bag aren’t available. Please remove them and try again.", values };
  }
  if (lines.length === 0) return { status: "error", message: "Your bag is empty." };

  const result = parseFulfillmentChoice(get, options, subtotalCents);
  if (!result.ok) return { status: "error", message: result.message, fieldErrors: result.fieldErrors, values };
  let choice = result.choice;

  if (!limiter.hit(await clientKey())) {
    return { status: "error", message: "Too many checkout attempts. Please wait a few minutes and try again.", values };
  }

  // The delivery range: look the address up (street, city and ZIP only) and
  // check its distance. If the lookup fails, the ZIP check stands and the
  // order is marked "not checked" for Bo’s to check before delivering.
  const range = data.settings.localDelivery.range;
  if (choice.method === "delivery" && range.status === "verified") {
    const geocoded = await geocodeAddress(choice.address);
    if (geocoded.status === "failed") console.warn(`[checkout] address lookup failed: ${geocoded.reason}`);
    const distance = checkDeliveryDistance(geocoded, range.value);
    if (!distance.ok) return { status: "error", message: distance.message, fieldErrors: { line1: "Outside our delivery range." }, values };
    choice = { ...choice, distance: distance.distance };
  }

  let url: string;
  try {
    const env = getEnv();
    const stripe = getStripe();
    const cottage = features.regulatoryMode === "cottage";
    if (cottage) {
      const year = Number(todayInTexas().slice(0, 4));
      const status = await assertWithinSalesLimit(stripe, {
        year,
        otherCents: otherSalesThisYear(year),
        orderCents: subtotalCents + (choice.method === "delivery" ? choice.feeCents : 0),
      });
      if (status.threshold) {
        console.warn(`[sales limit] ${status.year} gross sales ${status.totalCents} cents: ${status.threshold.action}`);
      }
    }
    url = await createCheckoutSession(stripe, lines, {
      siteUrl: env.siteUrl,
      fulfillment: choice,
      automaticTax: env.STRIPE_AUTOMATIC_TAX === "true",
      promotionCodes: features.discountCodes,
      disclosure: cottage ? COTTAGE_FOOD_DISCLOSURE : null,
      missedPickupNote: options.missedPickupNote,
    });
  } catch (error) {
    // Log the reason only: never the shopper's address or phone number.
    const reason = error instanceof Error ? error.message : "unknown error";
    if (error instanceof SalesLimitError) {
      console.error(`[sales limit] checkout refused: ${reason}`);
      return { status: "error", message: PAUSED, values };
    }
    console.error(`[checkout] could not start: ${reason}`);
    return { status: "error", message: error instanceof CheckoutError ? error.publicMessage : UNAVAILABLE, values };
  }

  // Outside the try: redirect() works by throwing.
  redirect(url);
}
