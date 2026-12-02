import type { MetadataRoute } from "next";

/** Public programme pages may be indexed; personal and API routes may not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/v1/", "/shared", "/settings/data"] }],
  };
}
