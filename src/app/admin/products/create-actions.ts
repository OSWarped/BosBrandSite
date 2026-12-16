"use server";

import { redirect } from "next/navigation";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { type NewProductErrors, type NewProductInput, createProduct, deleteProduct, newProductErrors } from "@/lib/admin/product-create";
import { readProduct } from "@/lib/db/product-store";

/**
 * Creating and deleting products. Like the other admin actions, each checks
 * the session itself. New products start hidden, so the public site doesn't
 * change: nothing needs refreshing.
 */

export type CreateState = { message?: string; errors?: NewProductErrors; values?: NewProductInput };

const text = (data: FormData, key: string) => String(data.get(key) ?? "").slice(0, 200);

export async function createNewProduct(_previous: CreateState, data: FormData): Promise<CreateState> {
  const admin = await requireAdmin();
  const values: NewProductInput = {
    name: text(data, "name"),
    slug: text(data, "slug"),
    category: text(data, "category"),
    sku: text(data, "sku"),
    sizeLabel: text(data, "sizeLabel"),
    netWeightGrams: text(data, "netWeightGrams"),
    copyFrom: text(data, "copyFrom"),
  };
  const db = getAdminDatabase();
  const errors = newProductErrors(db, values);
  if (Object.keys(errors).length > 0) return { message: "Some fields need attention.", errors, values };
  let slug: string;
  try {
    slug = createProduct(db, values, { username: admin.username });
  } catch (error) {
    // Lost a race with another tab or person creating the same product.
    return { message: error instanceof Error ? error.message : "The product couldn’t be created.", values };
  }
  redirect(`/admin/products/${slug}?created=1`);
}

export type DeleteState = { error?: string };

export async function deleteUnpublishedProduct(slug: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const db = getAdminDatabase();
  const name = readProduct(db, slug)?.name ?? slug;
  try {
    deleteProduct(db, slug, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The product couldn’t be deleted." };
  }
  redirect(`/admin?deleted=${encodeURIComponent(name)}`);
}
