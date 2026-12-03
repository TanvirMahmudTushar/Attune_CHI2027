import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Attune: CHI, tuned to you",
    short_name: "Attune",
    description: "Plan CHI around your interests and your energy. Private, offline-capable, no login.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["productivity", "education"],
    lang: "en",
    dir: "ltr",
    // Long-press the home-screen icon to jump straight to a screen.
    shortcuts: [
      { name: "My plan", short_name: "Plan", url: "/plan", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "What is on now", short_name: "Now", url: "/", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Explore the programme", short_name: "Explore", url: "/explore", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "First-timer guide", short_name: "Guide", url: "/guide", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
