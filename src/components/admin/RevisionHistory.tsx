"use client";

import { useState, useTransition } from "react";
import { restoreProductVersion } from "@/app/admin/products/actions";

type Revision = { id: number; changedAt: string; changedBy: string; reason: string };

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

/** Past versions, newest first, each restorable as a draft (nothing goes live until published). */
export function RevisionHistory({ slug, revisions }: { slug: string; revisions: Revision[] }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const restore = (id: number) =>
    startTransition(async () => {
      const result = await restoreProductVersion(slug, id);
      setMessage(
        result.error
          ? { error: true, text: result.error }
          : { error: false, text: "That version is now the draft. Preview it, then publish to make it live." },
      );
    });

  return (
    <div className="space-y-4">
      {message && (
        <p role={message.error ? "alert" : "status"} className={message.error ? "font-semibold text-red-soft" : "font-semibold text-cream"}>
          {message.text}
        </p>
      )}
      <ol className="divide-y divide-cream/10 border-y border-cream/10">
        {revisions.map((r, i) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3 text-sm">
            <span>
              <span className="font-semibold text-cream">{when(r.changedAt)}</span>
              <span className="text-cream/75">
                {" "}
                · {r.changedBy.replace(/^admin:/, "")} · {r.reason}
              </span>
              {i === 0 && <span className="ml-2 label-caps text-[0.7rem] text-cream">Live</span>}
            </span>
            {i > 0 && (
              <button
                type="button"
                disabled={pending}
                onClick={() => restore(r.id)}
                aria-label={`Restore as draft: the version from ${when(r.changedAt)}`}
                className="underline decoration-gold underline-offset-4 hover:text-gold disabled:opacity-60"
              >
                Restore as draft
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
