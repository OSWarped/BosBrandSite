import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { NewsletterForm } from "./NewsletterForm";
import { home } from "@/content/home";

/**
 * Email signup. Shows the working form once a newsletter provider is
 * configured; until then it says plainly that sign-up isn't open, so no
 * email addresses are collected and lost.
 */
const newsletterConnected = () => getEnv().NEWSLETTER_PROVIDER !== "none";

function NotYetOpen({ className }: { className?: string }) {
  return (
    <p className={className}>
      Email sign-up opens soon. In the meantime,{" "}
      <Link href="/find-us" className="underline underline-offset-4 hover:text-red">
        find us locally
      </Link>
      .
    </p>
  );
}

/** Full-width homepage section. */
export function NewsletterSection() {
  const copy = home.newsletter;
  return (
    <section aria-labelledby="newsletter-title" className="bg-cream-deep py-24 lg:py-28">
      <Container className="grid items-center gap-12 lg:grid-cols-12">
        <div className="hidden justify-center lg:col-span-3 lg:flex">
          <Logo variant="badge" alt="" className="w-48 -rotate-3" />
        </div>
        <div className="lg:col-span-5">
          <h2 id="newsletter-title" className="text-headline">
            {copy.heading}
          </h2>
          <p className="mt-6 text-lede text-ink-muted">{copy.lede}</p>
        </div>
        <div className="lg:col-span-4">
          <ul className="space-y-3">
            {copy.interests.map((interest) => (
              <li key={interest} className="flex items-baseline gap-3">
                <span aria-hidden="true" className="size-1.5 shrink-0 translate-y-[-2px] rotate-45 bg-red" />
                {interest}
              </li>
            ))}
          </ul>
          <div className="mt-8">
            {newsletterConnected() ? <NewsletterForm tone="light" /> : <NotYetOpen className="text-sm text-ink-muted" />}
          </div>
        </div>
      </Container>
    </section>
  );
}

/** Compact footer version. */
export function NewsletterFooter() {
  return (
    <div className="grid gap-6 text-cream md:grid-cols-2 md:items-end">
      <div>
        <h2 className="font-serif text-title">Stay in the loop.</h2>
        <p className="mt-3 max-w-md text-cream/75">
          New flavors, farmers market dates, recipes and news from Bo’s, straight to your inbox.
        </p>
      </div>
      {newsletterConnected() ? (
        <NewsletterForm tone="dark" />
      ) : (
        <NotYetOpen className="text-sm text-cream/70 md:text-right [&_a:hover]:text-gold" />
      )}
    </div>
  );
}
