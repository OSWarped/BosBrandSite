import type { Metadata } from "next";
import { fontVariables } from "./fonts";
import "./globals.css";

// Full metadata, Open Graph and structured data arrive in Stage 7.
export const metadata: Metadata = {
  title: {
    default: "Bo’s | Short on Ingredients. Long on Flavor.",
    template: "%s | Bo’s",
  },
  description:
    "Bo’s makes The Original Mixed Nut Butter, a blend of almonds, cashews, macadamias and coconut, in Fulshear, Texas.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
