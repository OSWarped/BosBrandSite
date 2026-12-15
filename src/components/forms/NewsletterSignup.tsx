import { getEnv } from "@/config/env";
import { NewsletterForm } from "./NewsletterForm";

/**
 * Email sign-up lives in the footer, and only once a newsletter provider is
 * configured: until then nothing is shown, so no addresses are collected and
 * lost, and nothing promises a list that doesn't exist yet.
 */
export const newsletterConnected = () =>
  getEnv().NEWSLETTER_PROVIDER !== "none";

/** Footer sign-up (id "newsletter", for links from other pages). Renders nothing until connected. */
export function NewsletterFooter() {
  if (!newsletterConnected()) return null;
  return (
    <div
      id="newsletter"
      className="grid scroll-mt-28 gap-6 text-cream md:grid-cols-2 md:items-end"
    >
      <div>
        <h2 className="font-serif text-title">Stay in the loop.</h2>
        <p className="mt-3 max-w-md text-cream/75">
          New flavors, market dates and recipes from Bo’s, now and then.
        </p>
      </div>
      <NewsletterForm tone="dark" />
    </div>
  );
}
