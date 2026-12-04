import type { MetadataRoute } from "next";

const BASE = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

/** Public programme pages may be indexed; personal and API routes may not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/v1/", "/shared", "/settings/data"] }],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
