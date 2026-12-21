import type { MetadataRoute } from "next";
import { seoOrigin } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/yonetim", "/panel", "/onizleme", "/api/", "/times", "/d/", "/tr/tasarla", "/en/tasarla", "/tr/davetiye-olustur", "/en/davetiye-olustur", "/tr/gazete-tasarla", "/en/gazete-tasarla", "/tr/gazete-olustur", "/en/gazete-olustur", "/tr/etsy", "/en/etsy"],
    },
    sitemap: `${seoOrigin()}/sitemap.xml`,
    host: seoOrigin(),
  };
}
