import { ImageResponse } from "next/og";
import { getProduct, getProducts, getSite } from "@/lib/content";
import { OG_SIZE, colors, ogFonts, publicDataUri } from "@/lib/og";

export const alt = "A jar of Bo’s Mixed Nut Butter";
export const size = OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams() {
  return (await getProducts()).map((p) => ({ slug: p.slug }));
}

/** Product social card: the jar, the product name and the supplied navy wordmark. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const product = await getProduct((await params).slug);
  if (!product) return new Response("Not found", { status: 404 });

  const site = getSite();
  const photo = product.images.find((i) => i.kind === "image");
  const [fonts, wordmark, photoUri] = await Promise.all([
    ogFonts(),
    publicDataUri("/branding/09_Master_Wordmark_Navy.svg"),
    photo ? publicDataUri(photo.src) : Promise.resolve(null),
  ]);

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: colors.cream, fontFamily: "Caslon" }}>
        {photoUri && photo?.kind === "image" && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 470,
              margin: 36,
              background: colors.paper,
              border: `2px solid ${colors.gold}`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
            <img src={photoUri} height={480} width={Math.round((480 * photo.width) / photo.height)} alt="" />
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, padding: "0 72px 0 40px" }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 5, color: colors.red, textTransform: "uppercase" }}>
            {product.category}
          </div>
          <div style={{ display: "flex", marginTop: 18, fontFamily: "Caslon Display", fontSize: 104, lineHeight: 1, color: colors.navy }}>
            {product.name}
          </div>
          <div style={{ display: "flex", marginTop: 20, fontSize: 32, fontStyle: "italic", color: colors.inkMuted }}>
            {product.variants[0].sizeLabel}
          </div>
          <div style={{ width: 96, height: 2, marginTop: 40, background: colors.gold }} />
          <div style={{ display: "flex", alignItems: "center", marginTop: 36 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
            <img src={wordmark} width={161} height={100} alt="" />
            <div style={{ display: "flex", marginLeft: 28, fontSize: 26, fontStyle: "italic", color: colors.navy, maxWidth: 300, lineHeight: 1.25 }}>
              {site.tagline}
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
