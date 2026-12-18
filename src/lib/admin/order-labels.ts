import type { Order, OrderLine, PaymentMethod } from "@/lib/db/order-store";

export { PAYMENT_METHODS } from "@/lib/db/order-store";

/**
 * Names, labels and small helpers for orders that the browser needs too
 * (the order form and board). No database access here.
 */

export const PAYMENT_LABELS: Record<PaymentMethod, string> = { cash: "Cash", card: "Card", venmo: "Venmo", other: "Other" };

/** One size of one product, as it can be put on an order. */
export type Item = { sku: string; productSlug: string; name: string; unitCents: number | null };
export type WhereOption = { value: string; label: string };

/** Form names: the `where` value for somewhere not on the list, the prefix of each jar count, and "not paid yet". */
export const OTHER_WHERE = "other";
export const QTY = "qty:";
export const NOT_PAID = "no";

export function stageLabel(o: Pick<Order, "stage" | "handover">): string {
  const pickup = o.handover.method === "pickup";
  switch (o.stage) {
    case "to-make":
      return "To make";
    case "ready":
      return pickup ? "Waiting for pickup" : "Ready to deliver";
    case "out-for-delivery":
      return "Out for delivery";
    case "done":
      return pickup ? "Picked up" : "Delivered";
    case "cancelled":
      return "Cancelled";
  }
}

export const orderTitle = (o: Pick<Order, "number" | "customer">) => `#${o.number} ${o.customer.name}`;

export type Step = { to: Order["stage"]; label: string };

/** The one next step for an order, or null when it's finished or cancelled. */
export function nextStep(o: Pick<Order, "stage" | "handover">): Step | null {
  switch (o.stage) {
    case "to-make":
      return { to: "ready", label: "Made" };
    case "ready":
      return o.handover.method === "pickup" ? { to: "done", label: "Picked up" } : { to: "out-for-delivery", label: "Out for delivery" };
    case "out-for-delivery":
      return { to: "done", label: "Delivered" };
    default:
      return null;
  }
}

/** The total from confirmed prices, or null if any line's price isn't confirmed. */
export function linesTotal(lines: readonly Pick<OrderLine, "quantity" | "unitCents">[]): number | null {
  let total = 0;
  for (const l of lines) {
    if (l.unitCents === null) return null;
    total += l.unitCents * l.quantity;
  }
  return total;
}

export const jars = (n: number) => `${n} ${n === 1 ? "jar" : "jars"}`;
