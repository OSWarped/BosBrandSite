import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FulfillmentOptions } from "@/lib/commerce/fulfillment";
import { COTTAGE_FOOD_DISCLOSURE } from "@/lib/regulatory";
import { CheckoutForm } from "./CheckoutForm";

// The real action talks to Stripe; these tests cover only the form.
vi.mock("@/app/actions/checkout", () => ({ startCheckout: vi.fn(async () => ({ status: "idle" })) }));

const lines = [{ sku: "BOS-ORIGINAL-4OZ", quantity: 2 }];
/** Test settings, not real business details. */
const delivery = {
  zipCodes: ["77441"],
  areaDescription: "Test Town",
  feeCents: 500,
  minimumOrderCents: 2000,
  weekdays: ["tuesday" as const],
  miles: 10,
  dates: [{ date: "2027-01-19", label: "Tuesday, January 19" }],
};
const pickup = [
  { id: "sat", name: "Market booth", details: "North end, navy tent", address: "1 Main St, Fulshear, TX 77441", mapUrl: "https://www.google.com/maps/search/?api=1&query=1", date: "2027-01-16", when: "Saturday, January 16, 9 am – 11 am" },
  { id: "mon", name: "Library lot", details: "By the book drop", address: "2 Elm St, Fulshear, TX 77441", mapUrl: "https://www.google.com/maps/search/?api=1&query=2", date: "2027-01-18", when: "Monday, January 18, 5 pm – 7 pm" },
];
const rest = { cancelledPickups: [], cutoff: "12:00", missedPickupNote: "Collect it at the next market.", bookAheadWeeks: 2 };
const both: FulfillmentOptions = { delivery, pickup, ...rest };
const none: FulfillmentOptions = { delivery: null, pickup: [], ...rest };

describe("CheckoutForm", () => {
  it("stays disabled when no delivery or pickup is available", () => {
    render(<CheckoutForm lines={lines} options={none} testMode={false} cottage />);
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();
    expect(screen.getByText("Online ordering isn’t open yet.")).toBeInTheDocument();
  });

  it("asks for the delivery address, date and phone", () => {
    render(<CheckoutForm lines={lines} options={both} testMode={false} cottage />);
    expect(screen.getByRole("radio", { name: "Local delivery" })).toBeChecked();
    expect(screen.getByText(/We deliver your order ourselves to Test Town, within 10 miles of us\. Delivery is \$5\.00, with a \$20\.00 minimum order\./)).toBeInTheDocument();
    for (const name of [/Delivery date/, /Street address/, /City/, /ZIP/, /Phone/]) {
      expect(screen.getByLabelText(name)).toBeInTheDocument();
    }
    expect(screen.getByRole("option", { name: "Tuesday, January 19" })).toHaveValue("2027-01-19");
    expect(screen.getByText("We’ll be in touch about the time. Orders close at 12 pm the day before.")).toBeInTheDocument();
  });

  it("switches to dated pickups, each with its place, and a map link for the chosen one", () => {
    render(<CheckoutForm lines={lines} options={both} testMode={false} cottage />);
    fireEvent.click(screen.getByRole("radio", { name: "Pickup" }));
    expect(screen.queryByLabelText(/Street address/)).toBeNull();
    expect(screen.getByRole("group", { name: "Pickup" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Saturday, January 16, 9 am – 11 am.*Market booth.*North end, navy tent/ })).toBeChecked();
    expect(screen.getByRole("link", { name: "Open Market booth in Maps" })).toHaveAttribute("href", pickup[0].mapUrl);
    fireEvent.click(screen.getByRole("radio", { name: /Library lot/ }));
    expect(screen.getByRole("link", { name: "Open Library lot in Maps" })).toHaveAttribute("href", pickup[1].mapUrl);
    expect(screen.getByText("Collect it at the next market.")).toBeInTheDocument();
  });

  it("shows the exact cottage food disclosure before payment", () => {
    render(<CheckoutForm lines={lines} options={both} testMode cottage />);
    expect(screen.getByText(COTTAGE_FOOD_DISCLOSURE)).toBeInTheDocument();
    expect(screen.getByText("Test mode: no real payments are taken.")).toBeInTheDocument();
  });

  it("sends the bag and a single method as hidden fields", () => {
    const { container } = render(<CheckoutForm lines={lines} options={{ ...none, pickup: [pickup[0]] }} testMode={false} cottage={false} />);
    expect(screen.queryByRole("radio", { name: "Local delivery" })).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="fulfillment"]')?.value).toBe("pickup");
    expect(container.querySelector<HTMLInputElement>('input[name="location"]:checked')?.value).toBe("sat");
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="bag"]')!.value)).toEqual(lines);
    expect(screen.queryByText(COTTAGE_FOOD_DISCLOSURE)).toBeNull();
  });
});
