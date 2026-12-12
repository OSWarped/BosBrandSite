import { Libre_Caslon_Display, Libre_Caslon_Text, Source_Sans_3 } from "next/font/google";

export const caslonText = Libre_Caslon_Text({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--font-caslon-text",
  display: "swap",
});

export const caslonDisplay = Libre_Caslon_Display({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-caslon-display",
  display: "swap",
});

export const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
});

export const fontVariables = [caslonText.variable, caslonDisplay.variable, sourceSans.variable].join(" ");
