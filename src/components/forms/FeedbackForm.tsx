"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { submitFeedback } from "@/app/actions/forms";
import { feedbackTopics, initialFormState } from "@/lib/forms/schemas";
import { SelectField, TextAreaField, TextField } from "./fields";
import { SpamFields } from "./SpamFields";

type Props = {
  connected: boolean;
  products: { value: string; label: string }[];
  /** Product preselected from a link (e.g. ?product=the-original). */
  initialProduct?: string;
};

/**
 * Private feedback, emailed to Bo’s and never published. Shown disabled
 * (with a note) while no email provider is configured.
 */
export function FeedbackForm({ connected, products, initialProduct }: Props) {
  const [state, action, pending] = useActionState(submitFeedback, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};
  const productOptions = [...products, { value: "other", label: "Other / not sure" }];
  const preselect = products.some((p) => p.value === initialProduct) ? initialProduct : "";

  useEffect(() => {
    if (state.status === "success") successRef.current?.focus();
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
        <p className="label-caps text-gold">Feedback sent</p>
        <h2 className="mt-4 font-serif text-headline">Thank you!</h2>
        <p className="mt-4 text-lede text-cream/75">We read every message. If you left your email, we’ll be in touch if we have questions.</p>
      </div>
    );
  }

  const disabled = !connected || pending;

  return (
    <form
      ref={formRef}
      action={action}
      noValidate
      key={JSON.stringify(values)}
      className="space-y-8"
      aria-describedby={connected ? undefined : "feedback-not-connected"}
    >
      {state.status === "error" && state.message && (
        <p data-form-error tabIndex={-1} role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft focus:outline-none">
          {state.message}
        </p>
      )}

      <div className="grid gap-8 sm:grid-cols-2">
        <SelectField
          id="product"
          label="Product"
          required
          options={productOptions}
          placeholder="Choose a product"
          defaultValue={values.product ?? preselect}
          error={errors.product}
          disabled={!connected}
        />
        <TextField
          id="batch"
          label="Batch number"
          maxLength={40}
          hint="Printed on the jar label, if you have it."
          defaultValue={values.batch}
          error={errors.batch}
          disabled={!connected}
        />
      </div>

      <SelectField
        id="topic"
        label="What’s this about?"
        required
        options={feedbackTopics}
        placeholder="Choose a topic"
        defaultValue={values.topic ?? ""}
        error={errors.topic}
        disabled={!connected}
      />

      <fieldset disabled={!connected}>
        <legend className="label-caps text-[0.75rem]">
          How would you rate it?
          <span className="ml-2 font-normal tracking-normal normal-case text-cream/75">(optional)</span>
        </legend>
        <div className="mt-3 flex flex-wrap gap-3">
          {["1", "2", "3", "4", "5"].map((n) => (
            <label key={n} className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xs border border-cream/30 px-4 has-checked:border-cream has-checked:bg-navy-raised">
              <input type="radio" name="rating" value={n} defaultChecked={values.rating === n} className="accent-gold" />
              <span>
                {n}
                <span className="sr-only"> out of 5</span>
              </span>
            </label>
          ))}
        </div>
        {errors.rating && <p className="mt-2 text-sm font-semibold text-red-soft">{errors.rating}</p>}
      </fieldset>

      <TextAreaField id="message" label="Your feedback" required maxLength={5000} rows={6} defaultValue={values.message} error={errors.message} disabled={!connected} />

      <div className="grid gap-8 sm:grid-cols-2">
        <TextField id="name" label="Your name" autoComplete="name" maxLength={120} defaultValue={values.name} error={errors.name} disabled={!connected} />
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          maxLength={254}
          hint="Only if you’d like a reply."
          defaultValue={values.email}
          error={errors.email}
          disabled={!connected}
        />
      </div>

      <SpamFields />

      <p className="text-sm text-cream/75">
        Your feedback goes privately to the Bo’s family and is never published. See our{" "}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-gold">
          Privacy Policy
        </Link>
        .
      </p>

      {!connected && (
        <p id="feedback-not-connected" role="note" className="border-l-2 border-red bg-navy-soft px-5 py-4 text-cream/75">
          Our feedback form isn’t accepting messages yet. Please check back soon.
        </p>
      )}

      <button
        type="submit"
        disabled={disabled}
        aria-disabled={disabled}
        className="inline-flex min-h-12 items-center justify-center rounded-xs border border-red bg-red px-8 py-3 text-[0.8125rem] font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-red-deep disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Sending…" : "Send feedback"}
      </button>
    </form>
  );
}
