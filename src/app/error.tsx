"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Error boundary for unexpected runtime errors. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Hook point for an error-reporting service (e.g. Sentry), if one is added later.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-6 py-24 text-center lg:py-32">
      <p className="label-caps text-gold">Something went wrong</p>
      <h1 className="mt-5 font-display text-headline">We’ve hit a snag.</h1>
      <p className="mt-6 text-lede text-cream/75">
        Sorry about that. Please try again, and if the problem continues, come back a little later.
      </p>
      <div className="mt-10 flex flex-wrap justify-center gap-4">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex min-h-12 items-center rounded-xs border border-red bg-red px-7 py-3 text-[0.8125rem] font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-red-deep"
        >
          Try again
        </button>
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-xs border border-cream px-7 py-3 text-[0.8125rem] font-semibold tracking-[0.14em] uppercase transition-colors hover:bg-navy hover:text-cream"
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
