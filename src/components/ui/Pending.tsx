import type { ReactNode } from "react";
import type { Verifiable } from "@/content/schema";

const isDev = process.env.NODE_ENV === "development";

type PendingProps<T> = {
  value: Verifiable<T>;
  /** Shown publicly while the value is pending, e.g. “Pricing coming soon”. */
  fallback: ReactNode;
  children: (value: T) => ReactNode;
};

/**
 * Renders a verified business fact, or a neutral fallback while it is
 * pending. In development only, a pending value's draft is shown with a
 * prominent badge so it can be reviewed — it never reaches production.
 */
export function Pending<T>({ value, fallback, children }: PendingProps<T>) {
  if (value.status === "verified") return <>{children(value.value)}</>;

  if (isDev) {
    return (
      <span className="block outline-2 outline-offset-4 outline-red/60 outline-dashed">
        <DevBadge>Pending: {value.note}</DevBadge>
        {value.draft !== undefined ? children(value.draft) : fallback}
      </span>
    );
  }
  return <>{fallback}</>;
}

/** Development-only marker. Renders nothing in production. */
export function DevBadge({ children }: { children: ReactNode }) {
  if (!isDev) return null;
  return (
    <span className="mb-2 inline-block bg-red px-2 py-0.5 font-sans text-[0.6875rem] font-semibold tracking-wider text-cream uppercase">
      {children}
    </span>
  );
}
