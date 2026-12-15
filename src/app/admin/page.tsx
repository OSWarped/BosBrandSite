import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/admin/actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { draftSlugs } from "@/lib/admin/product-editor";
import { formatCents, missingForOnlineSale } from "@/lib/commerce/catalog";
import { readProducts } from "@/lib/db/product-store";

export const metadata: Metadata = { title: "Products" };

export default function AdminHomePage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Products" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <ProductList />
        </Suspense>
      </Container>
    </>
  );
}

async function ProductList() {
  const admin = await requireAdmin();
  const db = getAdminDatabase();
  const products = readProducts(db);
  const drafts = draftSlugs(db);
  const fromFiles = getEnv().PRODUCT_SOURCE !== "database";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-ink-muted">
          Signed in as <strong className="text-navy">{admin.username}</strong>. Choose a product to edit it.
        </p>
        <form action={signOut}>
          <button type="submit" className={buttonClass("secondary")}>
            Sign out
          </button>
        </form>
      </div>

      {fromFiles && (
        <p role="note" className="border-l-2 border-gold bg-paper px-5 py-4 text-sm text-ink-muted">
          The public site reads products from <code>src/content/products.ts</code> (PRODUCT_SOURCE=files). This list
          shows the database.
        </p>
      )}

      {products.length === 0 ? (
        <p className="text-ink-muted">The database has no products yet. Run npm run db:import-products.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
            <caption className="sr-only">Products in the database</caption>
            <thead>
              <tr className="border-b border-navy/20">
                <th scope="col" className="py-3 pr-4">Product</th>
                <th scope="col" className="py-3 pr-4">Status</th>
                <th scope="col" className="py-3 pr-4">Availability</th>
                <th scope="col" className="py-3 pr-4">Prices</th>
                <th scope="col" className="py-3">Needed to sell online</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const missing = missingForOnlineSale(p);
                return (
                  <tr key={p.slug} className="border-b border-navy/10 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold text-navy">
                      <Link href={`/admin/products/${p.slug}`} className="underline decoration-gold underline-offset-4 hover:text-red">
                        {p.name}
                      </Link>{" "}
                      <span className="font-normal text-ink-muted">{p.category}</span>
                      {drafts.has(p.slug) && <span className="ml-2 label-caps text-[0.7rem] text-red">Unpublished draft</span>}
                      <span className="block font-mono text-xs font-normal text-ink-muted">{p.slug}</span>
                    </th>
                    <td className="py-3 pr-4">{p.status === "published" ? "Published" : "Draft"}</td>
                    <td className="py-3 pr-4">{p.availability}</td>
                    <td className="py-3 pr-4">
                      <ul>
                        {p.variants.map((v) => (
                          <li key={v.sku}>
                            {v.sizeLabel}:{" "}
                            {v.price.status === "verified" ? formatCents(v.price.value.amountCents) : "pending"}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="py-3">{missing.length ? missing.join(", ") : "Nothing: ready"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
