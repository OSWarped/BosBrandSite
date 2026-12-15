"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { submitContact } from "@/app/actions/forms";
import { inquiryCategories } from "@/content/contact";
import { trackEvent } from "@/lib/analytics";
import { initialFormState } from "@/lib/forms/schemas";
import { SelectField, TextAreaField, TextField } from "./fields";
import { SpamFields } from "./SpamFields";

/**
 * Contact form. Validated and delivered by the `submitContact` server action.
 * When no email provider is configured it is shown disabled, with a note,
 * so no message is ever silently lost.
 */
export function ContactForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState(submitContact, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const submittedCategory = useRef("");
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};

  // Move focus to the result so keyboard and screen-reader users hear it.
  useEffect(() => {
    if (state.status === "success") {
      successRef.current?.focus();
      trackEvent({ name: "contact_submitted", props: { category: submittedCategory.current } });
    }
    if (state.status === "error") {
      const target =
        formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']") ??
        formRef.current?.querySelector<HTMLElement>("[data-form-error]");
      target?.focus();
    }
  }, [state]);

  if (state.status === "success") {
    return (
      <div ref={successRef} tabIndex={-1} role="status" className="border border-gold/60 bg-navy-soft p-10 focus:outline-none">
        <p className="label-caps text-gold">Message sent</p>
        <h2 className="mt-4 font-serif text-headline">Thank you!</h2>
        <p className="mt-4 text-lede text-cream/75">We’ve received your message and will get back to you soon.</p>
      </div>
    );
  }

  const disabled = !connected || pending;

  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={(e) => {
        submittedCategory.current = String(new FormData(e.currentTarget).get("category") ?? "");
      }}
      noValidate
      key={JSON.stringify(values)}
      className="relative space-y-8"
      aria-describedby={connected ? undefined : "contact-not-connected"}
    >
      {state.status === "error" && state.message && (
        <p data-form-error tabIndex={-1} role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft focus:outline-none">
          {state.message}
        </p>
      )}

      <div className="grid gap-8 sm:grid-cols-2">
        <TextField id="name" label="Your name" required autoComplete="name" maxLength={120} defaultValue={values.name} error={errors.name} disabled={!connected} />
        <TextField id="email" label="Email" type="email" required autoComplete="email" maxLength={254} defaultValue={values.email} error={errors.email} disabled={!connected} />
      </div>
      <SelectField
        id="category"
        label="What’s this about?"
        required
        options={inquiryCategories}
        placeholder="Choose a topic"
        defaultValue={values.category ?? ""}
        error={errors.category}
        disabled={!connected}
      />
      <TextField
        id="organization"
        label="Business or market name"
        autoComplete="organization"
        maxLength={160}
        hint="Helpful for wholesale, retail and farmers market inquiries."
        defaultValue={values.organization}
        error={errors.organization}
        disabled={!connected}
      />
      <TextAreaField id="message" label="Message" required maxLength={5000} rows={6} defaultValue={values.message} error={errors.message} disabled={!connected} />

      <SpamFields />

      <p className="text-sm text-cream/75">
        We’ll only use your details to reply to your message. See our{" "}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-gold">
          Privacy Policy
        </Link>
        .
      </p>

      {!connected && (
        <p id="contact-not-connected" role="note" className="border-l-2 border-red bg-navy-soft px-5 py-4 text-cream/75">
          Our contact form isn’t accepting messages yet. Please check back soon.
        </p>
      )}

      <button
        type="submit"
        disabled={disabled}
        aria-disabled={disabled}
        className="inline-flex min-h-12 items-center justify-center rounded-xs border border-red bg-red px-8 py-3 text-[0.8125rem] font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-red-deep disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
