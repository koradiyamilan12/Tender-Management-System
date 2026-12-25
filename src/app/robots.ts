import type { MetadataRoute } from "next";

/**
 * TenderFlow is a private, authenticated ERP — no public content should be
 * crawled or indexed. All dashboard routes also emit `noindex` metadata.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
    },
  };
}
