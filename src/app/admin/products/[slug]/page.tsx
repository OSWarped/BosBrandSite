import { createHash } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { discardProductDraft } from "@/app/admin/products/actions";
import { DeleteProductPanel } from "@/components/admin/DeleteProductPanel";
import { PhotoManager } from "@/components/admin/PhotoManager";
import { ProductEditForm } from "@/components/admin/ProductEditForm";
import { QrCodeForm } from "@/components/admin/QrCodePanel";
import { PublishPanel } from "@/components/admin/PublishPanel";
import { RevisionHistory } from "@/components/admin/RevisionHistory";
import { SignOffPanel } from "@/components/admin/SignOffPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { everPublished } from "@/lib/admin/product-create";
import { allergenReminders, getDraft, publishProblems, signOffProblems } from "@/lib/admin/product-editor";
import { productToForm } from "@/lib/admin/product-form";
import { notPrintableReason, qrLink, qrSvg } from "@/lib/admin/qr";
import { content } from "@/lib/content";
import { listRevisions, readProduct, readProducts } from "@/lib/db/product-store";
import { readAllRecipes } from "@/lib/recipes";

export const metadata: Metadata = { title: "Edit product" };

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

export default function EditProductPage({ params, searchParams }: PageProps<"/admin/products/[slug]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Edit product" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Editor params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

async function Editor({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/products/[slug]">["params"];
  searchParams: PageProps<"/admin/products/[slug]">["searchParams"];
}) {
  await requireAdmin();
  const { slug } = await params;
  const { created } = await searchParams;
  const db = getAdminDatabase();
  const live = readProduct(db, slug);
  if (!live) notFound();
  const draft = getDraft(db, slug);
  const current = draft?.product ?? live;
  const recipes = readAllRecipes();
  const context = { ingredientIds: content.ingredients.map((i) => i.id), recipeSlugs: recipes.map((r) => r.slug) };
  const problems = draft ? publishProblems(draft.product, live, readProducts(db), context) : [];
  const revisions = listRevisions(db, slug).reverse();
  const reminders = allergenReminders(current);
  const formValues = productToForm(current);
  // Remount the form only when its own values change (not, say, when a photo is added), so unsaved typing survives.
  const formKey = createHash("sha256").update(JSON.stringify(formValues)).digest("hex").slice(0, 16);
  const fromFiles = getEnv().PRODUCT_SOURCE !== "database";
  const deletable = !everPublished(db, slug);
  const { siteUrl } = getEnv();
  const qr = {
    live: live.qrCode,
    draft: draft?.product.qrCode !== live.qrCode ? draft?.product.qrCode : undefined,
    notPrintable: notPrintableReason(siteUrl),
  };
  const shownCode = qr.live ?? qr.draft;
  const qrPreview = shownCode ? `data:image/svg+xml;base64,${Buffer.from(await qrSvg(qrLink(siteUrl, shownCode))).toString("base64")}` : null;

  return (
    <div className="grid gap-14 lg:grid-cols-12">
      <div className="space-y-10 lg:col-span-8">
        <p>
          <Link href="/admin" className="underline decoration-gold underline-offset-4 hover:text-gold">
            All products
          </Link>
        </p>
        <h2 className="font-display text-display">{current.name}</h2>
        {created === "1" && revisions.length === 1 && (
          <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
            Created. It’s hidden and “coming soon” until you fill it in, save and publish. Its web address is /products/{slug}.
          </p>
        )}
        {fromFiles && (
          <p role="note" className="border-l-2 border-red bg-navy-soft px-5 py-4 text-sm">
            The public site reads products from the files (PRODUCT_SOURCE=files), so publishing here won’t change it.
          </p>
        )}
        <ProductEditForm
          slug={slug}
          dataKey={formKey}
          initial={formValues}
          ingredients={content.ingredients.map((i) => ({ value: i.id, label: i.name }))}
          recipes={recipes.map((r) => ({ value: r.slug, label: r.status === "draft" ? `${r.title} (hidden)` : r.title }))}
        />
        <section aria-labelledby="photos-title" className="space-y-4">
          <h2 id="photos-title" className="font-serif text-title">
            Photos
          </h2>
          <p className="text-sm text-cream/75">
            The first photo is the main one on product pages, product cards and social previews. Changes go into the draft.
          </p>
          <PhotoManager slug={slug} images={current.images} uploadsEnabled={Boolean(getEnv().UPLOADS_PATH)} />
        </section>
        <p className="text-sm text-cream/75">The web address isn’t editable here.</p>
      </div>

      <aside className="space-y-10 lg:col-span-4">
        <section aria-labelledby="draft-title" className="space-y-5 border border-gold/50 bg-navy-soft p-6">
          <h2 id="draft-title" className="font-serif text-title">
            {draft ? "Draft" : "No draft"}
          </h2>
          {draft ? (
            <>
              <p className="text-sm text-cream/75">
                Saved by {draft.updatedBy}, {when(draft.updatedAt)}. Not live yet.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href={`/admin/preview/${slug}`} className={buttonClass("secondary")}>
                  Preview
                </Link>
                <form action={discardProductDraft.bind(null, slug)}>
                  <button type="submit" className={buttonClass("secondary")}>
                    Discard draft
                  </button>
                </form>
              </div>
              {problems.length > 0 && (
                <div className="text-sm">
                  <p className="font-semibold text-red-soft">Before publishing:</p>
                  <ul className="mt-2 list-disc pl-5">
                    {problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-cream/75">The form shows the live version. Saving a change creates a draft.</p>
          )}
          {/* Always mounted, so its confirmation survives the draft disappearing on publish. */}
          <PublishPanel slug={slug} hasDraft={Boolean(draft)} />
        </section>

        <section aria-labelledby="signoff-title" className="space-y-4 border border-gold/50 bg-navy-soft p-6">
          <h2 id="signoff-title" className="font-serif text-title">
            Sign-offs
          </h2>
          <p className="text-sm text-cream/75">
            Needed before a product can be sold online. They’re given on the draft and go live when it’s published. Check the
            preview against the printed label first.
          </p>
          {reminders.length > 0 && (
            <div role="note" className="border-l-2 border-red bg-navy px-4 py-3 text-sm">
              <p className="font-semibold">Allergen reminder</p>
              <ul className="mt-1 list-disc pl-5">
                {reminders.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          <SignOffPanel
            slug={slug}
            review={current.review}
            blockers={{ label: signOffProblems(current, "label"), safety: signOffProblems(current, "safety") }}
          />
        </section>

        <section aria-labelledby="qr-title" className="space-y-4 border border-gold/50 bg-navy-soft p-6">
          <h2 id="qr-title" className="font-serif text-title">
            QR code
          </h2>
          {qr.live ? (
            <p className="text-sm">
              <strong className="font-mono">{qr.live}</strong>: the link <span className="font-mono">/p/{qr.live}</span> opens this
              product’s page. It’s permanent and can’t be changed.
            </p>
          ) : qr.draft ? (
            <p className="text-sm">
              <strong className="font-mono">{qr.draft}</strong> is in the draft. It goes live when you publish, and can’t be changed
              after that.
            </p>
          ) : (
            <p className="text-sm text-cream/75">
              No QR code yet. Choose a short code: once published it’s permanent, because printed jars will point to it.
            </p>
          )}
          {!qr.live && <QrCodeForm slug={slug} suggested={qr.draft ?? (slug.length <= 40 ? slug : "")} />}
          {qrPreview && shownCode && (
            <figure className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URL */}
              <img src={qrPreview} alt={`QR code for ${qrLink(siteUrl, shownCode)}`} width={160} height={160} className="bg-white" />
              <figcaption className="break-all text-sm text-cream/75">Holds {qrLink(siteUrl, shownCode)}</figcaption>
            </figure>
          )}
          {qr.live && live.status !== "published" && (
            <p className="text-sm text-cream/75">While the product is hidden, the link shows “page not found”.</p>
          )}
          {qr.live &&
            (qr.notPrintable ? (
              <p role="note" className="border-l-2 border-red bg-navy px-4 py-3 text-sm">
                Not ready to print. {qr.notPrintable} Downloads open once the site has its public https:// address; the code
                stays the same.
              </p>
            ) : (
              <div className="flex flex-wrap gap-3">
                <a href={`/admin/products/${slug}/qr?format=svg`} download className={buttonClass("secondary")}>
                  Download SVG
                </a>
                <a href={`/admin/products/${slug}/qr?format=png`} download className={buttonClass("secondary")}>
                  Download PNG
                </a>
              </div>
            ))}
        </section>

        <section aria-labelledby="history-title" className="space-y-4">
          <h2 id="history-title" className="font-serif text-title">
            History
          </h2>
          <RevisionHistory slug={slug} revisions={revisions} />
        </section>

        {deletable && (
          <section aria-labelledby="delete-title" className="space-y-4 border border-cream/30 p-6">
            <h2 id="delete-title" className="font-serif text-title">
              Delete
            </h2>
            <p className="text-sm text-cream/75">This product has never been on the site, so it can be deleted.</p>
            <DeleteProductPanel slug={slug} name={live.name} />
          </section>
        )}
      </aside>
    </div>
  );
}
