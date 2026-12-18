import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SaleForm } from "@/components/admin/sales/SaleForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { formatCents } from "@/lib/commerce/catalog";
import { SalesLimitError, otherSalesCents, salesStatus, websiteSalesCents } from "@/lib/commerce/revenue";
import { getStripe } from "@/lib/commerce/stripe";
import { todayInTexas } from "@/lib/content";
import { readMarkets } from "@/lib/db/market-store";
import { orderSales, orderSalesYears } from "@/lib/db/order-store";
import { readSalesEntries, salesHistory, salesLogCents, salesYears } from "@/lib/db/sales-store";
import { formatEventDate } from "@/lib/format";
import { ANNUAL_SALES_LIMIT_CENTS } from "@/lib/regulatory";

export const metadata: Metadata = { title: "Sales" };

export default function SalesPage({ searchParams }: PageProps<"/admin/sales">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Sales" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <SalesLog searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));
const note = "border-l-2 border-gold bg-navy-soft px-5 py-4";

type Line = { label: string; cents: number | null; detail: string };

/** The year's website sales, from Stripe, when selling online is on. */
async function websiteLine(year: number): Promise<Line> {
  if (!features.commerce) return { label: "Website", cents: 0, detail: "Online sales are off." };
  try {
    return { label: "Website", cents: await websiteSalesCents(getStripe(), year), detail: "From Stripe, before refunds." };
  } catch {
    return { label: "Website", cents: null, detail: "Stripe couldn’t be reached, so checkout is paused too." };
  }
}

/** OTHER_SALES_YTD, which checkout adds to the log if it's set. */
function settingLine(year: number, current: boolean): Line | null {
  const value = getEnv().OTHER_SALES_YTD;
  if (!value) return null;
  const label = "Server setting OTHER_SALES_YTD";
  try {
    return { label, cents: otherSalesCents(value, year), detail: "Added on top of the log. Remove it once those sales are in the log, or they count twice." };
  } catch (error) {
    if (!current || !(error instanceof SalesLimitError)) return null;
    return { label, cents: null, detail: `It’s set for another year, so checkout is paused. Remove it, or update it.` };
  }
}

async function SalesLog({ searchParams }: { searchParams: PageProps<"/admin/sales">["searchParams"] }) {
  await requireAdmin();
  const { year: yearParam, updated, removed } = await searchParams;
  const db = getAdminDatabase();
  const today = todayInTexas();
  const thisYear = Number(today.slice(0, 4));
  const years = [...new Set([thisYear, ...salesYears(db), ...orderSalesYears(db)])].sort((a, b) => b - a);
  const requested = Number(yearParam);
  const year = years.includes(requested) ? requested : thisYear;
  const current = year === thisYear;

  const entries = readSalesEntries(db, year);
  const orders = orderSales(db, year);
  const lines: Line[] = [
    { label: "Sales log", cents: salesLogCents(db, year), detail: `${entries.length} ${entries.length === 1 ? "entry" : "entries"}.` },
    {
      label: "Orders",
      cents: orders.reduce((sum, o) => sum + o.amountCents, 0),
      detail: `${orders.length} ${orders.length === 1 ? "order" : "orders"} from the order board, counted once paid or handed over.`,
    },
    await websiteLine(year),
  ];
  const setting = settingLine(year, current);
  if (setting) lines.push(setting);
  const known = lines.every((l) => l.cents !== null);
  const total = lines.reduce((sum, l) => sum + (l.cents ?? 0), 0);
  const status = salesStatus(year, total);
  const percent = Math.min(100, (total / ANNUAL_SALES_LIMIT_CENTS) * 100);

  const markets = readMarkets(db).map((m) => ({ value: m.id, label: m.status === "draft" ? `${m.name} (hidden)` : m.name }));
  const history = salesHistory(db, { limit: 15 });

  return (
    <div className="space-y-12">
      <p>
        <Link href="/admin" className={link}>
          Products
        </Link>
      </p>
      {updated === "1" && (
        <p role="status" className={note}>
          Saved.
        </p>
      )}
      {removed === "1" && (
        <p role="status" className={note}>
          Removed from the log. Its history is kept.
        </p>
      )}

      <section aria-labelledby="total-title" className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 id="total-title" className="font-display text-headline">
            {year} total
          </h2>
          {years.length > 1 && (
            <nav aria-label="Year" className="flex flex-wrap gap-4 text-sm">
              {years.map((y) =>
                y === year ? (
                  <span key={y} aria-current="page" className="font-semibold text-cream">
                    {y}
                  </span>
                ) : (
                  <Link key={y} href={`/admin/sales?year=${y}`} className={link}>
                    {y}
                  </Link>
                ),
              )}
            </nav>
          )}
        </div>
        <p className="text-cream/75">
          Sales count toward the Texas cottage food limit on gross sales for the calendar year. Checkout adds these up
          before every order and stops taking orders that would go over.
        </p>
        <dl className="divide-y divide-cream/10 border-y border-cream/10 text-sm">
          {lines.map((l) => (
            <div key={l.label} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]">
              <dt>
                <span className="font-semibold text-cream">{l.label}</span>
                <span className="block text-cream/75">{l.detail}</span>
              </dt>
              <dd className="font-semibold tabular-nums sm:text-right">{l.cents === null ? "Unknown" : formatCents(l.cents)}</dd>
            </div>
          ))}
          <div className="grid gap-1 py-3 text-base sm:grid-cols-[1fr_auto]">
            <dt className="font-semibold text-cream">Total</dt>
            <dd className="font-display text-title tabular-nums sm:text-right">
              {known ? formatCents(total) : `At least ${formatCents(total)}`}
            </dd>
          </div>
        </dl>
        <div className="space-y-2">
          <div
            role="img"
            aria-label={`${percent.toFixed(1)}% of the ${formatCents(ANNUAL_SALES_LIMIT_CENTS)} limit`}
            className="h-3 w-full bg-navy-soft"
          >
            <div className="h-full bg-gold" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-sm text-cream/75">
            {percent.toFixed(1)}% of {formatCents(ANNUAL_SALES_LIMIT_CENTS)}.{" "}
            <strong className="text-cream">The limit isn’t confirmed for {year} yet:</strong> $150,000 is the starting figure
            in the law, which is adjusted for inflation. Confirm this year’s figure before selling online.
          </p>
          {status.threshold && (
            <p role="note" className={`${note} font-semibold text-cream`}>
              Past {formatCents(status.threshold.atCents)}: {status.threshold.action.toLowerCase()}.
            </p>
          )}
        </div>
        <p>
          <a href={`/admin/sales/export?year=${year}`} className={link} download>
            Download {year} as a spreadsheet (CSV)
          </a>
        </p>
      </section>

      <section aria-labelledby="add-title" className="max-w-2xl space-y-4">
        <h2 id="add-title" className="font-serif text-title">
          Add a sale
        </h2>
        <p className="text-cream/75">
          One entry per market day or other sale, as a total. No customer details. Orders on the{" "}
          <Link href="/admin/orders" className={link}>
            order board
          </Link>{" "}
          count on their own: don’t add them here too.
        </p>
        <SaleForm markets={markets} initial={{ date: today }} today={today} />
      </section>

      <section aria-labelledby="entries-title" className="space-y-4">
        <h2 id="entries-title" className="font-serif text-title">
          {year} entries
        </h2>
        {entries.length === 0 ? (
          <p className="text-cream/75">Nothing logged for {year} yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
              <caption className="sr-only">Sales logged for {year}, newest first</caption>
              <thead>
                <tr className="border-b border-cream/20">
                  <th scope="col" className="py-3 pr-4">Date</th>
                  <th scope="col" className="py-3 pr-4 text-right">Amount</th>
                  <th scope="col" className="py-3 pr-4">Where</th>
                  <th scope="col" className="py-3">Note</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b border-cream/10 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold text-cream">
                      <Link href={`/admin/sales/${e.id}`} className={link}>
                        {formatEventDate(e.date)}
                      </Link>
                    </th>
                    <td className="py-3 pr-4 text-right tabular-nums">{formatCents(e.amountCents)}</td>
                    <td className="py-3 pr-4">{e.place}</td>
                    <td className="py-3 text-cream/75">{e.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section aria-labelledby="history-title" className="space-y-4">
          <h2 id="history-title" className="font-serif text-title">
            Recent changes
          </h2>
          <ol className="space-y-3 text-sm">
            {history.map((r) => (
              <li key={r.id} className="border-l-2 border-cream/20 pl-4">
                <p>
                  {r.reason}{" "}
                  {r.entry ? `${r.entry.place}, ${r.entry.date}, ${formatCents(r.entry.amountCents)}` : null}
                </p>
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
