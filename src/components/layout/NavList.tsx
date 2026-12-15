"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/config/navigation";
import { cx } from "@/components/ui/primitives";

export const isActive = (href: string, pathname: string | null) =>
  pathname !== null && (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

type NavListProps = {
  items: NavItem[];
  pathname?: string | null;
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
};

export function NavList({ items, pathname = null, variant, onNavigate }: NavListProps) {
  return (
    <ul className={variant === "desktop" ? "flex items-center gap-8 xl:gap-10" : "flex flex-col"}>
      {items.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                variant === "desktop"
                  ? "relative py-2 text-[0.9375rem] font-medium tracking-wide text-cream transition-colors hover:text-gold after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:bg-red after:transition-transform after:duration-300"
                  : "block border-b border-cream/15 py-5 font-serif text-3xl text-cream transition-colors hover:text-gold",
                variant === "desktop" && (active ? "after:scale-x-100" : "after:scale-x-0 hover:after:scale-x-100"),
                variant === "mobile" && active && "text-gold",
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Desktop nav with the current page highlighted. */
export function ActiveNavList(props: Omit<NavListProps, "pathname">) {
  const pathname = usePathname();
  return <NavList {...props} pathname={pathname} />;
}
