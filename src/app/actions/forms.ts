"use server";

import { getEnv } from "@/config/env";
import { clientKey } from "@/lib/client-key";
import { getProducts } from "@/lib/content";
import { DeliveryError, deliverContactMessage, deliverFeedback, subscribeToNewsletter } from "@/lib/forms/delivery";
import { contactSchema, feedbackSchema, fieldErrorsFrom, newsletterSchema, type FormState } from "@/lib/forms/schemas";
import { checkSubmission, createRateLimiter } from "@/lib/forms/spam";

/**
 * Form server actions. Everything is validated here on the server; nothing
 * from the browser is trusted. Secrets never leave the server.
 */

const TEN_MINUTES = 10 * 60 * 1000;
const limiters = {
  contact: createRateLimiter({ limit: getEnv().FORM_RATE_LIMIT, windowMs: TEN_MINUTES }),
  newsletter: createRateLimiter({ limit: getEnv().FORM_RATE_LIMIT, windowMs: TEN_MINUTES }),
  feedback: createRateLimiter({ limit: getEnv().FORM_RATE_LIMIT, windowMs: TEN_MINUTES }),
};

const str = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
};

const TOO_MANY = "You’ve sent a few already. Please wait a few minutes and try again.";
const TOO_QUICK = "That was quick! Please check your details, then send again.";
const UNAVAILABLE = "Something went wrong on our end and your submission wasn’t sent. Please try again later.";

// ---------------------------------------------------------------------------

type ContactField = "name" | "email" | "category" | "organization" | "message";

export async function submitContact(_prev: FormState<ContactField>, formData: FormData): Promise<FormState<ContactField>> {
  const env = getEnv();
  const values = {
    name: str(formData, "name"),
    email: str(formData, "email"),
    category: str(formData, "category"),
    organization: str(formData, "organization"),
    message: str(formData, "message"),
  };

  if (env.CONTACT_EMAIL_PROVIDER === "none") {
    return { status: "error", message: "Our contact form isn’t accepting messages yet.", values };
  }

  // Honeypot bots get a normal-looking success and are discarded; too-fast submissions are asked to resend.
  const spam = checkSubmission(formData);
  if (!spam.ok && spam.reason === "honeypot") {
    console.info("[contact] discarded automated submission (honeypot)");
    return { status: "success" };
  }
  if (!spam.ok) return { status: "error", message: TOO_QUICK, values };

  if (!limiters.contact.hit(await clientKey())) return { status: "error", message: TOO_MANY, values };

  const parsed = contactSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values,
    };
  }

  try {
    await deliverContactMessage(env, parsed.data);
    return { status: "success" };
  } catch (error) {
    console.error(`[contact] delivery failed: ${error instanceof DeliveryError ? error.message : "unexpected error"}`);
    return { status: "error", message: UNAVAILABLE, values };
  }
}

// ---------------------------------------------------------------------------

export async function subscribe(_prev: FormState<"email">, formData: FormData): Promise<FormState<"email">> {
  const env = getEnv();
  const values = { email: str(formData, "email") };

  if (env.NEWSLETTER_PROVIDER === "none") {
    return { status: "error", message: "Email sign-up isn’t open yet.", values };
  }

  const spam = checkSubmission(formData);
  if (!spam.ok && spam.reason === "honeypot") {
    console.info("[newsletter] discarded automated submission (honeypot)");
    return { status: "success", message: "Thanks for subscribing!" };
  }
  if (!spam.ok) return { status: "error", message: TOO_QUICK, values };

  if (!limiters.newsletter.hit(await clientKey())) return { status: "error", message: TOO_MANY, values };

  const parsed = newsletterSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  }

  try {
    const result = await subscribeToNewsletter(env, parsed.data.email);
    return {
      status: "success",
      message: result.confirmationRequired
        ? "Almost there! Check your inbox to confirm your subscription."
        : "Thanks for subscribing! Good things are on the way.",
    };
  } catch (error) {
    console.error(`[newsletter] subscribe failed: ${error instanceof DeliveryError ? error.message : "unexpected error"}`);
    return { status: "error", message: UNAVAILABLE, values };
  }
}

// ---------------------------------------------------------------------------

type FeedbackField = "product" | "batch" | "rating" | "topic" | "message" | "name" | "email";

/** Private feedback. Emailed to Bo’s, never published. Food safety reports are flagged urgent. */
export async function submitFeedback(_prev: FormState<FeedbackField>, formData: FormData): Promise<FormState<FeedbackField>> {
  const env = getEnv();
  const values = {
    product: str(formData, "product"),
    batch: str(formData, "batch"),
    rating: str(formData, "rating"),
    topic: str(formData, "topic"),
    message: str(formData, "message"),
    name: str(formData, "name"),
    email: str(formData, "email"),
  };

  if (env.CONTACT_EMAIL_PROVIDER === "none") {
    return { status: "error", message: "Our feedback form isn’t accepting messages yet.", values };
  }

  const spam = checkSubmission(formData);
  if (!spam.ok && spam.reason === "honeypot") {
    console.info("[feedback] discarded automated submission (honeypot)");
    return { status: "success" };
  }
  if (!spam.ok) return { status: "error", message: TOO_QUICK, values };

  if (!limiters.feedback.hit(await clientKey())) return { status: "error", message: TOO_MANY, values };

  const parsed = feedbackSchema.safeParse(values);
  const product = (await getProducts()).find((p) => p.slug === values.product);
  if (!parsed.success || (!product && values.product !== "other")) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors: {
        ...(parsed.success ? {} : fieldErrorsFrom(parsed.error)),
        ...(!product && values.product !== "other" && { product: "Please choose a product." }),
      },
      values,
    };
  }

  try {
    await deliverFeedback(env, parsed.data, product ? `${product.name} ${product.category}` : "Other / not sure");
    if (parsed.data.topic === "food-safety") console.warn("[feedback] food safety report received: check the inbox now");
    return { status: "success" };
  } catch (error) {
    console.error(`[feedback] delivery failed: ${error instanceof DeliveryError ? error.message : "unexpected error"}`);
    return { status: "error", message: UNAVAILABLE, values };
  }
}
