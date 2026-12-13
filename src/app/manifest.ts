import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bo’s",
    short_name: "Bo’s",
    description: "Short on Ingredients. Long on Flavor. Mixed nut butter made in Fulshear, Texas.",
    start_url: "/",
    display: "browser",
    background_color: "#FFF0CC",
    theme_color: "#071628",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
