import type { Availability, Money } from "@/content/schema";

/** "2027-01-09" → "Saturday, January 9" (dates are calendar dates, not instants). */
export function formatEventDate(isoDate: string, opts: { year?: boolean } = {}) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: opts.year ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

/** "08:00" → "8 am", "13:30" → "1:30 pm". */
export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour} ${suffix}` : `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

export const formatTimeRange = (start: string, end: string) => `${formatTime(start)} – ${formatTime(end)}`;

export const formatMoney = (money: Money) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: money.currency }).format(money.amountCents / 100);

/** Public wording for availability. Never implies an unreleased product can be bought. */
export const availabilityLabel: Record<Availability, string> = {
  "farmers-markets": "Available at local farmers markets",
  online: "Available online",
  "sold-out": "Currently sold out",
  "coming-soon": "Coming soon",
  discontinued: "No longer available",
};

/** "Almonds, cashews, macadamias and coconut" */
export function listToSentence(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
