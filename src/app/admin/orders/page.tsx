import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Board, PayButtons, StepButton } from "@/components/admin/orders/Board";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass, cx } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { PAYMENT_LABELS, jars, nextStep, orderTitle, stageLabel, whatToMake } from "@/lib/admin/order-editor";
import { type StockRow, stockItems, stockSummary } from "@/lib/admin/stock-editor";
import { formatCents } from "@/lib/commerce/catalog";
import { todayInTexas } from "@/lib/content";
import { type Order, type OrderStage, readContact, readOrders, removeExpiredContacts, stageCounts } from "@/lib/db/order-store";
import { readProducts } from "@/lib/db/product-store";
import { stockStarted } from "@/lib/db/stock-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Orders" />
      <Container className="py-12 pb-32">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <OrderBoard searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const TABS = [
  { id: "to-make", label: "To make", stages: ["to-make"] },
  { id: "ready", label: "Ready", stages: ["ready"] },
  { id: "out", label: "Out for delivery", stages: ["out-for-delivery"] },
  { id: "done", label: "Done", stages: ["done", "cancelled"] },
] as const satisfies readonly { id: string; label: string; stages: readonly OrderStage[] }[];

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const note = "border-l-2 border-gold bg-navy-soft px-5 py-4";
const number = (value: unknown) => (typeof value === "string" && /^\d{1,9}$/.test(value) ? value : null);

function dayLabel(date: string, today: string, open: boolean) {
  const day = formatEventDate(date);
  if (date === today) return `Today, ${day}`;
  if (open && date < today) return `${day} (overdue)`;
  return day;
}

async function OrderBoard({ searchParams }: { searchParams: PageProps<"/admin/orders">["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const tab = TABS.find((t) => t.id === params.tab) ?? TABS[0];
  const db = getAdminDatabase();
  removeExpiredContacts(db);
  const today = todayInTexas();
  const counts = stageCounts(db);
  const orders = readOrders(db, tab.stages, tab.id === "done" ? 50 : 200);
  const open = tab.id !== "done";
  const added = number(params.added);
  const cancelled = number(params.cancelled);

  return (
    <Board>
      <div className="space-y-10">
        <p className="flex flex-wrap gap-4 text-sm">
          <Link href="/admin" className={link}>
            Products
          </Link>
          <Link href="/admin/stock" className={link}>
            Stock
          </Link>
          <Link href="/admin/sales" className={link}>
            Sales
          </Link>
        </p>

        {added && (
          <p role="status" className={note}>
            Added order #{added}.
          </p>
        )}
        {cancelled && (
          <p role="status" className={note}>
            Cancelled order #{cancelled}. It no longer counts toward sales.
          </p>
        )}

        <p>
          <Link href="/admin/orders/new" className={buttonClass("primary", "w-full sm:w-auto")}>
            New order
          </Link>
        </p>

        <nav aria-label="Orders by stage">
          <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {TABS.map((t) => {
              const n = t.stages.reduce((sum, s) => sum + (t.id === "done" && s === "cancelled" ? 0 : counts[s]), 0);
              const current = t.id === tab.id;
              return (
                <li key={t.id}>
                  <Link
                    href={t.id === "to-make" ? "/admin/orders" : `/admin/orders?tab=${t.id}`}
                    aria-current={current ? "page" : undefined}
                    className={cx(
                      "flex min-h-12 items-center justify-between gap-3 rounded-xs border px-4 font-semibold",
                      current ? "border-gold bg-gold text-navy" : "border-cream/40 text-cream hover:border-cream",
                    )}
                  >
                    {t.label}
                    {t.id !== "done" && <span className="tabular-nums">{n}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <h2 className="font-serif text-title">{tab.label}</h2>

        {tab.id === "to-make" && (
          <WhatToMake
            orders={orders}
            today={today}
            stock={stockStarted(db) ? stockSummary(db, stockItems(db, readProducts(db))).filter((r) => r.toMake > 0) : null}
          />
        )}

        {orders.length === 0 ? (
          <p className="text-cream/75">{open ? "Nothing here." : "No finished orders yet."}</p>
        ) : (
          <ul className="space-y-4">
            {orders.map((o) => (
              <li key={o.id}>
                <OrderCard order={o} today={today} open={open} showContact={o.handover.method === "delivery" && open && o.stage !== "to-make"} />
              </li>
            ))}
          </ul>
        )}
        {tab.id === "done" && orders.length === 50 && <p className="text-sm text-cream/75">Showing the 50 most recent.</p>}
      </div>
    </Board>
  );
}

function WhatToMake({ orders, today, stock }: { orders: Order[]; today: string; stock: StockRow[] | null }) {
  const days = whatToMake(orders);
  if (days.length === 0) return null;
  return (
    <section aria-labelledby="make-title" className="space-y-4 border border-cream/20 p-5">
      <h3 id="make-title" className="label-caps text-[0.75rem] text-gold">
        What to make
      </h3>
      <ul className="space-y-3">
        {days.map((d) => (
          <li key={d.date}>
            <p className="font-semibold text-cream">{dayLabel(d.date, today, true)}</p>
            <ul className="text-cream/90">
              {d.items.map((i) => (
                <li key={i.sku}>
                  <span className="font-semibold tabular-nums">{i.quantity} ×</span> {i.name}
                </li>
              ))}
            </ul>
            <p className="text-sm text-cream/75">
              {d.orders} {d.orders === 1 ? "order" : "orders"}
            </p>
          </li>
        ))}
      </ul>
      {stock && stock.length > 0 && (
        <ul className="space-y-1 border-t border-cream/20 pt-3 text-sm">
          {stock.map((r) => (
            <li key={r.sku}>
              {r.name}: {r.available > 0 ? `${r.available} in stock` : "none in stock"}.{" "}
              {r.makeMore > 0 ? <strong className="text-gold">Make {r.makeMore} more.</strong> : "Enough to fill these orders."}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OrderCard({ order: o, today, open, showContact }: { order: Order; today: string; open: boolean; showContact: boolean }) {
  const step = nextStep(o);
  const title = orderTitle(o);
  const contact = showContact ? readContact(getAdminDatabase(), o.id) : null;
  const count = o.lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <article aria-labelledby={`order-${o.number}`} className="space-y-4 border border-cream/20 bg-navy-soft/40 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`order-${o.number}`} className="font-serif text-xl">
          <Link href={`/admin/orders/${o.number}`} className={link}>
            {title}
          </Link>
        </h3>
        <p className="label-caps text-[0.7rem] text-gold">{stageLabel(o)}</p>
      </div>
      <p className="font-semibold text-cream">
        {dayLabel(o.dueDate, today, open)} ·{" "}
        {o.handover.method === "pickup" ? `Pickup: ${o.handover.where.label}` : "Delivery"}
      </p>
      {contact && (contact.address || contact.phone) && (
        <div className="text-sm">
          {contact.address && <p className="whitespace-pre-line">{contact.address}</p>}
          {contact.phone && (
            <p>
              <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className={link}>
                {contact.phone}
              </a>
            </p>
          )}
        </div>
      )}
      <ul className="text-cream/90">
        {o.lines.map((l) => (
          <li key={l.sku}>
            <span className="font-semibold tabular-nums">{l.quantity} ×</span> {l.name}
          </li>
        ))}
      </ul>
      <p className="text-sm">
        <span className="sr-only">{jars(count)}, </span>
        <span className="font-semibold tabular-nums">{formatCents(o.amountCents)}</span> ·{" "}
        {o.payment.paidOn ? (
          <span>Paid{o.payment.method ? `, ${PAYMENT_LABELS[o.payment.method].toLowerCase()}` : ""}</span>
        ) : (
          <strong className="text-gold">Not paid</strong>
        )}
      </p>
      {o.note && <p className="border-l-2 border-cream/20 pl-3 text-sm text-cream/90">{o.note}</p>}
      {(step || (!o.payment.paidOn && o.stage !== "cancelled")) && (
        <div className="flex flex-wrap items-start gap-3">
          {step && <StepButton orderId={o.id} from={o.stage} label={step.label} title={title} />}
          {!o.payment.paidOn && o.stage !== "cancelled" && <PayButtons orderId={o.id} title={title} />}
        </div>
      )}
    </article>
  );
}
