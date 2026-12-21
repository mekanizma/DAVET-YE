import type { Metadata } from "next";
import { SITE } from "@/data/site";
import { HOME_DESCRIPTION_EN } from "@/i18n/marketing";
import type { Locale } from "@/i18n/locale";

const FALLBACK_ORIGIN = "https://davetanisi.com";

export function siteUrl() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || FALLBACK_ORIGIN;
  try {
    return new URL(raw).origin;
  } catch {
    return FALLBACK_ORIGIN;
  }
}

/**
 * Origin for canonical, hreflang, sitemap and structured data. Cloudflare 301s www to the apex,
 * so a www site URL would make every canonical point at a redirect.
 */
export function seoOrigin() {
  const origin = siteUrl();
  try {
    const url = new URL(origin);
    if (url.hostname === "www.davetanisi.com") url.hostname = "davetanisi.com";
    return url.origin;
  } catch {
    return origin;
  }
}

export const HOME_TITLE = "Davetanisi — Dijital davetiye ve düğün gazetesi";
export const HOME_DESCRIPTION =
  "Düğün, nişan ve kına için telefonda açılan dijital davetiye. Tek bağlantıyla paylaşın, katılım yanıtlarını izleyin, hikâyenizi Türkiye ve KKTC’de gazeteye taşıyın.";

/** Google / geo targeting: Türkiye + Kuzey Kıbrıs Türk Cumhuriyeti */
export const GEO = {
  "geo.region": "TR",
  "geo.placename": "Türkiye, KKTC",
  "geo.country": "TR",
  "geo.region:alt": "CY",
  "geo.placename:alt": "Lefkoşa, KKTC",
  "ICBM": "41.0082, 28.9784",
  "content-language": "tr",
};

const AREA_SERVED_TR = [
  { "@type": "Country", name: "Türkiye" },
  { "@type": "Country", name: "Kuzey Kıbrıs Türk Cumhuriyeti" },
  { "@type": "City", name: "İstanbul" },
  { "@type": "City", name: "Lefkoşa" },
] as const;

const AREA_SERVED_EN = [
  { "@type": "Country", name: "Turkey" },
  { "@type": "Country", name: "Northern Cyprus" },
  { "@type": "City", name: "Istanbul" },
  { "@type": "City", name: "Nicosia" },
] as const;

const KEYWORDS_TR = [
  "dijital davetiye",
  "düğün davetiyesi",
  "kına davetiyesi",
  "nişan davetiyesi",
  "online davetiye",
  "düğün gazetesi",
  "katılım formu",
  "Davetanisi",
  "İstanbul",
  "Türkiye",
  "KKTC",
  "Kuzey Kıbrıs",
  "Lefkoşa",
  "Kıbrıs düğün davetiyesi",
];

const KEYWORDS_EN = [
  "digital invitation",
  "wedding invitation",
  "henna night invitation",
  "engagement invitation",
  "online invitation",
  "wedding newspaper",
  "RSVP form",
  "Davetanisi",
  "Istanbul",
  "Turkey",
  "Northern Cyprus",
  "TRNC",
  "Nicosia",
  "Cyprus wedding invitation",
];

export function pageMeta(opts: {
  title: string;
  description: string;
  path: string;
  image?: string;
  index?: boolean;
}): Metadata {
  const full = opts.title.includes("Davetanisi") ? opts.title : `${opts.title} · Davetanisi`;
  const image = opts.image || "/og.jpg";
  const index = opts.index !== false;
  const locale: Locale = opts.path.startsWith("/en") ? "en" : "tr";
  const trPath = opts.path.replace(/^\/(en|tr)/, "/tr");
  const enPath = opts.path.replace(/^\/(en|tr)/, "/en");
  return {
    title: { absolute: full },
    description: opts.description,
    alternates: {
      canonical: opts.path,
      // "tr" (not "tr-TR") so Turkish searchers in KKTC are targeted as well as Türkiye.
      languages: { tr: trPath, en: enPath, "x-default": trPath },
    },
    keywords: locale === "en" ? [...KEYWORDS_EN] : [...KEYWORDS_TR],
    other: {
      ...GEO,
      "content-language": locale === "en" ? "en" : "tr",
    },
    robots: index
      ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } }
      : { index: false, follow: false },
    openGraph: {
      type: "website",
      locale: locale === "en" ? "en_GB" : "tr_TR",
      alternateLocale: locale === "en" ? ["tr_TR"] : ["en_GB"],
      url: opts.path,
      siteName: SITE.name,
      title: full,
      description: opts.description,
      images: [{ url: image, width: 1200, height: 630, alt: full }],
    },
    twitter: {
      card: "summary_large_image",
      title: full,
      description: opts.description,
      images: [image],
    },
  };
}

export function siteGraph(locale: Locale = "tr") {
  const origin = seoOrigin();
  const home = `${origin}/${locale}`;
  const description = locale === "en" ? HOME_DESCRIPTION_EN : HOME_DESCRIPTION;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: SITE.name,
        url: home,
        logo: {
          "@type": "ImageObject",
          url: `${origin}/icon-512.png`,
          width: 512,
          height: 512,
        },
        image: `${origin}/og.jpg`,
        areaServed: locale === "en" ? [...AREA_SERVED_EN] : [...AREA_SERVED_TR],
        address: {
          "@type": "PostalAddress",
          addressLocality: "İstanbul",
          addressCountry: "TR",
        },
        sameAs: [SITE.instagram],
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: home,
        name: SITE.name,
        description,
        inLanguage: locale === "en" ? "en" : "tr",
        publisher: { "@id": `${origin}/#organization` },
        areaServed: locale === "en" ? [...AREA_SERVED_EN] : [...AREA_SERVED_TR],
      },
    ],
  };
}

export function productJsonLd(opts: { name: string; description: string; path: string; image?: string; price: number }) {
  const origin = seoOrigin();
  const en = opts.path.startsWith("/en");
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: opts.name,
    description: opts.description,
    image: opts.image ? new URL(opts.image, origin).toString() : `${origin}/og.jpg`,
    brand: { "@type": "Brand", name: SITE.name },
    areaServed: en ? [...AREA_SERVED_EN] : [...AREA_SERVED_TR],
    offers: {
      "@type": "Offer",
      url: new URL(opts.path, origin).toString(),
      priceCurrency: "TRY",
      price: opts.price,
      availability: "https://schema.org/InStock",
      areaServed: en ? [...AREA_SERVED_EN] : [...AREA_SERVED_TR],
      eligibleRegion: [
        { "@type": "Country", name: en ? "Turkey" : "Türkiye" },
        { "@type": "Country", name: en ? "Northern Cyprus" : "Kuzey Kıbrıs Türk Cumhuriyeti" },
      ],
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  const origin = seoOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: new URL(item.path, origin).toString(),
    })),
  };
}
