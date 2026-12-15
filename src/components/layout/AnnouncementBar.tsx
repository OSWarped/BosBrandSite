import Link from "next/link";
import { cacheLife } from "next/cache";
import { getActiveAnnouncements } from "@/lib/content";

/**
 * Slim bar showing active announcements from src/content/site.ts.
 * Cached and refreshed hourly so date-windowed announcements start and stop
 * on their own without a redeploy.
 */
export async function AnnouncementBar() {
  "use cache";
  cacheLife("hours");

  const announcements = getActiveAnnouncements();
  if (announcements.length === 0) return null;

  return (
    <aside aria-label="Announcements" className="bg-navy-soft text-cream">
      <ul className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-1 px-6 py-2.5 text-center">
        {announcements.map((a) => (
          <li key={a.id} className="text-[0.8125rem] tracking-[0.08em]">
            {a.href ? (
              <Link
                href={a.href}
                className="underline decoration-gold/60 underline-offset-4 transition-colors hover:text-gold"
              >
                {a.message}
              </Link>
            ) : (
              a.message
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
