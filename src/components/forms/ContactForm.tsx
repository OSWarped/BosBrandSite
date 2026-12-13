import Link from "next/link";
import { inquiryCategories } from "@/content/contact";
import { SelectField, TextAreaField, TextField } from "./fields";

/**
 * Contact form layout. Stage 6 connects it to a server action with
 * validation, spam protection and email delivery. Until then the submit
 * button is disabled and the form says so, so no message is ever lost.
 */
export function ContactForm({ connected = false }: { connected?: boolean }) {
  return (
    <form className="space-y-8" aria-describedby={connected ? undefined : "contact-not-connected"}>
      <div className="grid gap-8 sm:grid-cols-2">
        <TextField id="name" label="Your name" required autoComplete="name" maxLength={120} disabled={!connected} />
        <TextField id="email" label="Email" type="email" required autoComplete="email" maxLength={254} disabled={!connected} />
      </div>
      <SelectField
        id="category"
        label="What’s this about?"
        required
        options={inquiryCategories}
        placeholder="Choose a topic"
        defaultValue=""
        disabled={!connected}
      />
      <TextField
        id="organization"
        label="Business or market name"
        autoComplete="organization"
        maxLength={160}
        hint="Helpful for wholesale, retail and farmers market inquiries."
        disabled={!connected}
      />
      <TextAreaField id="message" label="Message" required maxLength={5000} rows={6} disabled={!connected} />

      <p className="text-sm text-ink-muted">
        We’ll only use your details to reply to your message. See our{" "}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-red">
          Privacy Policy
        </Link>
        .
      </p>

      {!connected && (
        <p id="contact-not-connected" role="note" className="border-l-2 border-red bg-paper px-5 py-4 text-ink-muted">
          Our contact form isn’t accepting messages yet. Please check back soon.
        </p>
      )}

      <button
        type="submit"
        disabled={!connected}
        className="inline-flex min-h-12 items-center justify-center rounded-xs border border-red bg-red px-8 py-3 text-[0.8125rem] font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-red-deep disabled:cursor-not-allowed disabled:opacity-50"
      >
        Send message
      </button>
    </form>
  );
}
