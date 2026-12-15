import { z } from "zod";
import { type Product, availability as availabilitySchema, product as productSchema } from "@/content/schema";

/**
 * The product edit form (stage 2a: the everyday fields) as plain values, and
 * back. Fields the form doesn't show (label and safety information, photos,
 * slug, QR code, stock) are carried over unchanged from the product being
 * edited. Every result is checked against the product schema.
 *
 * Field names: name, category, shortDescription, description (paragraphs
 * separated by a blank line), suggestedUses (one per line), status,
 * availability, seoTitle, seoDescription, featuredIngredients[],
 * relatedRecipes[], variantCount, and per size i: variant.i.sku,
 * variant.i.sizeLabel, variant.i.netWeightGrams, variant.i.priceStatus
 * (verified | pending), variant.i.price (dollars), variant.i.priceNote.
 * The row at index variantCount is the optional new size.
 */
export type FormValues = Record<string, string | string[]>;
export type FieldErrors = Record<string, string>;

export const MULTI_FIELDS = ["featuredIngredients", "relatedRecipes"] as const;

const dollars = (cents: number) => (cents / 100).toFixed(2);

export function productToForm(p: Product): FormValues {
  const values: FormValues = {
    name: p.name,
    category: p.category,
    shortDescription: p.shortDescription,
    description: p.description.join("\n\n"),
    suggestedUses: p.suggestedUses.join("\n"),
    status: p.status,
    availability: p.availability,
    seoTitle: p.seo.title ?? "",
    seoDescription: p.seo.description ?? "",
    featuredIngredients: p.featuredIngredients,
    relatedRecipes: p.relatedRecipes,
    variantCount: String(p.variants.length),
  };
  p.variants.forEach((v, i) => {
    const price = v.price.status === "verified" ? v.price.value : v.price.draft;
    values[`variant.${i}.sku`] = v.sku;
    values[`variant.${i}.sizeLabel`] = v.sizeLabel;
    values[`variant.${i}.netWeightGrams`] = String(v.netWeightGrams);
    values[`variant.${i}.priceStatus`] = v.price.status;
    values[`variant.${i}.price`] = price ? dollars(price.amountCents) : "";
    values[`variant.${i}.priceNote`] = v.price.status === "pending" ? v.price.note : "";
  });
  return values;
}

/** FormData to FormValues (multi-select fields as arrays). */
export function formValues(data: FormData): FormValues {
  const values: FormValues = {};
  for (const [key, value] of data.entries()) {
    if (typeof value !== "string" || key.startsWith("$ACTION")) continue;
    if ((MULTI_FIELDS as readonly string[]).includes(key)) values[key] = [...((values[key] as string[]) ?? []), value];
    else values[key] = value;
  }
  for (const key of MULTI_FIELDS) values[key] ??= [];
  return values;
}

const text = (values: FormValues, key: string) => {
  const v = values[key];
  return (typeof v === "string" ? v : "").replace(/\r\n/g, "\n").trim();
};
const list = (values: FormValues, key: string) => {
  const v = values[key];
  return Array.isArray(v) ? v : typeof v === "string" && v ? [v] : [];
};
const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
const paragraphs = (s: string) =>
  s
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

const PRICE = /^\$?\s*(\d{1,5})(?:\.(\d{1,2}))?$/;
const toCents = (s: string) => {
  const m = PRICE.exec(s.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0")) : null;
};

export type FormResult = { ok: true; product: Product } | { ok: false; errors: FieldErrors };

export function productFromForm(base: Product, values: FormValues): FormResult {
  const errors: FieldErrors = {};
  const required = (key: string, label: string, max = 300) => {
    const v = text(values, key);
    if (!v) errors[key] = `${label} is required.`;
    else if (v.length > max) errors[key] = `${label} is too long (${max} characters at most).`;
    return v;
  };

  const name = required("name", "Name", 80);
  const category = required("category", "Category", 80);
  const shortDescription = required("shortDescription", "Short description", 300);
  const description = paragraphs(required("description", "Description", 5000));
  const suggestedUses = lines(text(values, "suggestedUses"));
  if (suggestedUses.some((u) => u.length > 200)) errors.suggestedUses = "Keep each suggested use under 200 characters.";
  const seoTitle = text(values, "seoTitle");
  const seoDescription = text(values, "seoDescription");
  if (seoTitle.length > 70) errors.seoTitle = "Keep the search title to 70 characters or fewer.";
  if (seoDescription.length > 200) errors.seoDescription = "Keep the search description to 200 characters or fewer.";

  const status = text(values, "status");
  if (status !== "published" && status !== "draft") errors.status = "Choose whether the product is shown on the site.";
  const availability = availabilitySchema.safeParse(text(values, "availability"));
  if (!availability.success) errors.availability = "Choose an availability.";

  const existing = base.variants.length;
  const count = Number(text(values, "variantCount") || existing);
  if (!Number.isInteger(count) || count < existing || count > existing + 1) {
    errors.variantCount = "The list of sizes changed unexpectedly. Reload the page and try again.";
  }
  const variants: Product["variants"] = [];
  for (let i = 0; i <= existing; i++) {
    const key = (field: string) => `variant.${i}.${field}`;
    const isNew = i === existing;
    const sizeLabel = text(values, key("sizeLabel"));
    const sku = isNew ? text(values, key("sku")) : base.variants[i].sku;
    const weight = text(values, key("netWeightGrams"));
    const price = text(values, key("price"));
    const note = text(values, key("priceNote"));
    const priceStatus = text(values, key("priceStatus")) || "pending";
    if (isNew && !sizeLabel && !sku && !weight && !price && !note) break;

    if (isNew) {
      if (!sku) errors[key("sku")] = "A new size needs a SKU.";
      else if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/i.test(sku)) errors[key("sku")] = "Use letters, digits and dashes for the SKU.";
    }
    if (!sizeLabel) errors[key("sizeLabel")] = "Size label is required, e.g. 4 oz (113 g).";
    const grams = Number(weight);
    if (!weight || !Number.isFinite(grams) || grams <= 0 || grams > 50_000) {
      errors[key("netWeightGrams")] = "Enter the net weight in grams, e.g. 113.";
    }
    const cents = price ? toCents(price) : null;
    if (price && cents === null) errors[key("price")] = "Enter a price like 12.00.";
    let priceValue: Product["variants"][number]["price"];
    if (priceStatus === "verified") {
      if (!price) errors[key("price")] = "A confirmed price needs an amount.";
      priceValue = { status: "verified", value: { amountCents: cents ?? 0, currency: "USD" } };
    } else {
      if (!note) errors[key("priceNote")] = "Say what’s needed to confirm the price, e.g. “Awaiting final pricing”.";
      priceValue = {
        status: "pending",
        note,
        ...(cents !== null && { draft: { amountCents: cents, currency: "USD" as const } }),
      };
    }
    variants.push({
      sku,
      sizeLabel,
      netWeightGrams: grams,
      price: priceValue,
      inventory: isNew ? { tracked: false } : base.variants[i].inventory,
    });
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const parsed = productSchema.safeParse({
    ...base,
    name,
    category,
    shortDescription,
    description,
    suggestedUses,
    status,
    availability: availability.data,
    seo: { ...(seoTitle && { title: seoTitle }), ...(seoDescription && { description: seoDescription }) },
    featuredIngredients: list(values, "featuredIngredients"),
    relatedRecipes: list(values, "relatedRecipes"),
    variants,
  });
  if (!parsed.success) {
    return { ok: false, errors: { form: `This product can’t be saved: ${z.prettifyError(parsed.error)}` } };
  }
  return { ok: true, product: parsed.data };
}
