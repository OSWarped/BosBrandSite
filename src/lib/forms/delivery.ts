import "server-only";
import { createHash } from "node:crypto";
import type { ServerEnv } from "@/config/env";
import { inquiryCategories } from "@/content/contact";
import { type ContactInput, type FeedbackInput, feedbackTopics } from "./schemas";

/**
 * Delivery adapters for the contact form and newsletter. They call each
 * provider's REST API with fetch, so no SDKs are installed. `fetch` is
 * injectable for tests.
 *
 * IMPORTANT: provider APIs change. Confirm the request format against the
 * provider's current documentation when you connect an account, and send a
 * real test submission before launch.
 */

type Fetch = typeof fetch;
export class DeliveryError extends Error {}

async function expectOk(res: Response, provider: string, okStatuses: number[] = []) {
  if (res.ok || okStatuses.includes(res.status)) return;
  // Never include the submitter's details in logs; status code is enough to debug.
  throw new DeliveryError(`${provider} responded with HTTP ${res.status}`);
}

// ---------------------------------------------------------------------------
// Contact form
// ---------------------------------------------------------------------------

export function formatContactEmail(input: ContactInput) {
  const topic = inquiryCategories.find((c) => c.value === input.category)?.label ?? input.category;
  return {
    subject: `[Bo’s website] ${topic}: ${input.name}`,
    text: [
      `Topic: ${topic}`,
      `Name: ${input.name}`,
      `Email: ${input.email}`,
      input.organization ? `Business / market: ${input.organization}` : null,
      "",
      input.message,
      "",
      "—",
      "Sent from the contact form on the Bo’s website. Reply directly to respond.",
    ]
      .filter((line) => line !== null)
      .join("\n"),
  };
}

export async function deliverContactMessage(env: ServerEnv, input: ContactInput, fetchImpl: Fetch = fetch) {
  return sendSiteEmail(env, { ...formatContactEmail(input), replyTo: input.email }, "contact form", fetchImpl);
}

// ---------------------------------------------------------------------------
// Private feedback
// ---------------------------------------------------------------------------

export function formatFeedbackEmail(input: FeedbackInput, productName: string) {
  const topic = feedbackTopics.find((t) => t.value === input.topic)?.label ?? input.topic;
  const urgent = input.topic === "food-safety";
  return {
    urgent,
    subject: `${urgent ? "[URGENT: food safety] " : ""}[Bo’s feedback] ${topic}: ${productName}`,
    text: [
      urgent ? "POSSIBLE FOOD SAFETY ISSUE: review immediately.\n" : null,
      `Topic: ${topic}`,
      `Product: ${productName}`,
      `Batch number: ${input.batch || "not given"}`,
      `Rating: ${input.rating ? `${input.rating} of 5` : "not given"}`,
      `Name: ${input.name || "not given"}`,
      `Email: ${input.email || "not given (no reply possible)"}`,
      "",
      input.message,
      "",
      "—",
      "Sent privately from the feedback form on the Bo’s website. Never published.",
    ]
      .filter((line) => line !== null)
      .join("\n"),
  };
}

export async function deliverFeedback(env: ServerEnv, input: FeedbackInput, productName: string, fetchImpl: Fetch = fetch) {
  const { subject, text } = formatFeedbackEmail(input, productName);
  return sendSiteEmail(env, { subject, text, replyTo: input.email || undefined }, "feedback form", fetchImpl);
}

// ---------------------------------------------------------------------------

export type SiteEmail = {
  subject: string;
  text: string;
  /** Defaults to the business inbox (CONTACT_TO_EMAIL). */
  to?: string;
  replyTo?: string;
  /** Resend sends at most one email per key (within 24 hours), so retries can't duplicate it. */
  idempotencyKey?: string;
};

/** Sends a plain-text email through the configured provider. */
export async function sendSiteEmail(env: ServerEnv, email: SiteEmail, source: string, fetchImpl: Fetch = fetch) {
  switch (env.CONTACT_EMAIL_PROVIDER) {
    case "resend": {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          ...(email.idempotencyKey && { "Idempotency-Key": email.idempotencyKey }),
        },
        // Plain text only: user input is never interpreted as HTML.
        body: JSON.stringify({
          from: env.CONTACT_FROM_EMAIL,
          to: [email.to ?? env.CONTACT_TO_EMAIL],
          ...(email.replyTo && { reply_to: email.replyTo }),
          subject: email.subject,
          text: email.text,
        }),
      });
      return expectOk(res, "Resend");
    }
    case "log":
      console.info(
        `\n[${source}: log provider, not delivered]\nTo: ${email.to ?? "(business inbox)"}\nSubject: ${email.subject}\n${email.text}\n`,
      );
      return;
    case "none":
      throw new DeliveryError("Contact email is not configured");
  }
}

// ---------------------------------------------------------------------------
// Newsletter
// ---------------------------------------------------------------------------

export type SubscribeResult = {
  /** True when the provider sends a confirmation email first (double opt-in). */
  confirmationRequired: boolean;
};

export async function subscribeToNewsletter(env: ServerEnv, email: string, fetchImpl: Fetch = fetch): Promise<SubscribeResult> {
  const key = env.NEWSLETTER_API_KEY ?? "";
  const list = env.NEWSLETTER_LIST_ID ?? "";

  switch (env.NEWSLETTER_PROVIDER) {
    case "mailchimp": {
      // Data center is the suffix of the API key, e.g. "…-us21".
      const dc = key.split("-").at(-1);
      const hash = createHash("md5").update(email.toLowerCase()).digest("hex");
      const res = await fetchImpl(`https://${dc}.api.mailchimp.com/3.0/lists/${list}/members/${hash}`, {
        method: "PUT",
        headers: {
          Authorization: `Basic ${Buffer.from(`bos:${key}`).toString("base64")}`,
          "Content-Type": "application/json",
        },
        // "pending" = Mailchimp sends a confirmation email (double opt-in). Existing members are left as-is.
        body: JSON.stringify({ email_address: email, status_if_new: "pending" }),
      });
      await expectOk(res, "Mailchimp");
      return { confirmationRequired: true };
    }

    case "klaviyo": {
      const res = await fetchImpl("https://a.klaviyo.com/api/profile-subscription-bulk-create-jobs", {
        method: "POST",
        headers: {
          Authorization: `Klaviyo-API-Key ${key}`,
          revision: "2025-01-15",
          "Content-Type": "application/vnd.api+json",
          Accept: "application/vnd.api+json",
        },
        body: JSON.stringify({
          data: {
            type: "profile-subscription-bulk-create-job",
            attributes: {
              profiles: {
                data: [
                  {
                    type: "profile",
                    attributes: { email, subscriptions: { email: { marketing: { consent: "SUBSCRIBED" } } } },
                  },
                ],
              },
            },
            relationships: { list: { data: { type: "list", id: list } } },
          },
        }),
      });
      await expectOk(res, "Klaviyo");
      // Klaviyo applies the list's own opt-in setting (single or double).
      return { confirmationRequired: false };
    }

    case "kit": {
      const headers = { "X-Kit-Api-Key": key, "Content-Type": "application/json" };
      const created = await fetchImpl("https://api.kit.com/v4/subscribers", {
        method: "POST",
        headers,
        body: JSON.stringify({ email_address: email }),
      });
      await expectOk(created, "Kit");
      // NEWSLETTER_LIST_ID is the Kit form id; adding to a form triggers its confirmation email if enabled.
      const added = await fetchImpl(`https://api.kit.com/v4/forms/${list}/subscribers`, {
        method: "POST",
        headers,
        body: JSON.stringify({ email_address: email }),
      });
      await expectOk(added, "Kit");
      return { confirmationRequired: false };
    }

    case "resend": {
      // NEWSLETTER_LIST_ID is the Resend audience id.
      const res = await fetchImpl(`https://api.resend.com/audiences/${list}/contacts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, unsubscribed: false }),
      });
      await expectOk(res, "Resend");
      return { confirmationRequired: false };
    }

    case "log":
      console.info(`\n[newsletter — log provider, not subscribed] ${email}\n`);
      return { confirmationRequired: false };

    case "none":
      throw new DeliveryError("Newsletter is not configured");
  }
}
