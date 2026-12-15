"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef } from "react";
import { subscribe } from "@/app/actions/forms";
import { cx } from "@/components/ui/primitives";
import { trackEvent } from "@/lib/analytics";
import { initialFormState } from "@/lib/forms/schemas";
import { SpamFields } from "./SpamFields";

/** Email sign-up, validated and delivered by the `subscribe` server action. */
export function NewsletterForm({ tone }: { tone: "light" | "dark" }) {
  const [state, action, pending] = useActionState(subscribe, initialFormState);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const dark = tone === "dark";
  const error = state.fieldErrors?.email ?? (state.status === "error" ? state.message : undefined);

  useEffect(() => {
    if (state.status === "success") {
      statusRef.current?.focus();
      trackEvent({ name: "newsletter_signup", props: { placement: dark ? "footer" : "section" } });
    }
    if (state.status === "error") inputRef.current?.focus();
  }, [state, dark]);

  if (state.status === "success") {
    return (
      <p ref={statusRef} tabIndex={-1} role="status" className={cx("font-serif text-xl focus:outline-none", dark ? "text-cream" : "text-cream")}>
        {state.message}
      </p>
    );
  }

  return (
    <form action={action} noValidate className="relative" key={state.values?.email ?? ""}>
      <label htmlFor={`${id}-email`} className={cx("label-caps text-[0.75rem]", dark ? "text-cream" : "text-cream")}>
        Email address
      </label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          ref={inputRef}
          id={`${id}-email`}
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={254}
          defaultValue={state.values?.email}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${error ? `${id}-error ` : ""}${id}-consent`}
          className={cx(
            "min-h-12 w-full rounded-xs border px-4 py-3 sm:max-w-sm",
            dark
              ? "border-cream/40 bg-navy-soft text-cream placeholder:text-cream/60 focus:border-cream"
              : "border-cream/40 bg-navy-soft text-cream placeholder:text-cream/50 focus:border-cream",
            "aria-[invalid=true]:border-red-soft",
          )}
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xs border border-red bg-red px-7 py-3 text-[0.8125rem] font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-red-deep disabled:opacity-60"
        >
          {pending ? "Subscribing…" : "Subscribe"}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={cx("mt-2 text-sm font-semibold", dark ? "text-cream" : "text-red-soft")}>
          {dark && <span aria-hidden="true" className="mr-2 inline-block size-1.5 rotate-45 bg-red align-middle" />}
          {error}
        </p>
      )}
      <SpamFields />
      <p id={`${id}-consent`} className={cx("mt-3 text-sm", dark ? "text-cream/70" : "text-cream/75")}>
        By subscribing, you agree to receive marketing emails from Bo’s. Unsubscribe at any time. See our{" "}
        <Link href="/privacy" className={cx("underline underline-offset-4", dark ? "hover:text-gold" : "hover:text-gold")}>
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  );
}
