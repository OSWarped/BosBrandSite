import { type ImageAsset, type Product, product as productSchema } from "@/content/schema";
import { missingForOnlineSale } from "@/lib/commerce/catalog";
import type { DB } from "@/lib/db/database";
import {
  ADMIN_CHANGED_BY_PREFIX,
  currentRevision,
  readProduct,
  readProducts,
  replaceProduct,
  revisionDocument,
  sameProduct,
} from "@/lib/db/product-store";

/**
 * Product editing in /admin: a draft per product, publish rules, publishing
 * and restoring earlier versions. The live product (products table) changes
 * only through publishDraft, which records a revision.
 *
 * Drafts always pass the product schema (the form can't save anything else).
 * The business rules in publishProblems are checked when publishing, and
 * shown on the edit page as a to-do list until then.
 */

export type SignOffKind = "label" | "safety";

/** A sign-off given, withdrawn or cleared on a draft; written into the history on publish. */
export type SignOffEvent = { kind: SignOffKind; approved: boolean; by: string; at: string; why?: string };

export type Draft = {
  product: Product;
  baseRevision: number;
  updatedAt: string;
  updatedBy: string;
  signoffs: SignOffEvent[];
};

/** What the publish rules need to know about the rest of the content. */
export type ContentContext = { ingredientIds: string[]; recipeSlugs: string[] };

type DraftRow = { document: string; base_revision: number; updated_at: string; updated_by: string; signoffs: string };

export function getDraft(db: DB, slug: string): Draft | null {
  const row = db
    .prepare("SELECT document, base_revision, updated_at, updated_by, signoffs FROM product_drafts WHERE slug = ?")
    .get(slug) as DraftRow | undefined;
  if (!row) return null;
  return {
    product: productSchema.parse(JSON.parse(row.document)),
    baseRevision: row.base_revision,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    signoffs: JSON.parse(row.signoffs) as SignOffEvent[],
  };
}

/** Slugs that have an unpublished draft. */
export function draftSlugs(db: DB): Set<string> {
  return new Set(db.prepare("SELECT slug FROM product_drafts").pluck().all() as string[]);
}

/**
 * Saves a draft. A new draft starts from the live product's current revision
 * (or, with `restart`, a replaced draft does too). A draft identical to the
 * live product is removed instead: there is nothing to publish.
 * Returns whether a draft now exists.
 */
export function saveDraft(
  db: DB,
  input: Product,
  options: { username: string; now?: Date; restart?: boolean; events?: SignOffEvent[] },
): { saved: boolean } {
  const product = productSchema.parse(input);
  const live = readProduct(db, product.slug);
  if (!live) throw new Error(`No product "${product.slug}"`);
  const at = (options.now ?? new Date()).toISOString();
  return db.transaction(() => {
    if (sameProduct(product, live)) {
      db.prepare("DELETE FROM product_drafts WHERE slug = ?").run(product.slug);
      return { saved: false };
    }
    const existing = getDraft(db, product.slug);
    const keep = existing && !options.restart;
    const base = keep ? existing.baseRevision : currentRevision(db, product.slug);
    const signoffs = [...(keep ? existing.signoffs : []), ...(options.events ?? [])];
    db.prepare(
      `INSERT INTO product_drafts (slug, document, base_revision, updated_at, updated_by, signoffs) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (slug) DO UPDATE SET document = excluded.document, base_revision = excluded.base_revision,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by, signoffs = excluded.signoffs`,
    ).run(product.slug, JSON.stringify(product), base, at, options.username, JSON.stringify(signoffs));
    return { saved: true };
  })();
}

// --- Label and safety sign-offs --------------------------------------------------

/** What a fact contributes to the label: its confirmed value, or just "not confirmed". */
const shown = (fact: { status: string; value?: unknown }) => (fact.status === "verified" ? { value: fact.value } : "pending");

/** Everything printed on the label (or shown as label information on the site). */
const labelFacts = (p: Product) =>
  JSON.stringify([
    p.name,
    p.category,
    shown(p.ingredients),
    shown(p.allergens),
    shown(p.nutrition),
    shown(p.storage),
    p.recipeVersion ?? null,
    p.variants.map((v) => [v.sku, v.sizeLabel, v.netWeightGrams]),
  ]);

/** What the safety review was based on. */
const safetyFacts = (p: Product) =>
  JSON.stringify([shown(p.ingredients), shown(p.allergens), shown(p.storage), shown(p.tcs), p.recipeVersion ?? null]);

/**
 * Clears a sign-off whose facts changed between `before` and `after`. A
 * change can never keep an approval it hasn't earned; approving again is a
 * separate, deliberate step (setSignOff).
 */
export function applySignOffRules(before: Product, after: Product): { product: Product; cleared: SignOffKind[] } {
  const cleared: SignOffKind[] = [];
  const review = { ...after.review };
  if (review.label && labelFacts(before) !== labelFacts(after)) {
    review.label = false;
    cleared.push("label");
  }
  if (review.safety && safetyFacts(before) !== safetyFacts(after)) {
    review.safety = false;
    cleared.push("safety");
  }
  return { product: { ...after, review }, cleared };
}

/** Why a sign-off can't be given (empty when it can). */
export function signOffProblems(product: Product, kind: SignOffKind): string[] {
  const needed: [boolean, string][] =
    kind === "label"
      ? [
          [product.ingredients.status === "verified", "ingredients"],
          [product.allergens.status === "verified", "allergens"],
          [product.storage.status === "verified", "storage instructions"],
        ]
      : [
          [product.storage.status === "verified", "storage instructions"],
          [product.tcs.status === "verified", "TCS classification"],
        ];
  const missing = needed.filter(([ok]) => !ok).map(([, what]) => what);
  return missing.length ? [`${kind === "label" ? "Label approval" : "The safety review"} needs these confirmed first: ${missing.join(", ")}.`] : [];
}

export const SIGN_OFF_LABELS: Record<SignOffKind, string> = { label: "Label approval", safety: "Safety review" };

/**
 * Saves an edit from the form as the draft, clearing any sign-off whose
 * facts changed (compared with the draft, or the live product if there is
 * no draft). Returns which sign-offs were cleared.
 */
export function saveEdit(
  db: DB,
  edited: Product,
  options: { username: string; now?: Date },
): { saved: boolean; cleared: SignOffKind[] } {
  const live = readProduct(db, edited.slug);
  if (!live) throw new Error(`No product "${edited.slug}"`);
  const before = getDraft(db, edited.slug)?.product ?? live;
  const { product, cleared } = applySignOffRules(before, edited);
  const at = (options.now ?? new Date()).toISOString();
  const events = cleared.map((kind) => ({ kind, approved: false, by: options.username, at, why: "facts changed" }));
  return { ...saveDraft(db, product, { ...options, events }), cleared };
}

/** Gives or withdraws a sign-off on the draft (creating one from the live product if needed). */
export function setSignOff(
  db: DB,
  slug: string,
  kind: SignOffKind,
  approved: boolean,
  options: { username: string; now?: Date },
): { ok: true } | { ok: false; problems: string[] } {
  const live = readProduct(db, slug);
  if (!live) return { ok: false, problems: ["There is no such product."] };
  const current = getDraft(db, slug)?.product ?? live;
  if (approved) {
    const problems = signOffProblems(current, kind);
    if (problems.length > 0) return { ok: false, problems };
  }
  if (current.review[kind] === approved) return { ok: true };
  const at = (options.now ?? new Date()).toISOString();
  saveDraft(db, { ...current, review: { ...current.review, [kind]: approved } }, {
    ...options,
    events: [{ kind, approved, by: options.username, at }],
  });
  return { ok: true };
}

/** Ends a note with a full stop if it has no closing punctuation, so the sign-off lines read as sentences. */
const sentence = (text: string) => (/[.!?…)"”]$/.test(text) ? text : `${text}.`);

/** One line per sign-off change, for the revision's reason. */
const describeSignOffs = (events: SignOffEvent[]) =>
  events.map(
    (e) =>
      `${SIGN_OFF_LABELS[e.kind]} ${e.approved ? "given" : e.why ? `cleared (${e.why})` : "withdrawn"} by ${e.by} at ${e.at}.`,
  );

// --- Photos ------------------------------------------------------------------------

export const MAX_PHOTOS = 12;

export type PhotoChange =
  | { op: "add"; image: Extract<ImageAsset, { kind: "image" }>; replace?: number }
  | { op: "alt"; index: number; alt: string }
  | { op: "move"; index: number; by: -1 | 1 }
  | { op: "remove"; index: number };

/** Shown when a product has no photos: the clearly labelled placeholder. */
export const placeholderFor = (p: Product): ImageAsset => ({
  kind: "placeholder",
  label: p.name,
  needed: "Product photography",
  aspect: "portrait",
});

export const altProblem = (alt: string) =>
  !alt.trim()
    ? "Describe the photo for people who can’t see it, e.g. “A 4 oz jar of The Original with a gold lid”."
    : alt.trim().length > 250
      ? "Keep the description under 250 characters."
      : null;

/**
 * Applies one photo change. The first image is the main one (product pages,
 * cards, social previews). A product always has at least one image: the
 * placeholder comes back when the last photo is removed, and goes when the
 * first photo is added. Files are never deleted here: past versions may
 * still use them (see `npm run db:media-unused`).
 */
export function changePhotos(p: Product, change: PhotoChange): Product {
  const images = [...p.images];
  const photo = (i: number) => {
    if (!Number.isInteger(i) || i < 0 || i >= images.length) throw new Error("That photo isn’t there any more. Reload the page.");
    return images[i];
  };
  switch (change.op) {
    case "add": {
      const problem = altProblem(change.image.alt);
      if (problem) throw new Error(problem);
      const image = { ...change.image, alt: change.image.alt.trim() };
      if (change.replace !== undefined) {
        photo(change.replace);
        images[change.replace] = image;
        return { ...p, images };
      }
      const photos = images.filter((i) => i.kind === "image");
      if (photos.length >= MAX_PHOTOS) throw new Error(`A product can have up to ${MAX_PHOTOS} photos.`);
      return { ...p, images: [...photos, image] };
    }
    case "alt": {
      const current = photo(change.index);
      if (current.kind !== "image") throw new Error("Placeholders don’t have a description.");
      const problem = altProblem(change.alt);
      if (problem) throw new Error(problem);
      images[change.index] = { ...current, alt: change.alt.trim() };
      return { ...p, images };
    }
    case "move": {
      photo(change.index);
      const to = change.index + change.by;
      if (to < 0 || to >= images.length) return p;
      [images[change.index], images[to]] = [images[to], images[change.index]];
      return { ...p, images };
    }
    case "remove": {
      photo(change.index);
      images.splice(change.index, 1);
      return { ...p, images: images.length ? images : [placeholderFor(p)] };
    }
  }
}

/** Applies a photo change to the draft (made from the live product if needed). */
export function editPhotos(db: DB, slug: string, change: PhotoChange, options: { username: string; now?: Date }): { saved: boolean } {
  const live = readProduct(db, slug);
  if (!live) throw new Error(`No product "${slug}"`);
  const current = getDraft(db, slug)?.product ?? live;
  return saveEdit(db, changePhotos(current, change), options);
}

// --- Allergen reminder ---------------------------------------------------------------

/**
 * Words in an ingredient line that usually mean a major food allergen, and
 * what the "Contains" list would be expected to mention. Only a prompt to
 * double-check: the approved label decides what is correct.
 */
const ALLERGEN_HINTS: { pattern: RegExp; expect: string }[] = [
  // Not plant milks and creams ("coconut milk", "almond milk", "cashew cream").
  { pattern: /(?<!(?:coconut|almond|oat|soy|cashew|rice) )(?:\bmilk|\bcream\b)|\bcheese|\bwhey\b|\bcasein/i, expect: "milk" },
  { pattern: /\beggs?\b/i, expect: "egg" },
  { pattern: /\bfish\b|\banchov|\bsalmon|\btuna\b|\bcod\b/i, expect: "fish" },
  { pattern: /\bshrimp|\bcrab|\blobster|\bprawn/i, expect: "shellfish" },
  { pattern: /\bpeanuts?\b/i, expect: "peanut" },
  { pattern: /\bwheat\b/i, expect: "wheat" },
  { pattern: /\bsoy/i, expect: "soy" },
  { pattern: /\bsesame|\btahini/i, expect: "sesame" },
  ...["almond", "cashew", "macadamia", "pecan", "walnut", "pistachio", "hazelnut", "brazil nut", "pine nut"].map((nut) => ({
    pattern: new RegExp(`\\b${nut}`, "i"),
    expect: nut,
  })),
];

export function allergenReminders(product: Product): string[] {
  const ingredients = product.ingredients.status === "verified" ? product.ingredients.value : (product.ingredients.draft ?? []);
  const allergens = product.allergens.status === "verified" ? product.allergens.value : product.allergens.draft;
  if (ingredients.length === 0) return [];
  const listed = (allergens?.contains ?? []).join(" | ").toLowerCase();
  const reminders: string[] = [];
  for (const hint of ALLERGEN_HINTS) {
    const line = ingredients.find((i) => hint.pattern.test(i));
    if (line && !listed.includes(hint.expect)) {
      reminders.push(`The ingredients mention “${line}”, but the allergen list doesn’t mention ${hint.expect}. Check the label.`);
    }
  }
  return reminders;
}

export function discardDraft(db: DB, slug: string): void {
  db.prepare("DELETE FROM product_drafts WHERE slug = ?").run(slug);
}

/**
 * Everything that stops a draft from being published, in plain words.
 * Empty means it can be published. These are the same rules the content
 * tests apply to src/content/products.ts, plus the ones only editing needs.
 */
export function publishProblems(draft: Product, live: Product, others: Product[], context: ContentContext): string[] {
  const problems: string[] = [];

  // Printed on jars and linked from QR codes: never changed here.
  if (draft.slug !== live.slug) problems.push("The product’s web address (slug) can’t be changed.");
  // A first QR code can be added (see src/lib/admin/qr.ts); after that it never changes.
  if (live.qrCode && draft.qrCode !== live.qrCode) problems.push("The QR code can’t be changed: jars in circulation point to it.");
  if (draft.qrCode && draft.qrCode !== live.qrCode) {
    const owner = others.find((o) => o.slug !== draft.slug && o.qrCode === draft.qrCode);
    if (owner) problems.push(`The QR code ${draft.qrCode} already belongs to ${owner.name}.`);
  }

  // Sizes can be added, not removed: past orders refer to their SKUs.
  const skus = draft.variants.map((v) => v.sku);
  for (const sku of live.variants.map((v) => v.sku)) {
    if (!skus.includes(sku)) problems.push(`The size with SKU ${sku} can’t be removed.`);
  }
  const duplicates = skus.filter((sku, i) => skus.indexOf(sku) !== i);
  for (const sku of new Set(duplicates)) problems.push(`SKU ${sku} is used for more than one size.`);
  for (const other of others) {
    if (other.slug === draft.slug) continue;
    for (const sku of skus) {
      if (other.variants.some((v) => v.sku === sku)) problems.push(`SKU ${sku} already belongs to ${other.name}.`);
    }
  }

  // Unreleased products never appear as available.
  if (draft.status === "published" && draft.availability === "coming-soon") {
    problems.push("A product that is coming soon can’t be shown on the site. Hide it, or change its availability.");
  }

  // "Available online" must be true: complete, approved label information and a confirmed price.
  if (draft.availability === "online") {
    const missing = missingForOnlineSale(draft);
    if (missing.length > 0) problems.push(`To sell online, this still needs: ${missing.join(", ")}.`);
    if (!draft.variants.some((v) => v.price.status === "verified")) {
      problems.push("To sell online, at least one size needs a confirmed price.");
    }
  }

  // A sign-off only stands on confirmed facts (a restored or imported version could say otherwise).
  if (draft.review.label) problems.push(...signOffProblems(draft, "label"));
  if (draft.review.safety) problems.push(...signOffProblems(draft, "safety"));

  for (const id of draft.featuredIngredients) {
    if (!context.ingredientIds.includes(id)) problems.push(`Featured ingredient “${id}” doesn’t exist.`);
  }
  for (const slug of draft.relatedRecipes) {
    if (!context.recipeSlugs.includes(slug)) problems.push(`Related recipe “${slug}” doesn’t exist.`);
  }
  return problems;
}

export type PublishResult = { ok: true } | { ok: false; problems: string[] };

/**
 * Publishes a product's draft: checks it, replaces the live product, records
 * a revision ("admin:<username>") and removes the draft. All or nothing.
 */
export function publishDraft(
  db: DB,
  slug: string,
  options: { username: string; reason?: string; now?: Date; context: ContentContext },
): PublishResult {
  return db.transaction((): PublishResult => {
    const draft = getDraft(db, slug);
    const live = readProduct(db, slug);
    if (!draft || !live) return { ok: false, problems: ["There is no draft to publish."] };
    if (draft.baseRevision !== currentRevision(db, slug)) {
      return {
        ok: false,
        problems: [
          "The live product has changed since this draft was started, so publishing it could undo that change. " +
            "Check the history, then discard this draft and make your edits again.",
        ],
      };
    }
    if (sameProduct(draft.product, live)) return { ok: false, problems: ["Nothing to publish: the draft matches the live product."] };
    const problems = publishProblems(draft.product, live, readProducts(db), options.context);
    // Codes used by any product before, deleted ones included, are never given out again.
    const code = draft.product.qrCode;
    if (code && code !== live.qrCode) {
      const past = db
        .prepare("SELECT 1 FROM product_revisions WHERE json_extract(document, '$.qrCode') = ? AND slug <> ? LIMIT 1")
        .get(code, slug);
      if (past) problems.push(`The QR code ${code} was used by another product before. Choose another.`);
    }
    if (problems.length > 0) return { ok: false, problems };

    replaceProduct(db, draft.product, {
      changedBy: `${ADMIN_CHANGED_BY_PREFIX}${options.username}`,
      reason: [sentence(options.reason?.trim().slice(0, 500) || "Published from the admin area"), ...describeSignOffs(draft.signoffs)].join(" "),
      at: (options.now ?? new Date()).toISOString(),
    });
    discardDraft(db, slug);
    return { ok: true };
  })();
}

/** Makes an earlier version the draft (replacing any draft), ready to preview and publish. */
export function restoreAsDraft(db: DB, slug: string, revisionId: number, options: { username: string; now?: Date }): void {
  const document = revisionDocument(db, slug, revisionId);
  if (document === null) throw new Error("That version doesn’t exist.");
  const parsed = productSchema.safeParse(document);
  if (!parsed.success) throw new Error("That version can’t be restored: it no longer fits the current product format.");
  const live = readProduct(db, slug);
  if (live && sameProduct(parsed.data, live)) throw new Error("That version is the same as the live product.");
  saveDraft(db, parsed.data, { ...options, restart: true });
}
