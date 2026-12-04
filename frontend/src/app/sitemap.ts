import type { MetadataRoute } from "next";

const BASE = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

/** Screens that read the same for everyone. Personal pages (plan, shared links, data) are left out. */
const PUBLIC = ["/", "/explore", "/guide", "/about"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC.map((path) => ({
    url: `${BASE}${path === "/" ? "" : path}`,
    changeFrequency: path === "/about" ? "monthly" : "daily",
    priority: path === "/" ? 1 : 0.6,
  }));
}
