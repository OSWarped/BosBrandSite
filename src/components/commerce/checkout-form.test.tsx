import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FulfillmentOptions } from "@/lib/commerce/fulfillment";
import { COTTAGE_FOOD_DISCLOSURE } from "@/lib/regulatory";
import { CheckoutForm } from "./CheckoutForm";

// The real action talks to Stripe; these tests cover only the form.
vi.mock("@/app/actions/checkout", () => ({ startCheckout: vi.fn(async () => ({ status: "idle" })) }));

const lines = [{ sku: "BOS-ORIGINAL-4OZ", quantity: 2 }];
/** Test settings, not real business details. */
const delivery = { zipCodes: ["77441"], areaDescription: "Test Town", feeCents: 500, minimumOrderCents: 2000, days: ["Tuesday"] };
const pickup = [
  { id: "market", name: "Market booth", description: "At the market", windows: ["Sat 9–11"] },
  { id: "home", name: "Pickup in town", description: "Details after you order", windows: ["Mon 5–7"] },
];
const both: FulfillmentOptions = { delivery, pickup };

describe("CheckoutForm", () => {
  it("stays disabled when no delivery or pickup is available", () => {
    render(<CheckoutForm lines={lines} options={{ delivery: null, pickup: [] }} testMode={false} cottage />);
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();
    expect(screen.getByText("Online ordering isn’t open yet.")).toBeInTheDocument();
  });

  it("asks for the delivery address, day and phone", () => {
    render(<CheckoutForm lines={lines} options={both} testMode={false} cottage />);
    expect(screen.getByRole("radio", { name: "Local delivery" })).toBeChecked();
    expect(screen.getByText(/We deliver your order ourselves to Test Town\. Delivery is \$5\.00, with a \$20\.00 minimum order\./)).toBeInTheDocument();
    for (const name of [/Delivery day/, /Street address/, /City/, /ZIP/, /Phone/]) {
      expect(screen.getByLabelText(name)).toBeInTheDocument();
    }
  });

  it("switches to pickup locations and their own times", () => {
    render(<CheckoutForm lines={lines} options={both} testMode={false} cottage />);
    fireEvent.click(screen.getByRole("radio", { name: "Pickup" }));
    expect(screen.queryByLabelText(/Street address/)).toBeNull();
    expect(screen.getByRole("group", { name: "Pickup location" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Sat 9–11" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Pickup in town/ }));
    expect(screen.getByRole("option", { name: "Mon 5–7" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Sat 9–11" })).toBeNull();
  });

  it("shows the exact cottage food disclosure before payment", () => {
    render(<CheckoutForm lines={lines} options={both} testMode cottage />);
    expect(screen.getByText(COTTAGE_FOOD_DISCLOSURE)).toBeInTheDocument();
    expect(screen.getByText("Test mode: no real payments are taken.")).toBeInTheDocument();
  });

  it("sends the bag and a single method as hidden fields", () => {
    const { container } = render(<CheckoutForm lines={lines} options={{ delivery: null, pickup: [pickup[0]] }} testMode={false} cottage={false} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="fulfillment"]')?.value).toBe("pickup");
    expect(container.querySelector<HTMLInputElement>('input[name="location"]')?.value).toBe("market");
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="bag"]')!.value)).toEqual(lines);
    expect(screen.queryByText(COTTAGE_FOOD_DISCLOSURE)).toBeNull();
  });
});
