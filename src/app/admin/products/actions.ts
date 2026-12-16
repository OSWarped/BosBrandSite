"use server";

import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { notFound } from "next/navigation";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import {
  type ContentContext,
  SIGN_OFF_LABELS,
  type SignOffKind,
  discardDraft,
  editPhotos,
  getDraft,
  publishDraft,
  restoreAsDraft,
  saveEdit,
  setSignOff,
} from "@/lib/admin/product-editor";
import { type FieldErrors, type FormValues, formValues, productFromForm } from "@/lib/admin/product-form";
import { setQrCode } from "@/lib/admin/qr";
import { rebuildPages } from "@/lib/admin/rebuild-pages";
import { content } from "@/lib/content";
import { readProduct } from "@/lib/db/product-store";
import { PRODUCTS_CACHE_TAG } from "@/lib/products";
import { readAllRecipes } from "@/lib/recipes";

/**
 * Product editing actions. Each one checks the session itself (an action can
 * be called without loading the page), and only the server decides what is
 * saved: the browser sends form values, never a product document.
 */

export type EditState = {
  status: "idle" | "saved" | "error";
  message?: string;
  errors?: FieldErrors;
  /** What was submitted, so the form keeps it after an error. */
  values?: FormValues;
  /** Changes on every response, so the form re-applies its values. */
  version: number;
};

export type PublishState = { status: "idle" | "published" | "error"; message?: string; problems?: string[] };

const contentContext = (): ContentContext => ({
  ingredientIds: content.ingredients.map((i) => i.id),
  recipeSlugs: readAllRecipes().map((r) => r.slug),
});

function liveProduct(slug: string) {
  const live = readProduct(getAdminDatabase(), slug);
  if (!live) notFound();
  return live;
}

export async function saveProductDraft(slug: string, previous: EditState, data: FormData): Promise<EditState> {
  const admin = await requireAdmin();
  const live = liveProduct(slug);
  const db = getAdminDatabase();
  const values = formValues(data);
  const version = previous.version + 1;
  const result = productFromForm(getDraft(db, slug)?.product ?? live, values);
  if (!result.ok) {
    return { status: "error", message: "Some fields need attention.", errors: result.errors, values, version };
  }
  if (result.product.slug !== slug) return { status: "error", message: "That product doesn’t match this page.", values, version };
  const { saved, cleared } = saveEdit(db, result.product, { username: admin.username });
  refresh();
  const clearedNote = cleared.length
    ? ` ${cleared.map((k) => SIGN_OFF_LABELS[k]).join(" and ")} ${cleared.length > 1 ? "were" : "was"} cleared because the facts ${cleared.length > 1 ? "they cover" : "it covers"} changed.`
    : "";
  return {
    status: "saved",
    message: (saved ? "Draft saved. The live site hasn’t changed." : "This matches the live product, so there’s no draft.") + clearedNote,
    version,
  };
}

export async function publishProduct(slug: string, _previous: PublishState, data: FormData): Promise<PublishState> {
  const admin = await requireAdmin();
  liveProduct(slug);
  const result = publishDraft(getAdminDatabase(), slug, {
    username: admin.username,
    reason: String(data.get("reason") ?? ""),
    context: contentContext(),
  });
  if (!result.ok) return { status: "error", message: "The draft wasn’t published.", problems: result.problems };
  // Product pages, the products list, sitemap and social images all read through this tag.
  updateTag(PRODUCTS_CACHE_TAG);
  const host = (await headers()).get("host");
  after(() =>
    rebuildPages(host, [`/products/${slug}`, "/products", "/", "/sitemap.xml", `/products/${slug}/opengraph-image`]),
  );
  return { status: "published", message: "Published. The site shows the new version within a few seconds." };
}

export type SignOffState = { status: "idle" | "done" | "error"; message?: string; problems?: string[] };

/**
 * Gives or withdraws a sign-off on the draft. Giving one needs the
 * confirmation box ticked: a deliberate statement, not a side effect of
 * editing.
 */
export async function setProductSignOff(
  slug: string,
  kind: SignOffKind,
  approve: boolean,
  _previous: SignOffState,
  data: FormData,
): Promise<SignOffState> {
  const admin = await requireAdmin();
  liveProduct(slug);
  if (kind !== "label" && kind !== "safety") return { status: "error", message: "Unknown sign-off." };
  if (approve && data.get("confirm") !== "yes") {
    return { status: "error", message: "Tick the box to confirm you’ve checked it." };
  }
  const result = setSignOff(getAdminDatabase(), slug, kind, approve, { username: admin.username });
  if (!result.ok) return { status: "error", message: `${SIGN_OFF_LABELS[kind]} wasn’t given.`, problems: result.problems };
  refresh();
  return {
    status: "done",
    message: `${SIGN_OFF_LABELS[kind]} ${approve ? "given" : "withdrawn"} on the draft. Publish to make it live.`,
  };
}

/** Describe, move or remove a photo on the draft. Uploads go to /admin/media instead. */
export async function changeProductPhoto(
  slug: string,
  change: { op: "alt"; index: number; alt: string } | { op: "move"; index: number; by: -1 | 1 } | { op: "remove"; index: number },
): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  liveProduct(slug);
  // The browser decides nothing: rebuild the change from checked parts.
  const index = Number(change?.index);
  const safe =
    change?.op === "alt"
      ? { op: "alt" as const, index, alt: String(change.alt ?? "") }
      : change?.op === "move"
        ? { op: "move" as const, index, by: change.by === -1 ? (-1 as const) : (1 as const) }
        : change?.op === "remove"
          ? { op: "remove" as const, index }
          : null;
  if (!safe) return { error: "Unknown change." };
  try {
    editPhotos(getAdminDatabase(), slug, safe, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "That change couldn’t be saved." };
  }
  refresh();
  return {};
}

export async function discardProductDraft(slug: string): Promise<void> {
  await requireAdmin();
  liveProduct(slug);
  discardDraft(getAdminDatabase(), slug);
  refresh();
}

export async function restoreProductVersion(slug: string, revisionId: number): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  liveProduct(slug);
  try {
    restoreAsDraft(getAdminDatabase(), slug, revisionId, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "That version couldn’t be restored." };
  }
  refresh();
  return {};
}

export type QrState = { status: "idle" | "done" | "error"; message?: string };

/** Puts a QR code in the draft. It goes live, permanently, with the next publish. */
export async function setProductQrCode(slug: string, _previous: QrState, data: FormData): Promise<QrState> {
  const admin = await requireAdmin();
  liveProduct(slug);
  const code = String(data.get("qrCode") ?? "").slice(0, 100);
  const result = setQrCode(getAdminDatabase(), slug, code, { username: admin.username });
  if (!result.ok) return { status: "error", message: result.error };
  refresh();
  return { status: "done", message: "QR code saved in the draft. Publish to make it live." };
}
