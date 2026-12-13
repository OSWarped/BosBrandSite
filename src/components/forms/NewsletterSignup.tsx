import Link from "next/link";
import { cx } from "@/components/ui/primitives";

/**
 * Email signup. Stage 3 renders the layout only; the working form (server
 * action, consent, spam protection, provider adapter) arrives in Stage 6.
 * Until a newsletter provider is configured it states plainly that sign-up
 * isn't open yet, so no email addresses are collected and lost.
 */
export function NewsletterSignup({ variant }: { variant: "footer" | "section" }) {
  const dark = variant === "footer";
  return (
    <div className={cx("grid gap-6 md:grid-cols-2 md:items-end", dark ? "text-cream" : "text-navy")}>
      <div>
        <h2 className="font-serif text-title">Good Things Are Spreading.</h2>
        <p className={cx("mt-3 max-w-md", dark ? "text-cream/75" : "text-ink-muted")}>
          New flavors, farmers market dates, recipes and news from Bo’s, straight to your inbox.
        </p>
      </div>
      <p className={cx("text-sm md:text-right", dark ? "text-cream/70" : "text-ink-muted")}>
        Email sign-up opens soon. In the meantime,{" "}
        <Link href="/find-us" className="underline underline-offset-4 hover:text-gold">
          find us locally
        </Link>
        .
      </p>
    </div>
  );
}
