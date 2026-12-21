/**
 * Outline of each studio decoration shape in a 100×100 box (stretched to the layer's box).
 * The card preview draws these as SVG and the PNG export fills the same paths on a canvas,
 * so a shape looks the same on screen and in the downloaded file.
 * Plain rectangles and ellipses are drawn natively and are not listed here.
 */

function polygon(points: [number, number][]): string {
  return `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
}

/** Regular star with `n` points between an outer and inner radius, centred in the box. */
function star(n: number, inner: number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? 50 : 50 * inner;
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push([+(50 + r * Math.cos(a)).toFixed(2), +(50 + r * Math.sin(a)).toFixed(2)]);
  }
  return polygon(pts);
}

/** Circle with `n` round bumps around its edge. */
function scallop(n: number): string {
  const r = 42;
  const bump = (Math.PI * r) / n;
  let d = "";
  for (let i = 0; i < n; i++) {
    const a0 = (2 * Math.PI * i) / n - Math.PI / 2;
    const a1 = (2 * Math.PI * (i + 1)) / n - Math.PI / 2;
    const x0 = +(50 + r * Math.cos(a0)).toFixed(2);
    const y0 = +(50 + r * Math.sin(a0)).toFixed(2);
    const x1 = +(50 + r * Math.cos(a1)).toFixed(2);
    const y1 = +(50 + r * Math.sin(a1)).toFixed(2);
    d += `${i === 0 ? `M${x0} ${y0}` : ""}A${bump.toFixed(2)} ${bump.toFixed(2)} 0 0 1 ${x1} ${y1}`;
  }
  return `${d}Z`;
}

export const SHAPE_PATHS: Record<string, string> = {
  triangle: polygon([[50, 0], [100, 100], [0, 100]]),
  diamond: polygon([[50, 0], [100, 50], [50, 100], [0, 50]]),
  star: star(5, 0.42),
  star4: star(4, 0.32),
  star8: star(8, 0.55),
  octagon: polygon([[30, 0], [70, 0], [100, 30], [100, 70], [70, 100], [30, 100], [0, 70], [0, 30]]),
  heart: "M50 96C20 74 0 56 0 32C0 14 13 2 28 2C38 2 46 8 50 17C54 8 62 2 72 2C87 2 100 14 100 32C100 56 80 74 50 96Z",
  flower: polygon([[50, 0], [62, 18], [82, 12], [78, 32], [100, 42], [80, 54], [88, 74], [68, 70], [58, 90], [50, 72], [42, 90], [32, 70], [12, 74], [20, 54], [0, 42], [22, 32], [18, 12], [38, 18]]),
  arch: "M0 100V30A50 30 0 0 1 100 30V100Z",
  semicircle: "M0 100A50 100 0 0 1 100 100Z",
  stadium: "M25 0H75A25 50 0 0 1 75 100H25A25 50 0 0 1 25 0Z",
  cloud: "M22 92C9 92 0 82 0 70C0 58 9 49 21 48C21 31 34 18 50 18C62 18 72 25 77 36C90 37 100 48 100 62C100 79 88 92 72 92Z",
  moon: "M62 2A48 48 0 1 0 98 74A40 40 0 1 1 62 2Z",
  leaf: "M50 0C88 22 88 78 50 100C12 78 12 22 50 0Z",
  ticket: "M0 0H100V38A12 12 0 0 0 100 62V100H0V62A12 12 0 0 0 0 38Z",
  ribbon: polygon([[0, 0], [100, 0], [88, 50], [100, 100], [0, 100], [12, 50]]),
  scallop: scallop(12),
  speech: polygon([[0, 0], [100, 0], [100, 78], [58, 78], [50, 100], [42, 78], [0, 78]]),
  wave: "M0 60Q12.5 0 25 60T50 60T75 60T100 60V100H0Z",
};

/** Shapes drawn natively (CSS box / canvas rect or ellipse), not from a path. */
export function isPathShape(shape: string | undefined): boolean {
  return Boolean(shape && SHAPE_PATHS[shape]);
}
