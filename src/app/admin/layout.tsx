import type { Metadata } from "next";
import type { ReactNode } from "react";

/** The private admin area: never indexed, never cached. Reachability is enforced in src/proxy.ts. */
export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | Bo’s admin" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="bg-cream">{children}</div>;
}
