import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { bag } from "@/lib/commerce/bag-store";
import type { CatalogItem } from "@/lib/commerce/catalog";
import { AddToBag } from "./AddToBag";
import { BagLink } from "./BagLink";
import { BagView } from "./BagView";

const item: CatalogItem = {
  sku: "BOS-ORIGINAL-4OZ",
  productSlug: "the-original",
  name: "The Original",
  category: "Mixed Nut Butter",
  sizeLabel: "4 oz (113 g)",
  unitAmountCents: 1200,
  currency: "USD",
  recipeVersion: "test-1",
};

const noCheckout = { options: { delivery: null, pickup: [], cancelledPickups: [], cutoff: null, missedPickupNote: null, bookAheadWeeks: 2 }, testMode: false, cottage: true };

const stored = () => JSON.parse(localStorage.getItem("bos-bag-v1") ?? "[]");

beforeEach(() => {
  localStorage.clear();
  bag.resetCache();
});

describe("AddToBag", () => {
  it("shows the price, adds to the bag and confirms", () => {
    render(<AddToBag item={item} />);
    expect(screen.getByText("$12.00")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add to bag" }));
    expect(stored()).toEqual([{ sku: "BOS-ORIGINAL-4OZ", quantity: 1 }]);
    expect(screen.getByRole("status")).toHaveTextContent("Added to your bag. You have 1.");
    expect(screen.getByRole("link", { name: "View bag (1)" })).toHaveAttribute("href", "/cart");
  });

  it("stops at the per-item limit", () => {
    localStorage.setItem("bos-bag-v1", JSON.stringify([{ sku: item.sku, quantity: 12 }]));
    render(<AddToBag item={item} />);
    expect(screen.getByRole("button", { name: "Add to bag" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("maximum of 12");
  });
});

describe("BagLink", () => {
  it("announces how many items are in the bag", () => {
    render(<BagLink />);
    expect(screen.getByRole("link", { name: "Shopping bag, empty" })).toBeInTheDocument();
    act(() => void bag.add(item.sku, 2));
    expect(screen.getByRole("link", { name: "Shopping bag, 2 items" })).toBeInTheDocument();
  });
});

describe("BagView", () => {
  it("shows an empty bag", () => {
    render(<BagView catalog={[item]} checkout={noCheckout} />);
    expect(screen.getByRole("heading", { name: "Your bag is empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /shop our products/i })).toHaveAttribute("href", "/products");
  });

  it("lists items, updates quantities and the subtotal, and removes items", () => {
    localStorage.setItem("bos-bag-v1", JSON.stringify([{ sku: item.sku, quantity: 2 }]));
    render(<BagView catalog={[item]} checkout={noCheckout} />);

    expect(screen.getByRole("link", { name: "The Original" })).toHaveAttribute("href", "/products/the-original");
    expect(screen.getByText("Subtotal (2 items)")).toBeInTheDocument();
    expect(screen.getAllByText("$24.00")).toHaveLength(2); // line total and subtotal

    fireEvent.change(screen.getByRole("combobox", { name: "Quantity for The Original 4 oz (113 g)" }), { target: { value: "3" } });
    expect(screen.getByText("Subtotal (3 items)")).toBeInTheDocument();
    expect(stored()).toEqual([{ sku: item.sku, quantity: 3 }]);

    fireEvent.click(screen.getByRole("button", { name: "Remove The Original 4 oz (113 g)" }));
    expect(screen.getByRole("heading", { name: "Your bag is empty" })).toBeInTheDocument();
  });

  it("flags items that are no longer for sale and never prices them", () => {
    localStorage.setItem(
      "bos-bag-v1",
      JSON.stringify([
        { sku: item.sku, quantity: 1 },
        { sku: "BOS-GONE", quantity: 4 },
      ]),
    );
    render(<BagView catalog={[item]} checkout={noCheckout} />);
    expect(screen.getByText(/One item in your bag isn’t/).closest("[role=note]")).toHaveTextContent(
      "One item in your bag isn’t available online right now.",
    );
    expect(screen.getByText("Subtotal (1 item)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove unavailable item" }));
    expect(stored()).toEqual([{ sku: item.sku, quantity: 1 }]);
  });

  it("keeps checkout disabled until delivery or pickup is set up", () => {
    localStorage.setItem("bos-bag-v1", JSON.stringify([{ sku: item.sku, quantity: 1 }]));
    render(<BagView catalog={[item]} checkout={noCheckout} />);
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();
  });

  it("links to each product's label information and shows the cottage food notice", () => {
    localStorage.setItem("bos-bag-v1", JSON.stringify([{ sku: item.sku, quantity: 1 }]));
    render(<BagView catalog={[item]} checkout={noCheckout} />);
    expect(screen.getByRole("link", { name: /label information for The Original/i })).toHaveAttribute(
      "href",
      "/products/the-original#label-information",
    );
    expect(screen.getByText(/operates under the Texas Cottage Food Law/)).toBeInTheDocument();
    expect(screen.getByText(/Conventional shipping is not currently available/)).toBeInTheDocument();
  });
});
