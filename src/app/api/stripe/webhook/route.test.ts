// @vitest-environment node
import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

// vi.mock factories run before this file's other code, so values they use must be hoisted too.
const { SECRET } = vi.hoisted(() => ({ SECRET: "whsec_FAKE0000" }));
// A real SDK instance with a fake key: verifying a signature needs no network.
const stripe = new Stripe("sk_test_FAKE0000");
const state = vi.hoisted(() => ({ commerce: true, handle: vi.fn() }));

vi.mock("@/config/features", () => ({ features: { get commerce() { return state.commerce; }, regulatoryMode: "cottage" } }));
vi.mock("@/config/env", () => ({
  getEnv: () => ({ STRIPE_WEBHOOK_SECRET: SECRET, siteUrl: new URL("https://bos.example"), DSHS_REGISTRATION_NUMBER: "T1" }),
}));
vi.mock("@/lib/commerce/stripe", async () => {
  const { default: StripeSdk } = await import("stripe");
  const sdk = new StripeSdk("sk_test_FAKE0000");
  return { getStripe: () => sdk };
});
vi.mock("@/lib/commerce/order-notifications", () => ({ handleStripeEvent: state.handle }));


const payload = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", data: { object: {} } });
const post = (body: string, signature?: string) =>
  POST(new Request("https://bos.example/api/stripe/webhook", { method: "POST", body, headers: signature ? { "stripe-signature": signature } : {} }));

beforeEach(() => {
  state.commerce = true;
  state.handle.mockReset().mockResolvedValue("notified");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/stripe/webhook", () => {
  it("accepts a correctly signed event", async () => {
    const res = await post(payload, stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }));
    expect(res.status).toBe(200);
    expect(state.handle).toHaveBeenCalledWith(expect.objectContaining({ id: "evt_1" }), expect.anything());
  });

  it("rejects unsigned, wrongly signed and tampered requests", async () => {
    expect((await post(payload)).status).toBe(400);
    expect((await post(payload, stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_OTHER" }))).status).toBe(400);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect((await post(payload.replace("evt_1", "evt_2"), signature)).status).toBe(400);
    expect(state.handle).not.toHaveBeenCalled();
  });

  it("asks Stripe to retry when processing fails", async () => {
    state.handle.mockRejectedValue(new Error("Resend responded with HTTP 500"));
    const res = await post(payload, stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }));
    expect(res.status).toBe(500);
  });

  it("doesn't exist while commerce is off", async () => {
    state.commerce = false;
    expect((await post(payload, stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }))).status).toBe(404);
  });
});
