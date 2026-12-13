import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "./CheckoutForm";

// The real action talks to Stripe; these tests cover only the form.
vi.mock("@/app/actions/checkout", () => ({ startCheckout: vi.fn(async () => ({ status: "idle" })) }));

const lines = [{ sku: "BOS-ORIGINAL-4OZ", quantity: 2 }];

describe("CheckoutForm", () => {
  it("stays disabled when no way to receive an order is switched on", () => {
    render(<CheckoutForm lines={lines} methods={[]} testMode={false} />);
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();
    expect(screen.getByText("Online ordering isn’t open yet.")).toBeInTheDocument();
  });

  it("offers a choice when shipping and pickup are both on", () => {
    render(<CheckoutForm lines={lines} methods={["shipping", "pickup"]} testMode={false} />);
    const group = screen.getByRole("group", { name: "How would you like your order?" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Ship it to me/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Local pickup/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Checkout" })).toBeEnabled();
  });

  it("sends the bag and the only method as hidden fields", () => {
    const { container } = render(<CheckoutForm lines={lines} methods={["pickup"]} testMode />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="fulfillment"]')?.value).toBe("pickup");
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="bag"]')!.value)).toEqual(lines);
    expect(screen.getByText("Test mode: no real payments are taken.")).toBeInTheDocument();
  });
});
