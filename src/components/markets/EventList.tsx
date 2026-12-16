import { MapPinIcon } from "@/components/ui/icons";
import { cx } from "@/components/ui/primitives";
import type { Market, MarketEvent } from "@/content/schema";
import { directionsFor } from "@/lib/content";
import { formatEventDate, formatTimeRange } from "@/lib/format";

type Event = MarketEvent & { market: Market };

const STATUS_LABEL = { cancelled: "Cancelled", tentative: "Tentative", scheduled: null } as const;

/** Upcoming market dates. Cancelled events stay listed so the cancellation is announced. */
export function EventList({ events, tone = "light" }: { events: Event[]; tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  return (
    <ol className={cx("divide-y border-y", dark ? "divide-cream/15 border-cream/15" : "divide-cream/15 border-cream/15")}>
      {events.map((e) => {
        const cancelled = e.status === "cancelled";
        const status = STATUS_LABEL[e.status];
        return (
          <li key={e.id} className="grid gap-2 py-6 sm:grid-cols-[12rem_1fr_auto] sm:items-baseline sm:gap-8">
            <p className={cx("font-serif text-xl", cancelled && "line-through decoration-red")}>
              <time dateTime={e.date}>{formatEventDate(e.date)}</time>
            </p>
            <div>
              <p className={cx("font-semibold", cancelled && "line-through decoration-red")}>{e.market.name}</p>
              <p className={dark ? "text-cream/75" : "text-cream/75"}>
                {formatTimeRange(e.startTime, e.endTime)} · {e.market.address.city}, {e.market.address.state}
              </p>
              {(status || e.note) && (
                <p className="mt-1 text-sm">
                  {status && <span className={cx("label-caps mr-2 text-[0.6875rem]", dark ? "text-gold" : "text-red-soft")}>{status}</span>}
                  {e.note}
                </p>
              )}
            </div>
            {!cancelled && (
              <a
                href={directionsFor(e.market)}
                target="_blank"
                rel="noopener noreferrer"
                className={cx("inline-flex items-center gap-2 text-sm underline underline-offset-4", dark ? "hover:text-gold" : "hover:text-gold")}
              >
                <MapPinIcon className="size-4" />
                Directions<span className="sr-only"> to {e.market.name} (opens in a new tab)</span>
              </a>
            )}
          </li>
        );
      })}
    </ol>
  );
}
