import { ImageResponse } from "next/og";
import { colors, publicDataUri } from "@/lib/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the supplied round emblem on cream (iOS needs a PNG). */
export default async function AppleIcon() {
  const emblem = await publicDataUri("/branding/03_Round_Emblem.svg");
  return new ImageResponse(
    (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", background: colors.cream }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
        <img src={emblem} width={148} height={149} alt="" />
      </div>
    ),
    size,
  );
}
