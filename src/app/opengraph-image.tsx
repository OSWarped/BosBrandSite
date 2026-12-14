import { ImageResponse } from "next/og";
import { getFeaturedProduct, getSite } from "@/lib/content";
import { OG_SIZE, colors, ogFonts, publicDataUri } from "@/lib/og";
import { DEFAULT_SOCIAL_ALT } from "@/lib/seo";

export const alt = DEFAULT_SOCIAL_ALT;
export const size = OG_SIZE;
export const contentType = "image/png";

/** Default social card for every page without its own image. */
export default async function Image() {
  const site = getSite();
  const jar = (await getFeaturedProduct())?.images.find((i) => i.kind === "image");
  const [fonts, wordmark, jarUri] = await Promise.all([
    ogFonts(),
    publicDataUri("/branding/08_Master_Wordmark_Cream.svg"),
    jar ? publicDataUri(jar.src) : Promise.resolve(null),
  ]);

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: colors.navy, fontFamily: "Caslon" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, padding: "0 72px 0 88px" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
          <img src={wordmark} width={372} height={231} alt="" />
          <div style={{ display: "flex", flexDirection: "column", marginTop: 40, fontSize: 48, fontStyle: "italic", color: colors.cream, lineHeight: 1.2 }}>
            {/* One sentence per line: "Short on Ingredients." / "Long on Flavor." */}
            {site.tagline.split(/(?<=\.)\s+/).map((line) => (
              <div key={line} style={{ display: "flex" }}>
                {line}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 36 }}>
            <div style={{ width: 56, height: 2, background: colors.gold }} />
            <div style={{ width: 10, height: 10, margin: "0 14px", background: colors.gold, transform: "rotate(45deg)" }} />
            <div style={{ display: "flex", fontSize: 22, letterSpacing: 5, color: colors.gold, textTransform: "uppercase" }}>
              {`Made in ${site.location.city}, ${site.location.region}`}
            </div>
          </div>
        </div>

        {jarUri && jar?.kind === "image" && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 400,
              height: "100%",
              background: colors.cream,
              borderLeft: `6px solid ${colors.red}`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
            <img src={jarUri} height={480} width={Math.round((480 * jar.width) / jar.height)} alt="" />
          </div>
        )}
      </div>
    ),
    { ...size, fonts },
  );
}
