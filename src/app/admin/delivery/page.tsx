import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SettingsForm } from "@/components/admin/delivery/SettingsForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { fulfillment as startingSettings } from "@/content/fulfillment";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { BOOK_AHEAD_CHOICES, currentSettings, missingSettings, settingsToValues } from "@/lib/admin/fulfillment-editor";
import { formatCents } from "@/lib/commerce/catalog";
import { fulfillmentOptions, texasClock } from "@/lib/commerce/fulfillment";
import { fulfillmentHistory, readPickupDates, readPlaces, readZipAreas } from "@/lib/db/fulfillment-store";
import { readMarkets } from "@/lib/db/market-store";
import { formatTime } from "@/lib/format";
import { formatMiles } from "@/lib/geo/distance";

export const metadata: Metadata = { title: "Delivery and pickup" };

export default function DeliveryAdminPage({ searchParams }: PageProps<"/admin/delivery">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Delivery and pickup" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Settings searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const note = "border-l-2 border-gold bg-navy-soft px-5 py-4 text-sm text-cream/75";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

async function Settings({ searchParams }: { searchParams: PageProps<"/admin/delivery">["searchParams"] }) {
  await requireAdmin();
  const { deleted } = await searchParams;
  const db = getAdminDatabase();
  const settings = currentSettings(db, startingSettings);
  const places = readPlaces(db);
  const dates = readPickupDates(db);
  const now = new Date();
  // What checkout would offer if everything were switched on: a preview.
  const preview = fulfillmentOptions({ commerce: true, localDelivery: true, localPickup: true }, { settings, places, dates }, now);
  const missing = missingSettings(settings);
  const today = texasClock(now).date;
  const markets = new Map(readMarkets(db).map((m) => [m.id, m.name]));
  const history = fulfillmentHistory(db, null, 10);
  const fromFiles = getEnv().PRODUCT_SOURCE !== "database";
  const zips = settings.localDelivery.zipCodes;
  const outlines = zips.status === "verified" ? readZipAreas(db, zips.value).flatMap((a) => (a.geometry ? [a.geometry] : [])) : [];

  const off = [
    !features.commerce && "Online ordering is off, so customers don’t see any of this yet.",
    features.commerce && !features.localDelivery && "Delivery is switched off on the server (FEATURE_LOCAL_DELIVERY).",
    features.commerce && !features.localPickup && "Pickup is switched off on the server (FEATURE_LOCAL_PICKUP).",
  ].filter(Boolean);

  return (
    <div className="space-y-14">
      <p>
        <Link href="/admin" className={link}>
          Products
        </Link>
      </p>
      {typeof deleted === "string" && (
        <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
          Deleted {deleted.slice(0, 80)}. Its history is kept.
        </p>
      )}
      {fromFiles && (
        <p role="note" className={note}>
          The public site reads delivery and pickup from <code>src/content/fulfillment.ts</code> (PRODUCT_SOURCE=files). This
          page edits the database.
        </p>
      )}
      {off.map((text) => (
        <p key={String(text)} role="note" className={note}>
          {text}
        </p>
      ))}

      <section aria-labelledby="preview-title" className="space-y-4">
        <h2 id="preview-title" className="font-display text-headline">
          What customers can choose now
        </h2>
        {(missing.both.length > 0 || missing.delivery.length > 0) && (
          <p className={note}>
            <strong className="text-cream">Not confirmed yet:</strong> {[...missing.both, ...missing.delivery].join(", ")}.{" "}
            {missing.both.length > 0 ? "Nothing is offered until the order deadline is set." : "Delivery isn’t offered until these are filled in."}
          </p>
        )}
        <div className="grid gap-8 md:grid-cols-2">
          <div>
            <h3 className="font-serif text-title">Delivery</h3>
            {preview.delivery ? (
              <div className="mt-3 space-y-2 text-sm">
                <p className="text-cream/75">
                  {preview.delivery.zipCodes.length} ZIP code{preview.delivery.zipCodes.length === 1 ? "" : "s"} within{" "}
                  {formatMiles(preview.delivery.miles)},{" "}
                  {preview.delivery.feeCents > 0 ? `${formatCents(preview.delivery.feeCents)} fee` : "free"}
                  {preview.delivery.minimumOrderCents > 0 && `, ${formatCents(preview.delivery.minimumOrderCents)} minimum`}.
                  {preview.cutoff && ` Orders close at ${formatTime(preview.cutoff)} the day before.`}
                </p>
                {preview.delivery.dates.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5">
                    {preview.delivery.dates.map((d) => (
                      <li key={d.date}>{d.label}</li>
                    ))}
                  </ul>
                ) : (
                  <p>No delivery dates in the next {settings.bookAheadWeeks} weeks.</p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-cream/75">Not offered.</p>
            )}
          </div>
          <div>
            <h3 className="font-serif text-title">Pickup</h3>
            {preview.pickup.length > 0 ? (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                {preview.pickup.map((p) => (
                  <li key={p.id}>
                    {p.when}, {p.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-cream/75">
                {settings.pickupEnabled ? "No pickups open for orders. Add pickup dates at a place below." : "Not offered."}
              </p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="places-title" className="space-y-4">
        <h2 id="places-title" className="font-display text-headline">
          Pickup places
        </h2>
        <p className="text-cream/75">Public places only: their addresses are shown on the website.</p>
        <p>
          <Link href="/admin/delivery/places/new" className={buttonClass("primary")}>
            New pickup place
          </Link>
        </p>
        {places.length === 0 ? (
          <p className="text-cream/75">No pickup places yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
              <caption className="sr-only">Pickup places</caption>
              <thead>
                <tr className="border-b border-cream/20">
                  <th scope="col" className="py-3 pr-4">Place</th>
                  <th scope="col" className="py-3 pr-4">Offered</th>
                  <th scope="col" className="py-3 pr-4">Upcoming pickups</th>
                  <th scope="col" className="py-3">Pin</th>
                </tr>
              </thead>
              <tbody>
                {places.map((p) => (
                  <tr key={p.id} className="border-b border-cream/10 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold text-cream">
                      <Link href={`/admin/delivery/places/${p.id}`} className={link}>
                        {p.name}
                      </Link>
                      <span className="block font-normal text-cream/75">
                        {p.address.street}, {p.address.city}
                        {p.marketId && markets.has(p.marketId) && ` · at ${markets.get(p.marketId)}`}
                      </span>
                    </th>
                    <td className="py-3 pr-4">{p.status === "published" ? "Shown" : "Hidden"}</td>
                    <td className="py-3 pr-4">{dates.filter((d) => d.placeId === p.id && d.date > today && d.status === "scheduled").length}</td>
                    <td className="py-3">{p.pin ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="settings-title" className="max-w-2xl space-y-6">
        <h2 id="settings-title" className="font-display text-headline">
          Settings
        </h2>
        <SettingsForm initial={settingsToValues(settings)} weekChoices={BOOK_AHEAD_CHOICES} outlines={outlines} />
      </section>

      {history.length > 0 && (
        <section aria-labelledby="history-title" className="space-y-4">
          <h2 id="history-title" className="font-serif text-title">
            Settings history
          </h2>
          <ol className="space-y-3 text-sm">
            {history.map((r) => (
              <li key={r.id} className="border-l-2 border-cream/20 pl-4">
                <p>{r.reason}</p>
                <p className="text-cream/75">
                  {when(r.changedAt)}, {r.changedBy.replace(/^admin:/, "")}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
