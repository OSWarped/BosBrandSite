import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/products/ProductDetail";
import { JsonLd } from "@/components/seo/JsonLd";
import { features } from "@/config/features";
import { getCatalog, getProduct, getProducts } from "@/lib/content";
import { pageMetadata, seoContext } from "@/lib/seo";
import { breadcrumbLd, productLd } from "@/lib/structured-data";

export async function generateStaticParams() {
  return (await getProducts()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  if (!product) return {};
  return pageMetadata({
    title: product.seo.title ?? `${product.name} ${product.category}`,
    description: product.seo.description ?? product.shortDescription,
    path: `/products/${product.slug}`,
    image: "route",
  });
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();

  // Present only when commerce is on, the product sells online and its price is confirmed.
  const forSale = (await getCatalog()).find((item) => item.productSlug === product.slug);
  const ctx = seoContext();
  const cottage = features.regulatoryMode === "cottage";

  return (
    <>
      <JsonLd
        nodes={[
          productLd(product, ctx, { commerceEnabled: features.commerce }),
          breadcrumbLd(
            [
              { name: "Our Products", path: "/products" },
              { name: product.name, path: `/products/${product.slug}` },
            ],
            ctx,
          ),
        ]}
      />
      <ProductDetail product={product} forSale={forSale} cottage={cottage} />
    </>
  );
}
