// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/config/env";
import { deliverContactMessage, deliverFeedback, formatContactEmail, formatFeedbackEmail, subscribeToNewsletter } from "./delivery";
import { contactSchema, feedbackSchema, fieldErrorsFrom, newsletterSchema } from "./schemas";
import { HONEYPOT_FIELD, MIN_FILL_MS, STARTED_AT_FIELD, checkSubmission, createRateLimiter } from "./spam";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

const validContact = {
  name: "Jane Doe",
  email: "Jane@Example.com ",
  category: "wholesale",
  organization: "",
  message: "We'd love to carry Bo's in our shop.",
};

describe("validation", () => {
  it("accepts a valid contact message and normalizes email", () => {
    const parsed = contactSchema.parse(validContact);
    expect(parsed.email).toBe("jane@example.com");
  });

  it("reports friendly per-field errors", () => {
    const result = contactSchema.safeParse({ ...validContact, name: "", email: "nope", category: "other", message: "hi" });
    expect(result.success).toBe(false);
    const errors = fieldErrorsFrom(result.error!);
    expect(errors.name).toMatch(/your name/);
    expect(errors.email).toMatch(/valid email/);
    expect(errors.category).toMatch(/choose a topic/);
    expect(errors.message).toMatch(/more detail/);
  });

  it("strips line breaks from single-line fields (no email header injection)", () => {
    const parsed = contactSchema.parse({ ...validContact, name: "Jane\r\nBcc: victim@example.com" });
    expect(parsed.name).not.toMatch(/[\r\n]/);
    expect(formatContactEmail(parsed).subject).not.toMatch(/[\r\n]/);
  });

  it("validates newsletter email", () => {
    expect(newsletterSchema.safeParse({ email: "a@b.co" }).success).toBe(true);
    expect(newsletterSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
  });
});

describe("spam protection", () => {
  const now = 1_800_000_000_000;

  it("passes a human-paced submission", () => {
    expect(checkSubmission(form({ [STARTED_AT_FIELD]: String(now - 10_000) }), now)).toEqual({ ok: true });
  });

  it("rejects a filled honeypot", () => {
    const fd = form({ [HONEYPOT_FIELD]: "http://spam.example", [STARTED_AT_FIELD]: String(now - 10_000) });
    expect(checkSubmission(fd, now)).toEqual({ ok: false, reason: "honeypot" });
  });

  it("flags instant submissions so the visitor can resend", () => {
    expect(checkSubmission(form({ [STARTED_AT_FIELD]: String(now - MIN_FILL_MS + 1) }), now)).toEqual({
      ok: false,
      reason: "too-fast",
    });
  });

  it("never drops visitors without JavaScript or with a long-open tab", () => {
    expect(checkSubmission(form({}), now)).toEqual({ ok: true });
    expect(checkSubmission(form({ [STARTED_AT_FIELD]: String(now - 3 * 24 * 60 * 60 * 1000) }), now)).toEqual({ ok: true });
  });

  it("rate-limits per visitor within the window", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.hit("1.2.3.4", 0)).toBe(true);
    expect(limiter.hit("1.2.3.4", 10)).toBe(true);
    expect(limiter.hit("1.2.3.4", 20)).toBe(false);
    expect(limiter.hit("5.6.7.8", 20)).toBe(true);
    expect(limiter.hit("1.2.3.4", 1500)).toBe(true);
  });
});

describe("contact delivery", () => {
  it("sends plain-text email via Resend with reply-to set to the visitor", async () => {
    const env = parseEnv({
      CONTACT_EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test",
      CONTACT_TO_EMAIL: "owner@example.com",
      CONTACT_FROM_EMAIL: "Bo’s Website <web@example.com>",
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await deliverContactMessage(env, contactSchema.parse(validContact), fetchMock);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ to: ["owner@example.com"], reply_to: "jane@example.com" });
    expect(body.subject).toContain("Wholesale opportunities");
    expect(body.html).toBeUndefined();
  });

  it("surfaces provider failures without leaking submitter details", async () => {
    const env = parseEnv({ CONTACT_EMAIL_PROVIDER: "resend", RESEND_API_KEY: "k", CONTACT_TO_EMAIL: "o@example.com", CONTACT_FROM_EMAIL: "w@example.com" });
    const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 500 }));
    await expect(deliverContactMessage(env, contactSchema.parse(validContact), fetchMock)).rejects.toThrow(/^Resend responded with HTTP 500$/);
  });
});

describe("private feedback", () => {
  const valid = { product: "the-original", topic: "flavor", message: "Loved it. Maybe a honey version?" };

  it("needs only a product, topic and message; contact details are optional", () => {
    expect(feedbackSchema.parse(valid)).toMatchObject({ batch: "", rating: "", name: "", email: "" });
    const bad = feedbackSchema.safeParse({ ...valid, rating: "6", email: "nope", topic: "", message: "hi" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(Object.keys(fieldErrorsFrom(bad.error)).sort()).toEqual(["email", "message", "rating", "topic"]);
  });

  it("flags possible food safety issues as urgent", () => {
    const safety = formatFeedbackEmail(feedbackSchema.parse({ ...valid, topic: "food-safety", batch: "B-12" }), "The Original");
    expect(safety.urgent).toBe(true);
    expect(safety.subject).toMatch(/^\[URGENT: food safety\]/);
    expect(safety.text).toContain("Batch number: B-12");
    expect(formatFeedbackEmail(feedbackSchema.parse(valid), "The Original").subject).not.toContain("URGENT");
  });

  it("only sets reply-to when an email was given", async () => {
    const env = parseEnv({ CONTACT_EMAIL_PROVIDER: "resend", RESEND_API_KEY: "k", CONTACT_TO_EMAIL: "o@example.com", CONTACT_FROM_EMAIL: "w@example.com" });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await deliverFeedback(env, feedbackSchema.parse(valid), "The Original", fetchMock);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty("reply_to");
    await deliverFeedback(env, feedbackSchema.parse({ ...valid, email: "a@example.com" }), "The Original", fetchMock);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ reply_to: "a@example.com" });
  });
});

describe("newsletter adapters", () => {
  const ok = () => vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));

  it("Mailchimp: idempotent PUT with double opt-in", async () => {
    const env = parseEnv({ NEWSLETTER_PROVIDER: "mailchimp", NEWSLETTER_API_KEY: "abc123-us21", NEWSLETTER_LIST_ID: "list1" });
    const fetchMock = ok();
    const result = await subscribeToNewsletter(env, "jane@example.com", fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/^https:\/\/us21\.api\.mailchimp\.com\/3\.0\/lists\/list1\/members\/[a-f0-9]{32}$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ email_address: "jane@example.com", status_if_new: "pending" });
    expect(result.confirmationRequired).toBe(true);
  });

  it("Klaviyo: subscription job for the configured list", async () => {
    const env = parseEnv({ NEWSLETTER_PROVIDER: "klaviyo", NEWSLETTER_API_KEY: "pk_x", NEWSLETTER_LIST_ID: "L1" });
    const fetchMock = ok();
    await subscribeToNewsletter(env, "jane@example.com", fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://a.klaviyo.com/api/profile-subscription-bulk-create-jobs");
    expect(init.headers.Authorization).toBe("Klaviyo-API-Key pk_x");
    expect(JSON.parse(init.body).data.relationships.list.data.id).toBe("L1");
  });

  it("Kit: creates the subscriber, then adds them to the form", async () => {
    const env = parseEnv({ NEWSLETTER_PROVIDER: "kit", NEWSLETTER_API_KEY: "kit_x", NEWSLETTER_LIST_ID: "99" });
    const fetchMock = ok();
    await subscribeToNewsletter(env, "jane@example.com", fetchMock);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "https://api.kit.com/v4/subscribers",
      "https://api.kit.com/v4/forms/99/subscribers",
    ]);
  });

  it("refuses when no provider is configured", async () => {
    await expect(subscribeToNewsletter(parseEnv({}), "jane@example.com", ok())).rejects.toThrow(/not configured/);
  });
});
