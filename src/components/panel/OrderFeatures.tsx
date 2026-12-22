"use client";

import Link from "next/link";
import Icon from "../Icon";
import { ADDONS } from "@/data/pricing";
import type { Locale } from "@/i18n/locale";
import { localizeAddon } from "@/i18n/product";
import { isStudioDownloadOrder } from "@/lib/catalog";
import type { OrderRecord } from "@/lib/orderTypes";

function tx(locale: Locale, tr: string, en: string) {
  return locale === "en" ? en : tr;
}

/** Where each bought feature lives in the panel, and what it does once the order is paid. */
const FEATURE_USE: Record<string, { href?: string; tr: string; en: string }> = {
  "ani-duvari": { href: "/panel/album", tr: "Misafir fotoğrafları Albüm'e gelir", en: "Guest photos arrive in the Album" },
  "ani-cekimi": { href: "/panel/album", tr: "Çekimler Albüm'e gelir", en: "Shots arrive in the Album" },
  "masa-qr": { href: "/panel/tasarimlar#kartlar", tr: "QR kartı Tasarımlarım'da", en: "QR card in My designs" },
  "ek-depolama": { href: "/panel/album", tr: "Albüm alanı 15 GB", en: "Album space 15 GB" },
  "ek-sure": { tr: "Yayın süresi 90 gün uzun", en: "Online term 90 days longer" },
  markasiz: { tr: "Platform imzası yok", en: "No platform signature" },
  langs: { tr: "Ek diller siparişte kayıtlı", en: "Extra languages on the order" },
};

function boughtFeatures(order: OrderRecord, locale: Locale) {
  if (order.kind !== "davetiye" || isStudioDownloadOrder(order)) return [];
  const seen = new Set<string>();
  return order.lines.flatMap((line) => {
    const use = FEATURE_USE[line.id];
    if (!use || seen.has(line.id)) return [];
    seen.add(line.id);
    const addon = ADDONS.find((a) => a.id === line.id);
    const count = Number(/×\s*(\d+)/.exec(line.label)?.[1] || 0);
    const title =
      line.id === "langs"
        ? tx(locale, `Ek dil${count ? ` × ${count}` : ""}`, `Extra language${count ? ` × ${count}` : ""}`)
        : addon
          ? localizeAddon(addon, locale).title
          : line.label;
    return [{ id: line.id, title, href: use.href, use: tx(locale, use.tr, use.en) }];
  });
}

export default function OrderFeatures({ order, locale }: { order: OrderRecord; locale: Locale }) {
  const features = boughtFeatures(order, locale);
  if (!features.length) return null;
  const paid = order.status === "onaylandi";
  return (
    <div className="dash__features">
      <p className="dash__features-head">
        {tx(locale, "Bu siparişteki özellikler", "Features on this order")}
        {paid ? null : <span> · {tx(locale, "ödeme onaylanınca açılır", "open once the payment is confirmed")}</span>}
      </p>
      <ul>
        {features.map((f) => (
          <li key={f.id} className={paid ? "is-on" : ""}>
            <Icon name={paid ? "check" : "clock"} size={14} />
            <span>
              <strong>{f.title}</strong>
              <small>{f.use}</small>
            </span>
            {paid && f.href ? (
              <Link href={f.href} className="dash__features-go">{tx(locale, "Aç", "Open")}</Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
