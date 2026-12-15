"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { CloseIcon, MenuIcon } from "@/components/ui/icons";
import { ButtonLink } from "@/components/ui/primitives";
import type { NavItem } from "@/config/navigation";
import { NavList } from "./NavList";

/**
 * Mobile menu built on the native <dialog> element: focus is trapped, the
 * page behind is inert, Escape closes it, and focus returns to the toggle.
 */
export function MobileNav({ items, tagline }: { items: NavItem[]; tagline: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const id = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    document.documentElement.style.overflow = open ? "hidden" : "";
  }, [open]);

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls={id}
        className="-mr-2 inline-flex size-11 items-center justify-center text-cream lg:hidden"
      >
        <MenuIcon className="size-7" />
        <span className="sr-only">Open menu</span>
      </button>

      <dialog
        ref={dialogRef}
        id={id}
        aria-label="Site menu"
        onClose={() => {
          setOpen(false);
          // Safari doesn't focus buttons on click, so the dialog can't restore focus by itself.
          toggleRef.current?.focus();
        }}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-navy-soft p-0 text-cream backdrop:bg-navy/60 open:animate-[fade_0.25s_ease-out_both]"
      >
        <div className="flex min-h-full flex-col px-6 pt-5 pb-10 sm:px-8">
          <div className="flex items-center justify-between">
            <Link href="/" onClick={() => setOpen(false)} className="block">
              <Logo variant="wordmark-cream" alt="Bo’s home" className="h-12 w-auto" />
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="-mr-2 inline-flex size-11 items-center justify-center text-cream"
            >
              <CloseIcon className="size-7" />
              <span className="sr-only">Close menu</span>
            </button>
          </div>

          <nav aria-label="Main menu" className="mt-10">
            <NavList items={items} pathname={pathname} variant="mobile" onNavigate={() => setOpen(false)} />
          </nav>

          <div className="mt-auto pt-12">
            <ButtonLink href="/find-us" onClick={() => setOpen(false)} arrow className="w-full">
              Find Us Locally
            </ButtonLink>
            <p className="mt-8 text-center font-serif text-cream/70 italic">{tagline}</p>
          </div>
        </div>
      </dialog>
    </>
  );
}
