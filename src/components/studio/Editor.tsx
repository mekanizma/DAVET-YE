"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import Icon from "../Icon";
import DesignCard from "./DesignCard";
import { isPathShape, SHAPE_PATHS } from "./shapes";
import { shapePaint } from "./StudioLayers";
import { useCatalog } from "@/components/CatalogProvider";
import { TextField } from "@/components/Field";
import {
  blankState,
  designPresets,
  FONT_LABELS,
  getPreset,
  normalizeState,
  RATIOS,
  recolor,
  stateFromPreset,
  type Block,
  type DesignState,
  type FontKind,
  type FrameKind,
} from "@/data/designs";
import { downloadBlob, formatTL, isEmail } from "@/lib/format";
import { studioCategory, studioName } from "@/i18n/catalog";
import { lp } from "@/i18n/locale";
import { useLocale } from "@/i18n/provider";
import { getLocalJson, setLocalJson } from "@/lib/storage";

const KEY = "studio-draft";
const UNLOCK_KEY = "studio-unlock-v1";

interface StudioUnlock {
  code: string;
  email: string;
  at: string;
}
const FRAMES_TR: Record<FrameKind, string> = { none: "Çerçevesiz", single: "Tek çizgi", double: "Çift çizgi", ornate: "Süslü köşeli" };
const FRAMES_EN: Record<FrameKind, string> = { none: "No frame", single: "Single line", double: "Double line", ornate: "Ornate corners" };
const FONT_EN: Record<FontKind, string> = {
  script: "Script (Great Vibes)",
  display: "Display (Cinzel)",
  condensed: "Condensed (Bebas)",
  serif: "Elegant (Cormorant)",
  body: "Plain (Inter)",
};
const RATIO_EN: Record<keyof typeof RATIOS, string> = {
  story: "Phone (9:16)",
  portrait: "Print (5×7)",
  square: "Square (1:1)",
};

function blockLabel(label: string, en: boolean) {
  if (!en) return label;
  const numbered = /^Metin (\d+)$/.exec(label);
  if (numbered) return `Text ${numbered[1]}`;
  const named: Record<string, string> = {
    "Üst başlık": "Top line",
    İsimler: "Names",
    Tarih: "Date",
    Mekân: "Venue",
  };
  return named[label] ?? label;
}

function fontCss(kind: FontKind): { family: string; weight: number } {
  const cs = getComputedStyle(document.documentElement);
  const v = {
    script: "--font-greatvibes",
    display: "--font-cinzel",
    condensed: "--font-bebas",
    serif: "--font-cormorant",
    body: "--font-inter",
  }[kind];
  const fallback = {
    script: "Great Vibes, cursive",
    display: "Cinzel, serif",
    condensed: "Bebas Neue, sans-serif",
    serif: "Cormorant Garamond, serif",
    body: "Inter, sans-serif",
  }[kind];
  return { family: cs.getPropertyValue(v).trim() || fallback, weight: kind === "display" ? 600 : 400 };
}

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = src;
  });
}

/**
 * Read an uploaded picture and shrink it (longest side 1920 px, JPEG) so it fits the local draft
 * and the export. Transparent areas take the design's background colour.
 */
async function shrinkImage(file: File, fill: string): Promise<string> {
  const src = URL.createObjectURL(file);
  try {
    const img = await loadImg(src);
    const max = 1920;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** `<input type="color">` only takes #rrggbb. */
function toHex(c: string | null | undefined): string {
  const v = (c || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v.slice(1).split("").map((x) => x + x).join("")}`.toLowerCase();
  if (/^#[0-9a-f]{8}$/i.test(v)) return v.slice(0, 7).toLowerCase();
  const m = v.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (m) return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
  return "#000000";
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > maxW && line) {
        out.push(line);
        line = w;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

/**
 * @param iconMarkup SVG markup of each layer as drawn on screen (null for non-icons), so icons in
 *   the file are the same drawings as in the preview.
 */
async function renderPng(d: DesignState, watermarkText: string | null, iconMarkup: (string | null)[] = []): Promise<Blob | null> {
  const { w: W, h: H } = RATIOS[d.ratio];
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const used = Array.from(new Set(d.blocks.filter((b) => b.text.trim()).map((b) => b.font)));
  await Promise.all(used.map((k) => document.fonts.load(`${fontCss(k).weight} 40px ${fontCss(k).family}`, "AaÇŞ").catch(() => [])));

  const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  g.addColorStop(0, d.bg);
  g.addColorStop(1, d.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (d.cover && !d.coverOff) {
    try {
      const img = await loadImg(d.cover);
      // background-size: cover at the chosen focus, as on screen.
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const focus = (d.coverPos ?? 50) / 100;
      ctx.drawImage(img, (W - dw) * focus, (H - dh) * focus, dw, dh);
      if (d.coverVeil) {
        ctx.save();
        ctx.globalAlpha = d.coverVeil;
        ctx.fillStyle = d.bg;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    } catch {
      /* keep gradient fallback */
    }
  }

  const layers = d.layers || [];
  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    const x = (layer.x / 100) * W;
    const y = (layer.y / 100) * H;
    const w = (layer.w / 100) * W;
    // Icons are square on screen: their height follows their width.
    const h = layer.type === "icon" ? w : (layer.h / 100) * H;
    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    if (layer.rotation) {
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.translate(-(x + w / 2), -(y + h / 2));
    }
    if (layer.type === "shape") {
      const shape = layer.shape || "rect";
      const lineW = layer.strokeWidth ? Math.max(1, (Math.max(layer.strokeWidth, 0.12) / 100) * W) : 0;
      const hasFill = Boolean(layer.fill && layer.fill !== "transparent");
      if (isPathShape(shape)) {
        const path = new Path2D();
        path.addPath(new Path2D(SHAPE_PATHS[shape]), new DOMMatrix([w / 100, 0, 0, h / 100, x, y]));
        const paint = shapePaint(layer);
        if (paint.fill !== "none") {
          ctx.fillStyle = paint.fill;
          ctx.fill(path);
        }
        if (paint.stroke && lineW) {
          ctx.strokeStyle = paint.stroke;
          ctx.lineWidth = lineW;
          ctx.stroke(path);
        }
      } else {
        // Rectangles and ellipses: the CSS border sits inside the box, so inset the outline by half its width.
        const round = shape === "ellipse" || shape === "circle";
        const r = round ? 0 : Math.min((layer.radius || 0) / 100 * W, w / 2, h / 2);
        const outline = (inset: number) => {
          ctx.beginPath();
          if (round) ctx.ellipse(x + w / 2, y + h / 2, Math.max(0, w / 2 - inset), Math.max(0, h / 2 - inset), 0, 0, Math.PI * 2);
          else if (r > 0) ctx.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(0, r - inset));
          else ctx.rect(x + inset, y + inset, w - inset * 2, h - inset * 2);
        };
        if (hasFill) {
          ctx.fillStyle = layer.fill as string;
          outline(0);
          ctx.fill();
        }
        if (layer.stroke && lineW) {
          ctx.strokeStyle = layer.stroke;
          ctx.lineWidth = lineW;
          outline(lineW / 2);
          ctx.stroke();
        }
      }
    } else if (layer.type === "line") {
      ctx.fillStyle = layer.stroke || "#000";
      ctx.fillRect(x, y, w, Math.max(1, (Math.max(layer.strokeWidth || 0.35, 0.15) / 100) * H));
    } else if (layer.type === "image") {
      try {
        const img = await loadImg(layer.src);
        // background-size: cover, centred — crop the picture to the box like the preview does.
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        const sw = w / scale;
        const sh = h / scale;
        ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
      } catch {
        /* skip */
      }
    } else if (layer.type === "icon") {
      const markup = iconMarkup[li];
      try {
        if (!markup) throw new Error("no icon");
        const img = await loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
        ctx.drawImage(img, x, y, w, h);
      } catch {
        ctx.fillStyle = layer.stroke || "#888";
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, w / 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  const inset = W * 0.045;
  ctx.strokeStyle = d.accent;
  if (d.frame !== "none") {
    ctx.lineWidth = Math.max(2, W * 0.004);
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  }
  if (d.frame === "double" || d.frame === "ornate") {
    ctx.lineWidth = Math.max(1, W * 0.002);
    const i2 = inset + W * 0.018;
    ctx.strokeRect(i2, i2, W - i2 * 2, H - i2 * 2);
  }
  if (d.frame === "ornate") {
    ctx.fillStyle = d.accent;
    const s = W * 0.03;
    for (const [x, y] of [
      [inset, inset],
      [W - inset, inset],
      [inset, H - inset],
      [W - inset, H - inset],
    ] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
  }

  ctx.textBaseline = "middle";
  for (const b of d.blocks) {
    if (!b.text.trim()) continue;
    const f = fontCss(b.font);
    const px = (b.size / 100) * W;
    const weight = b.weight || f.weight;
    ctx.font = `${weight} ${px}px ${f.family}`;
    ctx.fillStyle = b.color || (b.tone === "accent" ? d.accent : d.ink);
    const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    if ("letterSpacing" in c) c.letterSpacing = `${(b.letterSpacing ?? 0) * px}px`;
    const boxW = typeof b.w === "number" ? (b.w / 100) * W : W * 0.84;
    const boxX = typeof b.x === "number" ? (b.x / 100) * W : (W - boxW) / 2;
    const align = b.align || "center";
    ctx.textAlign = align;
    const anchorX = align === "left" ? boxX : align === "right" ? boxX + boxW : boxX + boxW / 2;
    const text = b.font === "condensed" ? b.text.toLocaleUpperCase("tr") : b.text;
    const lines = wrapLines(ctx, text, boxW);
    const lh = px * (b.lineHeight ?? 1.25);
    const top = (b.y / 100) * H - (lines.length * lh) / 2 + lh / 2;
    lines.forEach((ln, i) => ctx.fillText(ln, anchorX, top + i * lh));
  }

  if (watermarkText) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.globalAlpha = 0.16;
    // Neutral grey, like the on-screen watermark: it never follows the design's text colour.
    ctx.fillStyle = "#7a7a7a";
    ctx.font = `700 ${W * 0.1}px sans-serif`;
    const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    if ("letterSpacing" in c) c.letterSpacing = "0px";
    ctx.fillText(watermarkText, 0, 0);
    ctx.restore();
  }
  return new Promise((res) => canvas.toBlob((b) => res(b), "image/png"));
}

export default function Editor({ initialPreset }: { initialPreset?: string }) {
  const locale = useLocale();
  const en = locale === "en";
  const cat = useCatalog();
  const params = useSearchParams();
  const frames = en ? FRAMES_EN : FRAMES_TR;
  const price = Math.max(0, Math.round(Number(cat.studioPrice) || 0));
  const cardsOn = Boolean(cat.cardPayments);
  const [d, setD] = useState<DesignState>(() =>
    initialPreset === "bos" ? blankState() : stateFromPreset(getPreset(initialPreset)),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [unlocked, setUnlocked] = useState(price === 0);
  const [payOpen, setPayOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [payError, setPayError] = useState("");
  const [pending, setPending] = useState<StudioUnlock | null>(null);
  const restored = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; startY: number; startPct: number; h: number } | null>(null);
  const autoDl = useRef(false);

  // Restore the last local draft when the page was opened without a preset.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (initialPreset) return;
    const saved = getLocalJson<DesignState | null>(KEY, null);
    if (saved && Array.isArray(saved.blocks)) setD(normalizeState(saved));
  }, [initialPreset]);

  useEffect(() => {
    if (!restored.current) return;
    setLocalJson(KEY, d);
  }, [d]);

  useEffect(() => {
    if (price === 0) {
      setUnlocked(true);
      return;
    }
    const saved = getLocalJson<StudioUnlock | null>(UNLOCK_KEY, null);
    if (saved?.code && saved?.email) {
      setPending(saved);
      setEmail(saved.email);
    }
    const qCode = (params.get("odeme") || "").trim().toUpperCase();
    const qEmail = (params.get("email") || "").trim().toLowerCase();
    if (qCode && qEmail) {
      const next = { code: qCode, email: qEmail, at: new Date().toISOString() };
      setPending(next);
      setLocalJson(UNLOCK_KEY, next);
      setEmail(qEmail);
    }
  }, [params, price]);

  useEffect(() => {
    if (unlocked || price === 0) return;
    let stop = false;
    fetch("/api/hesap")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (stop || !data?.orders) return;
        const paid = (data.orders as { status?: string }[]).some((o) => o.status === "onaylandi");
        if (paid) setUnlocked(true);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [unlocked, price]);

  useEffect(() => {
    if (!pending?.code || !pending.email || unlocked) return;
    let stop = false;
    let timer = 0;
    async function check(silent = false) {
      try {
        const res = await fetch(
          `/api/siparis/${encodeURIComponent(pending!.code)}?email=${encodeURIComponent(pending!.email)}&odeme=1`,
        );
        if (stop || !res.ok) return;
        const data = await res.json();
        if (data?.order?.status === "onaylandi") {
          setUnlocked(true);
          setPending(null);
          setLocalJson(UNLOCK_KEY, { ...pending!, at: new Date().toISOString() });
          setMsg(en ? "Payment confirmed. You can download without a watermark." : "Ödeme onaylandı. Filigransız indirebilirsiniz.");
          return;
        }
        if (!silent) {
          setMsg(en ? "Payment is still pending. This page will refresh when Shopier confirms it." : "Ödeme onay bekliyor. Shopier doğrulayınca bu sayfa güncellenir.");
        }
      } catch {
        /* keep polling */
      }
      if (!stop) timer = window.setTimeout(() => void check(true), 4000);
    }
    void check();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [pending, unlocked, en]);

  useEffect(() => {
    if (!unlocked || !autoDl.current) return;
    autoDl.current = false;
    void downloadClean();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  const patch = (p: Partial<DesignState>) => setD((cur) => ({ ...cur, ...p }));
  const patchBlock = (id: string, p: Partial<Block>) =>
    setD((cur) => ({ ...cur, blocks: cur.blocks.map((b) => (b.id === id ? { ...b, ...p } : b)) }));

  const coverShown = Boolean(d.cover) && !d.coverOff;

  /** Palette pickers recolour everything drawn in that colour, not just the palette value. */
  function setPalette(key: "bg" | "bg2" | "ink" | "accent", value: string) {
    const hideCover = (key === "bg" || key === "bg2") && coverShown;
    setD((cur) => {
      const next = recolor(cur, key, value);
      return hideCover ? { ...next, coverOff: true } : next;
    });
    if (hideCover) {
      setMsg(
        en
          ? "The background picture is hidden so the colours show. Tick “Background picture” to bring it back."
          : "Renkler görünsün diye arka plan resmini gizledim. Geri getirmek için “Arka plan resmi” kutusunu işaretleyin.",
      );
    }
  }

  /** Upload: shrink the picture in the browser and use it as the card background. */
  async function uploadCover(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setMsg(en ? "Please choose a JPG, PNG or WebP picture." : "Lütfen JPG, PNG veya WebP bir görsel seçin.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setMsg(en ? "This picture is larger than 20 MB. Please choose a smaller one." : "Bu görsel 20 MB'tan büyük. Lütfen daha küçük bir görsel seçin.");
      return;
    }
    setCoverBusy(true);
    try {
      const url = await shrinkImage(file, d.bg);
      setD((cur) => ({ ...cur, cover: url, coverOff: false, coverOwn: true, coverPos: 50, coverVeil: cur.coverVeil ?? 0.15 }));
      setMsg(
        en
          ? "Background picture added. It fills the card without stretching; use Position and Blend to fit it."
          : "Arka plan görseli eklendi. Kartı oranı bozulmadan kaplıyor; Konum ve Renkle harmanla ayarlarıyla uyarlayabilirsiniz.",
      );
    } catch {
      setMsg(en ? "This picture could not be read. Please try another." : "Bu görsel okunamadı. Lütfen başka bir görsel deneyin.");
    } finally {
      setCoverBusy(false);
    }
  }

  function removeCover() {
    const own = getPreset(d.presetId);
    const presetCover = d.presetId !== "bos" && own.id === d.presetId ? own.cover || null : null;
    setD((cur) => ({ ...cur, cover: presetCover, coverOwn: false, coverOff: false, coverPos: 50, coverVeil: 0 }));
  }

  /** Colour a block actually shows: its own colour, or the palette colour it follows. */
  const blockColor = (b: Block) => b.color || (b.tone === "accent" ? d.accent : d.ink);

  function choosePreset(id: string) {
    const next = id === "bos" ? { ...blankState(), ratio: d.ratio } : stateFromPreset(getPreset(id), d.ratio);
    // A picture the user uploaded stays when they try another design.
    setD(
      d.coverOwn && d.cover
        ? { ...next, cover: d.cover, coverOwn: true, coverOff: false, coverPos: d.coverPos, coverVeil: d.coverVeil }
        : next,
    );
    setSelected(null);
  }

  function onDown(e: PointerEvent<HTMLDivElement>) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-block]");
    const box = stage.current?.getBoundingClientRect();
    if (!el || !box) return;
    const id = el.dataset.block!;
    const b = d.blocks.find((x) => x.id === id);
    if (!b) return;
    drag.current = { id, startY: e.clientY, startPct: b.y, h: box.height };
    setSelected(id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent<HTMLDivElement>) {
    const dr = drag.current;
    if (!dr) return;
    const pct = dr.startPct + ((e.clientY - dr.startY) / dr.h) * 100;
    patchBlock(dr.id, { y: Math.round(Math.max(4, Math.min(96, pct)) * 10) / 10 });
  }
  function onUp() {
    drag.current = null;
  }

  /** The icon drawings as they are on screen, one entry per layer. */
  function iconMarkupFromStage(): (string | null)[] {
    const nodes = stage.current?.querySelectorAll<HTMLElement>(".dcard__layer") || [];
    return Array.from(nodes).map((node) => {
      if (!node.classList.contains("dcard__layer--icon")) return null;
      const svg = node.querySelector("svg");
      if (!svg) return null;
      const copy = svg.cloneNode(true) as SVGSVGElement;
      copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      copy.setAttribute("width", "240");
      copy.setAttribute("height", "240");
      return new XMLSerializer().serializeToString(copy);
    });
  }

  async function savePng(watermark: boolean) {
    setBusy(true);
    setMsg("");
    try {
      const mark = watermark ? (en ? "SAMPLE · Davetanisi" : "ÖRNEK · Davetanisi") : null;
      const blob = await renderPng(d, mark, iconMarkupFromStage());
      if (!blob) throw new Error("canvas");
      downloadBlob(`davetiye-karti-${d.presetId}${watermark ? "" : "-hd"}.png`, blob);
      setMsg(
        watermark
          ? en
            ? "PNG downloaded (watermarked)."
            : "PNG indirildi (filigranlı)."
          : en
            ? "High-resolution PNG downloaded (no watermark)."
            : "Yüksek çözünürlüklü PNG indirildi (filigransız).",
      );
    } catch {
      setMsg(en ? "The image could not be created. Your browser may not support canvas." : "Görsel oluşturulamadı. Tarayıcınız canvas desteklemiyor olabilir.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    void savePng(true);
  }

  function downloadClean() {
    void savePng(false);
  }

  async function startPaid(ev: FormEvent) {
    ev.preventDefault();
    setPayError("");
    const er: string[] = [];
    if (name.trim().length < 3) er.push(en ? "Enter your full name." : "Ad soyad yazın.");
    if (!isEmail(email)) er.push(en ? "Enter a valid email." : "Geçerli bir e-posta yazın.");
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) er.push(en ? "Enter a valid phone number." : "Geçerli bir telefon yazın.");
    if (er.length) {
      setPayError(er[0]);
      return;
    }
    if (!cardsOn) {
      setPayError(en ? "Card payment is not available right now." : "Kart ödemesi şu an açık değil.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/studio/odeme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale,
          presetId: d.presetId,
          customer: { name: name.trim(), email: email.trim(), phone: phone.trim() },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPayError(typeof data.error === "string" ? data.error : en ? "Order could not be created." : "Sipariş oluşturulamadı.");
        return;
      }
      const order = data.order as { code: string; status: string; customer: { email: string }; total: number };
      const unlock = { code: order.code, email: order.customer.email, at: new Date().toISOString() };
      setLocalJson(UNLOCK_KEY, unlock);
      setPending(unlock);
      if (order.status === "onaylandi" || order.total <= 0) {
        setUnlocked(true);
        autoDl.current = true;
        setPayOpen(false);
        return;
      }
      if (data.shopierUrl) {
        window.location.assign(data.shopierUrl as string);
        return;
      }
      setPayError(en ? "Shopier could not be opened. Please try again shortly." : "Shopier açılamadı. Biraz sonra yeniden deneyin.");
    } catch {
      setPayError(en ? "The connection could not be made." : "Bağlantı kurulamadı.");
    } finally {
      setBusy(false);
    }
  }

  function onPaidClick() {
    if (unlocked || price === 0) {
      downloadClean();
      return;
    }
    setPayOpen(true);
    setMsg("");
  }

  return (
    <div className="editor">
      <div className="editor__preview">
        <div
          ref={stage}
          className="editor__stage"
          data-ratio={d.ratio}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <DesignCard
            design={d}
            watermark={!unlocked}
            watermarkLabel={en ? "SAMPLE · Davetanisi" : "ÖRNEK · Davetanisi"}
            selected={selected}
          />
        </div>
        <p className="editor__tip">{en ? "Drag the text with your finger or the mouse, or use the sliders below." : "Metni parmağınızla ya da fareyle sürükleyebilir ya da aşağıdaki kaydırıcıları kullanabilirsiniz."}</p>
      </div>

      <div className="editor__panel">
        <section className="editor__sec" aria-labelledby="e-start">
          <h2 id="e-start">{en ? "Start" : "Başlangıç"}</h2>
          <div className="field">
            <label className="field__label" htmlFor="e-preset">{en ? "Design" : "Tasarım"}</label>
            <select id="e-preset" className="select" value={d.presetId} onChange={(e) => choosePreset(e.target.value)}>
              <option value="bos">{en ? "Blank page" : "Boş sayfa"}</option>
              {designPresets.map((p) => <option key={p.id} value={p.id}>{studioName(p.id, p.name, locale)} · {studioCategory(p.categoryKey || "", p.category, locale)}</option>)}
            </select>
            <p className="field__hint">{en ? "Changing the design restores that design's text and colours." : "Tasarım değiştirince metin ve renkler o tasarımın ayarlarına döner."}</p>
          </div>
          <fieldset className="editor__fs">
            <legend className="field__label">{en ? "Size" : "Ölçü"}</legend>
            <div className="seg" role="radiogroup">
              {(Object.keys(RATIOS) as (keyof typeof RATIOS)[]).map((k) => (
                <label key={k} className={`seg__opt${d.ratio === k ? " is-on" : ""}`}>
                  <input type="radio" name="ratio" checked={d.ratio === k} onChange={() => patch({ ratio: k })} />
                  {en ? RATIO_EN[k] : RATIOS[k].label}
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="editor__sec" aria-labelledby="e-text">
          <h2 id="e-text">{en ? "Text" : "Metinler"}</h2>
          {d.blocks.map((b) => (
            <fieldset key={b.id} className={`editor__block${selected === b.id ? " is-sel" : ""}`} onFocus={() => setSelected(b.id)}>
              <legend>{blockLabel(b.label, en)}</legend>
              <div className="field">
                <label className="field__label" htmlFor={`t-${b.id}`}>{en ? "Text" : "Metin"}</label>
                {b.text.includes("\n") || b.text.length > 48 || b.size < 5 ? (
                  <textarea id={`t-${b.id}`} className="textarea" rows={Math.min(5, Math.max(2, b.text.split("\n").length + 1))} value={b.text} onChange={(e) => patchBlock(b.id, { text: e.target.value })} maxLength={280} />
                ) : (
                  <input id={`t-${b.id}`} className="input" value={b.text} onChange={(e) => patchBlock(b.id, { text: e.target.value })} maxLength={80} />
                )}
              </div>
              <div className="field-row field-row--2">
                <div className="field">
                  <label className="field__label" htmlFor={`s-${b.id}`}>{en ? "Size" : "Boyut"} <span className="num">{b.size}</span></label>
                  <input id={`s-${b.id}`} type="range" min={2} max={24} step={0.2} value={b.size} onChange={(e) => patchBlock(b.id, { size: Number(e.target.value) })} />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor={`y-${b.id}`}>{en ? "Vertical position" : "Dikey konum"} <span className="num">%{Math.round(b.y)}</span></label>
                  <input id={`y-${b.id}`} type="range" min={4} max={96} step={0.5} value={b.y} onChange={(e) => patchBlock(b.id, { y: Number(e.target.value) })} />
                </div>
              </div>
              <div className="field-row field-row--2">
                <div className="field">
                  <label className="field__label" htmlFor={`f-${b.id}`}>{en ? "Font" : "Yazı tipi"}</label>
                  <select id={`f-${b.id}`} className="select" value={b.font} onChange={(e) => patchBlock(b.id, { font: e.target.value as FontKind })}>
                    {(Object.keys(FONT_LABELS) as FontKind[]).map((k) => <option key={k} value={k}>{en ? FONT_EN[k] : FONT_LABELS[k]}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor={`c-${b.id}`}>{en ? "Colour" : "Renk"}</label>
                  <div className="editor__tone">
                    <select
                      id={`c-${b.id}`}
                      className="select"
                      value={b.color ? "custom" : b.tone}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "custom") patchBlock(b.id, { color: blockColor(b) });
                        else patchBlock(b.id, { tone: v as Block["tone"], color: undefined });
                      }}
                    >
                      <option value="ink">{en ? "Text colour" : "Metin rengi"}</option>
                      <option value="accent">{en ? "Accent colour" : "Vurgu rengi"}</option>
                      <option value="custom">{en ? "Own colour" : "Özel renk"}</option>
                    </select>
                    <input
                      id={`cc-${b.id}`}
                      type="color"
                      className="editor__swatch"
                      value={toHex(blockColor(b))}
                      onChange={(e) => patchBlock(b.id, { color: e.target.value })}
                      aria-label={en ? `${blockLabel(b.label, en)} colour` : `${blockLabel(b.label, en)} rengi`}
                    />
                  </div>
                </div>
              </div>
            </fieldset>
          ))}
        </section>

        <section className="editor__sec" aria-labelledby="e-cover">
          <h2 id="e-cover">{en ? "Background picture" : "Arka plan görseli"}</h2>
          <label className={`editor__upload${coverBusy ? " is-busy" : ""}`}>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                void uploadCover(e.target.files?.[0]);
                e.target.value = "";
              }}
              disabled={coverBusy}
            />
            <span>
              {coverBusy
                ? en ? "Preparing the picture…" : "Görsel hazırlanıyor…"
                : d.coverOwn
                  ? en ? "Choose another picture" : "Başka görsel seç"
                  : en ? "Upload a picture (JPG, PNG, WebP)" : "Görsel yükle (JPG, PNG, WebP)"}
            </span>
          </label>
          {d.cover ? (
            <>
              <div className="field">
                <span className="field__label" id="e-cpos">{en ? "Position" : "Konum"}</span>
                <div className="seg" role="radiogroup" aria-labelledby="e-cpos">
                  {([
                    [0, en ? "Top / left" : "Üst / sol"],
                    [50, en ? "Centre" : "Orta"],
                    [100, en ? "Bottom / right" : "Alt / sağ"],
                  ] as const).map(([v, label]) => (
                    <label key={v} className={`seg__opt${(d.coverPos ?? 50) === v ? " is-on" : ""}`}>
                      <input type="radio" name="cover-pos" checked={(d.coverPos ?? 50) === v} onChange={() => patch({ coverPos: v, coverOff: false })} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="e-cveil">
                  {en ? "Blend with background colour" : "Arka plan rengiyle harmanla"} <span className="num">%{Math.round((d.coverVeil ?? 0) * 100)}</span>
                </label>
                <input
                  id="e-cveil"
                  type="range"
                  min={0}
                  max={70}
                  step={5}
                  value={Math.round((d.coverVeil ?? 0) * 100)}
                  onChange={(e) => patch({ coverVeil: Number(e.target.value) / 100, coverOff: false })}
                />
              </div>
              {d.coverOwn ? (
                <button type="button" className="btn btn--outline btn--sm" onClick={removeCover}>
                  {en ? "Remove picture" : "Görseli kaldır"}
                </button>
              ) : null}
            </>
          ) : null}
          <p className="field__hint">
            {en
              ? "The picture fills the whole card without stretching; the edges that do not fit are trimmed. It stays on this device."
              : "Görsel, oranı bozulmadan kartın tamamını kaplar; sığmayan kenarlar kırpılır. Görsel yalnızca bu cihazda kalır."}
          </p>
        </section>

        <section className="editor__sec" aria-labelledby="e-color">
          <h2 id="e-color">{en ? "Colours and frame" : "Renkler ve çerçeve"}</h2>
          <div className="editor__colors">
            {([
              ["bg", en ? "Background" : "Arka plan"],
              ["bg2", en ? "Background (bottom)" : "Arka plan (alt)"],
              ["ink", en ? "Text" : "Metin"],
              ["accent", en ? "Accent" : "Vurgu"],
            ] as const).map(([k, label]) => (
              <label key={k} className="color-pick">
                <input type="color" value={toHex(d[k])} onChange={(e) => setPalette(k, e.target.value)} />
                <span>{label}</span>
                <code className="num">{d[k]}</code>
              </label>
            ))}
          </div>
          {d.cover ? (
            <label className="editor__check">
              <input type="checkbox" checked={coverShown} onChange={(e) => patch({ coverOff: !e.target.checked })} />
              <span>{en ? "Background picture" : "Arka plan resmi"}</span>
            </label>
          ) : null}
          <p className="field__hint">
            {coverShown
              ? en
                ? "This design has a background picture; the background colours sit under it. Changing them hides the picture."
                : "Bu tasarımda arka plan resmi var; arka plan renkleri onun altında kalır. Renkleri değiştirince resim gizlenir."
              : en
                ? "Text and Accent also recolour the lines and shapes drawn in that colour."
                : "Metin ve Vurgu, o renkteki çizgi ve süsleri de birlikte değiştirir."}
          </p>
          <div className="field">
            <label className="field__label" htmlFor="e-frame">{en ? "Frame" : "Çerçeve"}</label>
            <select id="e-frame" className="select" value={d.frame} onChange={(e) => patch({ frame: e.target.value as FrameKind })}>
              {(Object.keys(frames) as FrameKind[]).map((k) => <option key={k} value={k}>{frames[k]}</option>)}
            </select>
          </div>
        </section>

        <section className="editor__sec" aria-labelledby="e-dl">
          <h2 id="e-dl">{en ? "Download" : "İndir"}</h2>
          <div className="editor__actions">
            <button type="button" className="btn btn--dark btn--lg btn--block" onClick={download} disabled={busy} aria-busy={busy}>
              <Icon name="download" size={16} /> {busy ? (en ? "Preparing…" : "Hazırlanıyor…") : en ? "Download PNG (watermarked, free)" : "PNG indir (filigranlı, ücretsiz)"}
            </button>
            <button
              type="button"
              className="btn btn--outline btn--block"
              onClick={onPaidClick}
              disabled={busy}
              aria-busy={busy}
              aria-describedby="e-paid-note"
            >
              {unlocked || price === 0
                ? en
                  ? "Download without watermark"
                  : "Filigransız indir"
                : en
                  ? `Download without watermark · ${formatTL(price, locale)}`
                  : `Filigransız indir · ${formatTL(price, locale)}`}
            </button>
          </div>
          <p id="e-paid-note" className="field__hint">
            {unlocked
              ? en
                ? "Watermark-free download is unlocked on this device."
                : "Filigransız indirme bu cihazda açık."
              : en
                ? "Pay once with Shopier for a high-resolution PNG without the watermark. If you already bought an invitation or newspaper, sign in and it unlocks free."
                : "Filigransız, yüksek çözünürlüklü PNG için Shopier ile tek seferlik ödeme yapın. Davetiye veya gazete aldıysanız giriş yapınca ücretsiz açılır."}
          </p>
          {payOpen && !unlocked ? (
            <form className="editor__pay" onSubmit={startPaid} noValidate>
              <TextField id="studio-name" label={en ? "Full name" : "Ad soyad"} required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              <TextField id="studio-email" label={en ? "Email" : "E-posta"} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              <TextField id="studio-phone" label={en ? "Phone" : "Telefon"} type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" />
              {payError ? <p className="field__error" role="alert">{payError}</p> : null}
              <button type="submit" className="btn btn--dark btn--lg btn--block" disabled={busy || !cardsOn} aria-busy={busy}>
                {busy
                  ? en
                    ? "Opening Shopier…"
                    : "Shopier açılıyor…"
                  : cardsOn
                    ? en
                      ? `Pay with Shopier · ${formatTL(price, locale)}`
                      : `Shopier ile öde · ${formatTL(price, locale)}`
                    : en
                      ? "Card payment unavailable"
                      : "Kart ödemesi kapalı"}
              </button>
              <button type="button" className="link-btn" onClick={() => setPayOpen(false)}>{en ? "Cancel" : "Vazgeç"}</button>
            </form>
          ) : null}
          {pending && !unlocked ? (
            <p className="field__hint" role="status">
              {en ? `Waiting for Shopier · ${pending.code}` : `Shopier onayı bekleniyor · ${pending.code}`}{" "}
              <a href={`/api/siparis/${encodeURIComponent(pending.code)}/shopier?email=${encodeURIComponent(pending.email)}`}>
                {en ? "Open payment again" : "Ödemeyi yeniden aç"}
              </a>
            </p>
          ) : null}
          <p className="field__hint" role="status">{msg}</p>
          <button type="button" className="link-btn" onClick={() => choosePreset(d.presetId)}>{en ? "Reset this design" : "Bu tasarımı sıfırla"}</button>
          <p className="field__hint">{en ? "Your draft is saved in this browser automatically." : "Taslağınız bu tarayıcıda otomatik kaydedilir."} <Link href={lp(locale, "/tasarim-studyosu")}>{en ? "Back to ready-made designs" : "Hazır tasarımlara dön"}</Link></p>
        </section>
      </div>
    </div>
  );
}
