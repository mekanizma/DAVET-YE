/**
 * Builds the "Kış Masalı Gecesi" invitation: original SVG artwork (still fallbacks for the
 * three.js scene, the cover frame overlay, the wreath), the catalogue cover JPG, and the TR/EN
 * stage files.
 * The stage layout (pages, fields, sections) follows the existing Kış Masalı stage; every image,
 * colour, sample value and several animations are replaced.
 * Run: node scripts/gen-kis-masali-gecesi.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLUG = "kis-masali-gecesi";
const ART_DIR = path.join(ROOT, "public/img/davetiye", SLUG);
const ART_URL = `/img/davetiye/${SLUG}`;
const W = 390;
const H = 844;

/* ---------- deterministic randomness ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (n) => Math.round(n * 10) / 10;

/* ---------- shared pieces ---------- */
const BASE_CSS = `
.tw{animation:tw ease-in-out infinite}
@keyframes tw{0%,100%{opacity:.2}50%{opacity:1}}
.halo{animation:halo 6s ease-in-out infinite;transform-origin:center;transform-box:fill-box}
@keyframes halo{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:.9;transform:scale(1.06)}}
.aur{animation:aur 16s ease-in-out infinite alternate}
@keyframes aur{from{transform:translateX(-18px);opacity:.28}to{transform:translateX(18px);opacity:.55}}
.glow{animation:glow 3.2s ease-in-out infinite}
@keyframes glow{0%,100%{opacity:.75}40%{opacity:1}60%{opacity:.85}}
.spin{animation:spin 24s linear infinite;transform-origin:center;transform-box:fill-box}
@keyframes spin{to{transform:rotate(360deg)}}
.sw1{animation:sw1 3.4s ease-in-out infinite alternate}
.sw2{animation:sw2 4.6s ease-in-out infinite alternate}
.sw3{animation:sw3 5.8s ease-in-out infinite alternate}
@keyframes sw1{from{transform:translateX(-5px)}to{transform:translateX(5px)}}
@keyframes sw2{from{transform:translateX(-9px)}to{transform:translateX(9px)}}
@keyframes sw3{from{transform:translateX(-14px)}to{transform:translateX(14px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

/** Falling snow. Each flake rests at its own height, so the still frame (reduced motion) is a snowy sky too. */
function snow({ seed, count, width = W, height = H, minR = 0.8, maxR = 2.6, animated = true, fill = "#ffffff" }) {
  const rand = rng(seed);
  const keys = [];
  const flakes = [];
  for (let i = 0; i < count; i++) {
    const depth = rand();
    const r = r1(minR + (maxR - minR) * depth);
    const x = r1(rand() * width);
    const y = r1(rand() * height);
    const opacity = r1(0.45 + depth * 0.5);
    if (!animated) {
      flakes.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${opacity}"/>`);
      continue;
    }
    const dur = r1(16 - depth * 8 + rand() * 3);
    const delay = r1(-rand() * dur);
    const name = `f${seed}_${i}`;
    keys.push(`@keyframes ${name}{from{transform:translateY(${r1(-y - 20)}px)}to{transform:translateY(${r1(height + 20 - y)}px)}}`);
    const sway = ["sw1", "sw2", "sw3"][Math.floor(rand() * 3)];
    flakes.push(
      `<g style="animation:${name} ${dur}s linear ${delay}s infinite"><g class="${sway}" style="animation-delay:${r1(-rand() * 4)}s"><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${opacity}"/></g></g>`,
    );
  }
  return { css: keys.join("\n"), svg: flakes.join("") };
}

function stars({ seed, count, x0 = 0, x1 = W, y0 = 0, y1 = 320, animated = true }) {
  const rand = rng(seed);
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = r1(x0 + rand() * (x1 - x0));
    const y = r1(y0 + rand() * (y1 - y0));
    const r = r1(0.5 + rand() * 1.1);
    const dur = r1(2.4 + rand() * 3.6);
    const cls = animated ? ` class="tw" style="animation-duration:${dur}s;animation-delay:${r1(-rand() * dur)}s"` : ` opacity="${r1(0.4 + rand() * 0.6)}"`;
    out += `<circle cx="${x}" cy="${y}" r="${r}" fill="#f4f8ff"${cls}/>`;
    if (r > 1.3) {
      // A few brighter stars get a soft cross glint.
      out += `<path d="M${x - 4} ${y}H${x + 4}M${x} ${y - 4}V${y + 4}" stroke="#f4f8ff" stroke-width=".5" stroke-linecap="round"${cls}/>`;
    }
  }
  return out;
}

/** Six-armed snowflake ornament. */
function snowflake(cx, cy, size, stroke, width = 1.2, cls = "") {
  const arms = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k;
    const ex = cx + Math.cos(a) * size;
    const ey = cy + Math.sin(a) * size;
    arms.push(`M${r1(cx)} ${r1(cy)}L${r1(ex)} ${r1(ey)}`);
    for (const t of [0.45, 0.72]) {
      const bx = cx + Math.cos(a) * size * t;
      const by = cy + Math.sin(a) * size * t;
      const len = size * (t === 0.45 ? 0.3 : 0.2);
      for (const s of [-1, 1]) {
        const b = a + s * (Math.PI / 4);
        arms.push(`M${r1(bx)} ${r1(by)}L${r1(bx + Math.cos(b) * len)} ${r1(by + Math.sin(b) * len)}`);
      }
    }
  }
  return `<path${cls ? ` class="${cls}"` : ""} d="${arms.join("")}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" fill="none"/>`;
}

/** Snow-laden pine: dark tiers with a snow ledge on each. */
function pine(x, base, h, dark = "#12233a", snowFill = "#eef5fb") {
  const w = h * 0.52;
  const tiers = 4;
  let out = `<rect x="${r1(x - h * 0.03)}" y="${r1(base - h * 0.1)}" width="${r1(h * 0.06)}" height="${r1(h * 0.12)}" fill="#1b1d26"/>`;
  for (let t = 0; t < tiers; t++) {
    const top = base - h + (h * 0.22) * t;
    const bottom = top + h * 0.38;
    const half = (w / 2) * (0.55 + 0.45 * ((t + 1) / tiers));
    out += `<path d="M${r1(x)} ${r1(top)}L${r1(x + half)} ${r1(bottom)}H${r1(x - half)}Z" fill="${dark}"/>`;
    out += `<path d="M${r1(x - half * 0.92)} ${r1(bottom - 1)}Q${r1(x - half * 0.45)} ${r1(bottom - h * 0.07)} ${r1(x)} ${r1(bottom - h * 0.02)}T${r1(x + half * 0.92)} ${r1(bottom - 1)}L${r1(x + half)} ${r1(bottom + 1.5)}H${r1(x - half)}Z" fill="${snowFill}"/>`;
  }
  out += `<path d="M${r1(x - h * 0.06)} ${r1(base - h + h * 0.1)}L${r1(x)} ${r1(base - h - 1)}L${r1(x + h * 0.06)} ${r1(base - h + h * 0.1)}Z" fill="${snowFill}"/>`;
  return out;
}

function skyDefs(id, stops) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join("")}</linearGradient>`;
}

const COMMON_DEFS = `
<radialGradient id="moonHalo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff8e6" stop-opacity=".75"/><stop offset=".35" stop-color="#dce9ff" stop-opacity=".28"/><stop offset="1" stop-color="#dce9ff" stop-opacity="0"/></radialGradient>
<radialGradient id="warm" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd58a" stop-opacity=".95"/><stop offset=".45" stop-color="#ffb85c" stop-opacity=".35"/><stop offset="1" stop-color="#ffb85c" stop-opacity="0"/></radialGradient>
<linearGradient id="aurora" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7be3c9" stop-opacity="0"/><stop offset=".3" stop-color="#7be3c9" stop-opacity=".45"/><stop offset=".6" stop-color="#8fb4ff" stop-opacity=".35"/><stop offset="1" stop-color="#c7a8ff" stop-opacity="0"/></linearGradient>
<linearGradient id="snowGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f8fc"/><stop offset="1" stop-color="#c6d8e8"/></linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1d79a"/><stop offset=".5" stop-color="#c79a4b"/><stop offset="1" stop-color="#9c7434"/></linearGradient>
`;

function moon(cx, cy, r, haloR) {
  return `<circle class="halo" cx="${cx}" cy="${cy}" r="${haloR}" fill="url(#moonHalo)"/>
<circle cx="${cx}" cy="${cy}" r="${r}" fill="#f7f2e3"/>
<circle cx="${r1(cx - r * 0.3)}" cy="${r1(cy - r * 0.2)}" r="${r1(r * 0.16)}" fill="#ebe3cd" opacity=".7"/>
<circle cx="${r1(cx + r * 0.25)}" cy="${r1(cy + r * 0.28)}" r="${r1(r * 0.11)}" fill="#ebe3cd" opacity=".6"/>
<circle cx="${r1(cx + r * 0.36)}" cy="${r1(cy - r * 0.32)}" r="${r1(r * 0.07)}" fill="#ebe3cd" opacity=".55"/>`;
}

function aurora(y, amp, animated) {
  return `<path${animated ? ' class="aur"' : ' opacity=".42"'} d="M-40 ${y}C60 ${y - amp} 120 ${y + amp} 200 ${y - amp * 0.4}S340 ${y - amp} 430 ${y + amp * 0.5}V${y + 70}C330 ${y + 30} 260 ${y + 90} 190 ${y + 50}S40 ${y + 40} -40 ${y + 90}Z" fill="url(#aurora)"/>`;
}

/* ---------- page background ---------- */
function background(animated = true) {
  const flakes = snow({ seed: 11, count: 52, animated });
  const pines =
    pine(28, 800, 120) + pine(72, 806, 92) + pine(8, 812, 70) +
    pine(356, 798, 128) + pine(318, 808, 96) + pine(384, 814, 74);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">
<defs>${skyDefs("sky", [[0, "#0c1730"], [0.42, "#1a2f50"], [0.7, "#3a5f86"], [0.86, "#8db0ce"], [1, "#d9e6f1"]])}${COMMON_DEFS}</defs>
<style>${BASE_CSS}${flakes.css}</style>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${aurora(150, 40, animated)}
${stars({ seed: 3, count: 34, y1: 330, animated })}
${moon(312, 112, 24, 96)}
<path d="M0 660L48 618L92 646L150 590L214 652L262 612L318 648L390 600V844H0Z" fill="#24405f" opacity=".85"/>
<path d="M150 590L170 610L160 612L150 604L140 613L132 606ZM262 612L276 625L266 626L258 622Z" fill="#dfeaf3" opacity=".7"/>
<path d="M0 712C70 690 130 716 200 700S330 682 390 698V844H0Z" fill="#355b80"/>
<path d="M0 772C80 748 150 770 220 758S340 744 390 760V844H0Z" fill="url(#snowGround)"/>
<g>
  <circle class="glow" cx="92" cy="768" r="34" fill="url(#warm)"/>
  <path d="M74 772V756L92 742L110 756V772Z" fill="#2b3142"/>
  <path d="M70 757L92 739L114 757L110 759L92 745L74 759Z" fill="#eef5fb"/>
  <rect class="glow" x="86" y="759" width="12" height="9" rx="1.5" fill="#ffcf73"/>
</g>
${pines}
${stars({ seed: 21, count: 14, y0: 770, y1: 840, animated })}
${flakes.svg}
</svg>`;
}

/* ---------- opening cover ---------- */
function pavilion() {
  const cx = 195;
  const cols = [-46, -23, 0, 23, 46]
    .map((dx) => `<rect x="${cx + dx - 3}" y="548" width="6" height="58" rx="2" fill="#e9f0f7"/>`)
    .join("");
  return `<g>
<circle class="glow" cx="${cx}" cy="572" r="118" fill="url(#warm)"/>
<path d="M${cx - 66} 606H${cx + 66}L${cx + 74} 618H${cx - 74}Z" fill="#dbe6f0"/>
<rect x="${cx - 52}" y="552" width="104" height="54" fill="#ffd894" class="glow" opacity=".9"/>
${cols}
<path d="M${cx - 64} 552H${cx + 64}L${cx + 58} 540H${cx - 58}Z" fill="#e9f0f7"/>
<path d="M${cx - 58} 540C${cx - 54} 492 ${cx - 22} 472 ${cx} 466C${cx + 22} 472 ${cx + 54} 492 ${cx + 58} 540Z" fill="#d3e1ee"/>
<path d="M${cx - 58} 540C${cx - 54} 498 ${cx - 24} 480 ${cx} 474C${cx + 24} 480 ${cx + 54} 498 ${cx + 58} 540" stroke="url(#gold)" stroke-width="1.4" fill="none"/>
<path d="M${cx - 50} 520C${cx - 40} 500 ${cx - 20} 486 ${cx} 482C${cx + 20} 486 ${cx + 40} 500 ${cx + 50} 520C${cx + 30} 512 ${cx - 30} 512 ${cx - 50} 520Z" fill="#ffffff"/>
<path d="M${cx} 466V452" stroke="url(#gold)" stroke-width="1.6"/>
<circle cx="${cx}" cy="449" r="3.4" fill="url(#gold)"/>
</g>`;
}

function lanterns(animated) {
  let out = "";
  const spots = [
    [140, 650, 0.8], [250, 650, 0.8], [118, 712, 1], [272, 712, 1], [92, 790, 1.2], [298, 790, 1.2],
  ];
  spots.forEach(([x, y, s], i) => {
    const anim = animated ? ` class="glow" style="animation-delay:${-i * 0.7}s"` : "";
    out += `<circle${anim} cx="${x}" cy="${y - 10 * s}" r="${16 * s}" fill="url(#warm)"/>`;
    out += `<rect x="${x - 1}" y="${y - 2}" width="2" height="${14 * s}" fill="#2a2f3c"/>`;
    out += `<rect${anim} x="${x - 4 * s}" y="${y - 15 * s}" width="${8 * s}" height="${11 * s}" rx="${2 * s}" fill="#ffd27f" stroke="url(#gold)" stroke-width=".8"/>`;
  });
  return out;
}

/** Small frost flakes scattered on the wall around the arch. */
function frostSpeckle(animated) {
  const rand = rng(61);
  let out = "";
  for (let i = 0; i < 46; i++) {
    const left = rand() < 0.5;
    const x = left ? 4 + rand() * 30 : 356 + rand() * 30;
    const y = 70 + rand() * 770;
    const size = 2 + rand() * 4;
    out += snowflake(r1(x), r1(y), r1(size), "#ffffff", 0.7, animated && rand() > 0.6 ? "tw" : "");
  }
  return out;
}

function frostArch(animated) {
  // Wall around the arch, the arch edge, and icicles along it.
  const arch = "M40 844V214C40 118 112 64 195 64C278 64 350 118 350 214V844Z";
  const rand = rng(41);
  let icicles = "";
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const a = Math.PI * (1 - t);
    const x = 195 + Math.cos(a) * 155;
    const y = t < 0.04 || t > 0.96 ? 214 : 214 - Math.sin(a) * 150;
    const len = 7 + rand() * 16;
    const cls = animated ? ` class="tw" style="animation-duration:${r1(3 + rand() * 3)}s;animation-delay:${r1(-rand() * 4)}s"` : "";
    icicles += `<path d="M${r1(x - 2.4)} ${r1(y)}L${r1(x)} ${r1(y + len)}L${r1(x + 2.4)} ${r1(y)}Z" fill="#f4f9ff" opacity=".9"/>`;
    icicles += `<circle${cls} cx="${r1(x)}" cy="${r1(y + len * 0.5)}" r=".9" fill="#ffffff"/>`;
  }
  return `<path fill-rule="evenodd" d="M0 0H${W}V${H}H0Z${arch}" fill="url(#wall)"/>
<path d="${arch}" fill="none" stroke="url(#gold)" stroke-width="2"/>
<path d="M30 844V212C30 110 106 54 195 54C284 54 360 110 360 212V844" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="1"/>
${frostSpeckle(animated)}
${icicles}
<g transform="translate(0 0)">${snowflake(26, 34, 16, "#ffffff", 1.3, animated ? "spin" : "")}${snowflake(364, 34, 16, "#ffffff", 1.3, animated ? "spin" : "")}</g>
${snowflake(18, 420, 9, "url(#gold)", 1)}${snowflake(372, 420, 9, "url(#gold)", 1)}
${snowflake(18, 640, 7, "#ffffff", 1)}${snowflake(372, 640, 7, "#ffffff", 1)}`;
}

/** Cover overlay for the WebGL scene: arch outline, icicles and a frosted vignette, transparent inside. */
function frameOverlay() {
  const arch = "M40 844V214C40 118 112 64 195 64C278 64 350 118 350 214V844";
  const rand = rng(41);
  let icicles = "";
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const a = Math.PI * (1 - t);
    const x = 195 + Math.cos(a) * 155;
    const y = t < 0.04 || t > 0.96 ? 214 : 214 - Math.sin(a) * 150;
    const len = 7 + rand() * 16;
    icicles += `<path d="M${r1(x - 2.4)} ${r1(y)}L${r1(x)} ${r1(y + len)}L${r1(x + 2.4)} ${r1(y)}Z" fill="#f4f9ff" opacity=".85"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">
<defs>${COMMON_DEFS}
<radialGradient id="vig" cx=".5" cy=".46" r=".8"><stop offset=".6" stop-color="#dfeaf6" stop-opacity="0"/><stop offset="1" stop-color="#dfeaf6" stop-opacity=".22"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#vig)"/>
<path d="${arch}" fill="none" stroke="url(#gold)" stroke-width="2"/>
<path d="M30 844V212C30 110 106 54 195 54C284 54 360 110 360 212V844" fill="none" stroke="#ffffff" stroke-opacity=".6" stroke-width="1"/>
${icicles}
${snowflake(26, 34, 16, "#ffffff", 1.3)}${snowflake(364, 34, 16, "#ffffff", 1.3)}
${snowflake(18, 420, 9, "url(#gold)", 1)}${snowflake(372, 420, 9, "url(#gold)", 1)}
</svg>`;
}

function coverScene(animated = true, arch = true) {
  const front = snow({ seed: 7, count: 58, minR: 1, maxR: 3.2, animated });
  const pines =
    pine(76, 640, 118) + pine(116, 646, 84) + pine(50, 652, 72) +
    pine(314, 640, 122) + pine(276, 648, 86) + pine(342, 654, 70);
  return {
    css: front.css,
    body: `${aurora(170, 34, animated)}
${stars({ seed: 5, count: 44, x0: 40, x1: 350, y0: 70, y1: 420, animated })}
${moon(195, 250, 46, 150)}
<path d="M40 560L90 520L130 548L176 506L222 546L264 516L304 548L350 524V700H40Z" fill="#2b4a6d" opacity=".9"/>
<path d="M40 612C110 590 160 606 195 604S290 588 350 606V844H40Z" fill="#3f6589"/>
${pavilion()}
<path d="M40 640C110 618 160 628 195 624S300 616 350 632V844H40Z" fill="url(#snowGround)"/>
<path d="M176 640C186 700 168 760 140 844H250C222 760 204 700 214 640Z" fill="#ffffff" opacity=".55"/>
${pines}
${lanterns(animated)}
${arch ? frostArch(animated) : ""}
${front.svg}`,
  };
}

function cover(animated = true, arch = true) {
  const scene = coverScene(animated, arch);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">
<defs>${skyDefs("sky", [[0, "#0a1429"], [0.38, "#172c4d"], [0.62, "#2f5379"], [0.8, "#7fa5c6"], [1, "#d6e4f0"]])}${skyDefs("wall", [[0, "#c4d7e8"], [0.45, "#e4eef7"], [1, "#bcd1e4"]])}${COMMON_DEFS}</defs>
<style>${BASE_CSS}${scene.css}</style>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${scene.body}
</svg>`;
}

/* ---------- wreath ---------- */
function wreath(animated = true) {
  const S = 200;
  const c = S / 2;
  const rand = rng(17);
  let needles = "";
  for (let i = 0; i < 200; i++) {
    const a = (i / 200) * Math.PI * 2 + rand() * 0.05;
    const rr = 70 + (rand() - 0.5) * 12;
    const x = c + Math.cos(a) * rr;
    const y = c + Math.sin(a) * rr;
    const dir = a + Math.PI / 2 + (rand() - 0.5) * 1.4;
    const len = 9 + rand() * 9;
    const col = ["#3c6b74", "#5b8c94", "#7aa8b0", "#9cc3c9"][Math.floor(rand() * 4)];
    needles += `<path d="M${r1(x)} ${r1(y)}l${r1(Math.cos(dir) * len)} ${r1(Math.sin(dir) * len)}" stroke="${col}" stroke-width="1.8" stroke-linecap="round"/>`;
    if (rand() > 0.6) needles += `<circle cx="${r1(x + Math.cos(dir) * len)}" cy="${r1(y + Math.sin(dir) * len)}" r="1.1" fill="#ffffff" opacity=".9"/>`;
  }
  let berries = "";
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
    const x = c + Math.cos(a) * 70;
    const y = c + Math.sin(a) * 70;
    const cls = animated ? ` class="glow" style="animation-delay:${-k * 0.5}s"` : "";
    berries += `<g${cls}><circle cx="${r1(x - 3)}" cy="${r1(y)}" r="3.2" fill="url(#gold)"/><circle cx="${r1(x + 3)}" cy="${r1(y + 1.5)}" r="2.8" fill="url(#gold)"/><circle cx="${r1(x)}" cy="${r1(y - 3.5)}" r="2.6" fill="url(#gold)"/></g>`;
    const b = a + Math.PI / 6;
    berries += snowflake(r1(c + Math.cos(b) * 72), r1(c + Math.sin(b) * 72), 6, "#ffffff", 1, animated ? "spin" : "");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
<defs>${COMMON_DEFS}</defs>
<style>${BASE_CSS}</style>
<circle cx="${c}" cy="${c}" r="70" fill="none" stroke="#e3edf5" stroke-width="16" opacity=".55"/>
${needles}
${berries}
${stars({ seed: 29, count: 16, x0: 16, x1: 184, y0: 16, y1: 184, animated })}
</svg>`;
}

/* ---------- catalogue cover 1200x630 ---------- */
function catalogueCover() {
  const scene = coverScene(false);
  const rand = rng(53);
  let bokeh = "";
  for (let i = 0; i < 26; i++) {
    bokeh += `<circle cx="${r1(rand() * 1200)}" cy="${r1(rand() * 630)}" r="${r1(10 + rand() * 46)}" fill="#ffffff" opacity="${r1(0.05 + rand() * 0.12)}"/>`;
  }
  const fw = 262;
  const fh = Math.round((fw * H) / W);
  const fx = (1200 - fw) / 2;
  const fy = (630 - fh) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dbe7f1"/><stop offset=".55" stop-color="#eef3f8"/><stop offset="1" stop-color="#cfdeeb"/></linearGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#0b1d3a" flood-opacity=".28"/></filter>
</defs>
<rect width="1200" height="630" fill="url(#bg)"/>
${bokeh}
<rect x="${fx - 8}" y="${fy - 8}" width="${fw + 16}" height="${fh + 16}" fill="#ffffff" filter="url(#sh)"/>
<svg x="${fx}" y="${fy}" width="${fw}" height="${fh}" viewBox="0 0 ${W} ${H}">
<defs>${skyDefs("sky", [[0, "#0a1429"], [0.38, "#172c4d"], [0.62, "#2f5379"], [0.8, "#7fa5c6"], [1, "#d6e4f0"]])}${skyDefs("wall", [[0, "#c4d7e8"], [0.45, "#e4eef7"], [1, "#bcd1e4"]])}${COMMON_DEFS}</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${scene.body}
</svg>
</svg>`;
}

/* ---------- stage files ---------- */
const COLOR_MAP = {
  "#5b6f86b3": "#8fb3d1cc",
  "#5b6f8699": "#8fb3d199",
  "#5b6f86": "#3f6d94",
  "#3e5068": "#1f3a5c",
  "#55657a": "#4a6684",
  "#8a6d4b": "#b88a3e",
  "#666666": "#5c6b7c",
  "#66666680": "#5c6b7c80",
  "#656361": "#6a7686",
  "#989795": "#7d8a99",
  "#f6f2ece3": "#f4f8fce8",
  "#f6f2ece6": "#f4f8fceb",
  "#f6f2ecc7": "#f4f8fcc7",
  "#f8f5f0d9": "#f2f7fbe0",
  "#e6e5e2eb": "#e3ecf4eb",
  "#fffdf8": "#fbfdff",
  "#bbaa99": "#18243b",
  "#ac9c8d": "#9fb6cc",
  "#0000002e": "#0b1d3a33",
  "#00000026": "#0b1d3a2b",
};

function recolor(node) {
  if (Array.isArray(node)) return node.map(recolor);
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) out[k] = recolor(v);
    return out;
  }
  if (typeof node === "string" && COLOR_MAP[node.toLowerCase()]) return COLOR_MAP[node.toLowerCase()];
  return node;
}

const SAMPLE = {
  tr: {
    title: "Elif & Kerem",
    values: {
      f_first: "Elif",
      f_second: "Kerem",
      f_intro: "İlk karın düştüğü bu masalsı günde sizleri de aramızda görmekten mutluluk duyarız.",
      f_familyA: "Ayşe & Mehmet\nKAYA",
      f_familyB: "Zeynep & Ali\nDEMİR",
      f_familyNote: "Ailelerimizin hayır dualarıyla bu mutlu kış gününde sizleri de aramızda görmek isteriz.",
      f_venueName: "Karlı Tepe Davet Bahçesi",
      f_ev_dugun_venueName: "Karlı Tepe Davet Bahçesi",
      f_storyText: "Hikâyemiz ilk karın yağdığı bir kış akşamı başladı. Şimdi en güzel sayfasını sizinle birlikte yazmak istiyoruz.",
      f_dressTheme: "Kış Zarafeti",
      f_dress: "Şık kış kıyafetleri ve sıcak tutan bir şal önerilir.",
      f_ibanOwner: "Elif KAYA",
      f_closing: "Hayatımızın en özel kış gününde sizleri de aramızda görmekten mutluluk duyarız.",
    },
    palette: [["Kar beyazı", "#ffffff"], ["Buz mavisi", "#cfe0ee"], ["Gece mavisi", "#1f3a5c"], ["Altın", "#b88a3e"]],
    menu: [
      ["Başlangıç", "Kestaneli balkabağı çorbası, sıcak ekmek"],
      ["Ana Yemek", "Ağır ateşte kuzu incik, kök sebze püresi"],
      ["Tatlı", "Sıcak çikolatalı sufle ve tarçınlı dondurma"],
    ],
    gateLine: "Bir kış masalı başlıyor",
    gateHint: "Açmak için dokunun",
  },
  en: {
    title: "Elif & Kerem",
    values: {
      f_first: "Elif",
      f_second: "Kerem",
      f_intro: "On this storybook day of the first snow, we would be delighted to have you with us.",
      f_familyA: "Ayşe & Mehmet\nKAYA",
      f_familyB: "Zeynep & Ali\nDEMİR",
      f_familyNote: "With our families' blessings, we would love to have you with us on this happy winter day.",
      f_venueName: "Snowy Hill Garden Venue",
      f_ev_dugun_venueName: "Snowy Hill Garden Venue",
      f_storyText: "Our story began on a winter evening as the first snow fell. Now we'd love to write its most beautiful page with you.",
      f_dressTheme: "Winter Elegance",
      f_dress: "Elegant winter attire and a warm wrap are recommended.",
      f_ibanOwner: "Elif KAYA",
      f_closing: "We would be delighted to have you with us on the most special winter day of our lives.",
    },
    palette: [["Snow white", "#ffffff"], ["Ice blue", "#cfe0ee"], ["Midnight blue", "#1f3a5c"], ["Gold", "#b88a3e"]],
    menu: [
      ["Starter", "Chestnut and pumpkin soup, warm bread"],
      ["Main Course", "Slow-roasted lamb shank, root vegetable purée"],
      ["Dessert", "Hot chocolate soufflé with cinnamon ice cream"],
    ],
    gateLine: "A winter tale begins",
    gateHint: "Tap to open",
  },
};

/** Winter dates: the wedding on 18 December 2027, the other ceremonies before it. */
const DATES = {
  f_mainDate: "2027-12-18T16:00:00.000Z",
  f_ev_soz_date: "2027-11-13T12:00:00.000Z",
  f_ev_nisan_date: "2027-11-27T14:00:00.000Z",
  f_ev_kina_date: "2027-12-17T16:00:00.000Z",
  f_ev_nikah_date: "2027-12-18T11:00:00.000Z",
  f_ev_dugun_date: "2027-12-18T16:00:00.000Z",
  f_ev_after_date: "2027-12-18T20:30:00.000Z",
};

/** Livelier entrances on the key pages; everything else keeps the shared timing. */
function tuneAnimations(page) {
  for (const el of page.elements || []) {
    if (el.type === "field" && (el.fieldId === "f_first" || el.fieldId === "f_second")) {
      el.anim = { kind: "blur", delay: el.fieldId === "f_first" ? 300 : 650, duration: 1600 };
    } else if (el.type === "text" && el.text === "&") {
      el.anim = { kind: "pop", delay: 950, duration: 900 };
    } else if (el.type === "icon" && el.anim?.kind === "draw") {
      el.anim = { ...el.anim, duration: 1400 };
    } else if (el.type === "countdown") {
      el.anim = { kind: "flipX", delay: 300, duration: 1200 };
    } else if (el.type === "image") {
      el.src = `${ART_URL}/celenk.svg`;
      el.anim = { kind: "rotate", delay: 150, duration: 1600 };
    }
  }
}

/** Navigation chevron and its ring sit at the bottom of every page, outside the card. */
const isNav = (el) => el.y >= 680;

/**
 * The live 3D scene is busy behind the content, so every page keeps its text on a frosted card.
 * Pages that came without one (RSVP, wishes) get a card sized to their content; existing cards
 * are made a little more opaque.
 */
function ensureCard(page, template) {
  const els = page.elements || [];
  const card = els.find((el) => el.type === "shape" && !isNav(el) && el.w >= 300);
  if (card) {
    card.fill = "#f4f8fcf5";
    return;
  }
  const content = els.filter((el) => !isNav(el) && !el.hidden);
  if (!content.length || !template) return;
  const top = Math.min(...content.map((el) => el.y));
  const bottom = Math.max(...content.map((el) => el.y + el.h));
  const fresh = structuredClone(template);
  Object.assign(fresh, { id: `${page.id.replace(/^p_/, "")}_card`, y: Math.max(40, top - 18), h: Math.min(670, bottom + 16) - Math.max(40, top - 18), fill: "#f4f8fcf5" });
  page.elements = [fresh, ...els];
}

function gateText(template, id, name, text, y, h, style, anim) {
  return {
    ...structuredClone(template),
    id,
    name,
    x: 40,
    y,
    w: 310,
    h,
    text,
    anim,
    style: { ...template.style, ...style },
  };
}

function buildStage(locale) {
  const src = path.join(ROOT, "src/data/stages", locale === "en" ? "en" : "", "kis-masali.json");
  const stage = recolor(JSON.parse(fs.readFileSync(src, "utf8")));
  const sample = SAMPLE[locale];
  const design = stage.design;

  design.background = { color: "#18243b", image: `${ART_URL}/arka-plan.svg`, fit: "screen", overlayOpacity: 0, blur: 0 };
  // Live three.js valley (src/components/stage/WinterScene.tsx); the SVGs are its still fallback.
  design.scene = {
    kind: "winter",
    overlay: `${ART_URL}/cerceve.svg`,
    fallbackGate: `${ART_URL}/kapak.svg`,
    fallbackPage: `${ART_URL}/arka-plan.svg`,
  };
  const gate = design.intro.gate;
  design.intro = {
    mode: "gate",
    poster: `${ART_URL}/kapak.svg`,
    skippable: true,
    skipLabel: design.intro.skipLabel,
    tapAnywhere: true,
    gate: { ...gate, name: locale === "en" ? "Winter cover" : "Kış kapağı", backgroundImage: `${ART_URL}/kapak.svg`, backgroundFit: "screen" },
  };
  const label = gate.elements.find((e) => e.type === "text");
  if (label) {
    gate.elements.push(
      gateText(label, "gate_line", locale === "en" ? "Cover line" : "Kapak yazısı", sample.gateLine, 352, 48,
        { font: "Sacramento", size: 38, weight: 400, color: "#ffffff", transform: "none", letterSpacing: 0 },
        { kind: "blur", delay: 900, duration: 1800 }),
      gateText(label, "gate_hint", locale === "en" ? "Open hint" : "Açma ipucu", sample.gateHint, 744, 16,
        { font: "Jost", size: 10, weight: 500, color: "#1f3a5c", transform: "upper", letterSpacing: 0.24 },
        { kind: "fade", delay: 1500, duration: 1200 }),
    );
  }
  design.intro.gate.elements = gate.elements;
  design.chrome = { ...design.chrome, background: "#0b1d3a59" };
  design.colors = ["#1f3a5c", "#3f6d94", "#b88a3e", "#8fb3d1", "#ffffff"];
  for (const page of design.pages) tuneAnimations(page);
  const cardTemplate = design.pages
    .flatMap((page) => page.elements || [])
    .find((el) => el.type === "shape" && !isNav(el) && el.w >= 300);
  for (const page of design.pages) ensureCard(page, cardTemplate);

  stage.title = sample.title;
  stage.values = { ...stage.values, ...sample.values, ...DATES };
  if (stage.lists?.f_palette) stage.lists.f_palette = sample.palette.map(([name, color]) => ({ name, color }));
  if (stage.lists?.f_menu) stage.lists.f_menu = sample.menu.map(([title, note]) => ({ title, note, ceremony: "dugun" }));
  if (stage.places?.f_venue) stage.places.f_venue = { ...stage.places.f_venue, query: sample.values.f_venueName };
  return stage;
}

/* ---------- write everything ---------- */
fs.mkdirSync(ART_DIR, { recursive: true });
// Still images: the live motion comes from the WebGL scene.
fs.writeFileSync(path.join(ART_DIR, "arka-plan.svg"), background(false));
fs.writeFileSync(path.join(ART_DIR, "kapak.svg"), cover(false, false));
fs.writeFileSync(path.join(ART_DIR, "cerceve.svg"), frameOverlay());
fs.writeFileSync(path.join(ART_DIR, "celenk.svg"), wreath(false));
await sharp(Buffer.from(catalogueCover()), { density: 144 })
  .resize(1200, 630)
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(path.join(ROOT, "public/img/davetiye/covers", `${SLUG}.jpg`));

for (const locale of ["tr", "en"]) {
  const file = path.join(ROOT, "src/data/stages", locale === "en" ? "en" : "", `${SLUG}.json`);
  fs.writeFileSync(file, `${JSON.stringify(buildStage(locale))}\n`);
}
console.log("Kış Masalı Gecesi assets and stages written.");
