"use client";

import Link from "next/link";
import { BagIcon } from "@/components/ui/icons";
import { useBag } from "@/lib/commerce/bag-store";

/** Header bag link with an item count. Only rendered while commerce is on. */
export function BagLink() {
  const count = useBag().reduce((sum, line) => sum + line.quantity, 0);
  const label = count === 0 ? "Shopping bag, empty" : `Shopping bag, ${count} ${count === 1 ? "item" : "items"}`;

  return (
    <Link
      href="/cart"
      aria-label={label}
      className="relative inline-flex size-11 items-center justify-center text-cream transition-colors hover:text-gold"
    >
      <BagIcon className="size-6" />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-0.5 flex min-w-5 items-center justify-center rounded-full bg-red px-1 text-[0.6875rem] leading-5 font-semibold text-cream"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
