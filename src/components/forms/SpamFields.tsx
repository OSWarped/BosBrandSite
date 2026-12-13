"use client";

import { useEffect, useRef } from "react";
import { HONEYPOT_FIELD, STARTED_AT_FIELD } from "@/lib/forms/spam";

/**
 * Invisible anti-spam fields: a honeypot people never see, and the time the
 * form first appeared (written in the browser, since pages are pre-rendered).
 * The timestamp is recorded once per visit and restored after React resets or
 * remounts the form, so a person correcting an error is never mistaken for a bot.
 */
let firstSeen: string | null = null;

export function SpamFields() {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    firstSeen ??= String(Date.now());
    el.value = firstSeen;

    const restore = () => setTimeout(() => (el.value = firstSeen ?? ""), 0);
    el.form?.addEventListener("reset", restore);
    return () => el.form?.removeEventListener("reset", restore);
  }, []);

  return (
    <>
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${HONEYPOT_FIELD}-field`}>Leave this field empty</label>
        <input id={`${HONEYPOT_FIELD}-field`} name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <input ref={input} type="hidden" name={STARTED_AT_FIELD} defaultValue="" />
    </>
  );
}
