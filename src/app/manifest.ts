import type { MetadataRoute } from "next";

// Lets phones install BudgetBudie to the home screen and open it like an app.
// Installing needs an HTTPS address, such as the one Tailscale gives you.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BudgetBudie",
    short_name: "BudgetBudie",
    description: "Self-hosted family budgeting",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0d1412",
    theme_color: "#0e7a55",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Add expense", url: "/add", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Scan receipt", url: "/receipts", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
