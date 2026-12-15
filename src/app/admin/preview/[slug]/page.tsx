import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductDetail } from "@/components/products/ProductDetail";
import { Container } from "@/components/ui/primitives";
import { features } from "@/config/features";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { getDraft } from "@/lib/admin/product-editor";
import { buildCatalog } from "@/lib/commerce/catalog";
import { readProduct } from "@/lib/db/product-store";

export const metadata: Metadata = { title: "Preview" };

/** The product page exactly as visitors would see it with the draft published (no buying from here). */
export default function PreviewPage({ params }: PageProps<"/admin/preview/[slug]">) {
  return (
    <Suspense fallback={<Container className="py-12 text-cream/75">Loading…</Container>}>
      <Preview params={params} />
    </Suspense>
  );
}

async function Preview({ params }: { params: PageProps<"/admin/preview/[slug]">["params"] }) {
  await requireAdmin();
  const { slug } = await params;
  const db = getAdminDatabase();
  const live = readProduct(db, slug);
  if (!live) notFound();
  const draft = getDraft(db, slug);
  const product = draft?.product ?? live;
  const wouldSell = buildCatalog([product], { commerceEnabled: features.commerce }).length > 0;

  return (
    <>
      <div role="note" className="sticky top-0 z-50 bg-navy-soft text-cream">
        <Container className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <p>
            <strong>{draft ? "Preview of the draft: not published." : "No draft: this is the live version."}</strong>{" "}
            {product.status === "draft" && "This product is hidden from visitors. "}
            {wouldSell && "Visitors could buy it online."}
          </p>
          <Link href={`/admin/products/${slug}`} className="underline decoration-gold underline-offset-4">
            Back to editing
          </Link>
        </Container>
      </div>
      <ProductDetail product={product} cottage={features.regulatoryMode === "cottage"} />
    </>
  );
}
