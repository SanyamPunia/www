/*
 * The sewing box. Every surface in the lab is drawn here into a canvas, once,
 * at load: knit stitches, purl bumps, felt, aida cloth, satin embroidery and
 * running stitch. No React, and nothing here runs per frame.
 *
 * Each function draws in CSS pixels on a context already scaled by `DPR`, and
 * every random choice comes from a seeded generator, so a piece knits the same
 * way on every load.
 */

export type Rgb = readonly [number, number, number];

/** drawn at 2x at least, so the pieces stay sharp when the stage scales up */
export const DPR =
  typeof window === "undefined" ? 2 : Math.max(2, window.devicePixelRatio || 1);

export function hex(h: string): Rgb {
  const n = Number.parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export function shade(c: Rgb, k: number): Rgb {
  const f = (v: number) => Math.max(0, Math.min(255, v * k));
  return [f(c[0]), f(c[1]), f(c[2])];
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function css(c: Rgb, a = 1): string {
  return `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])} / ${a})`;
}

/** mulberry32 */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(
  w: number,
  h: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.round(w * DPR);
  c.height = Math.round(h * DPR);
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  const x = c.getContext("2d");
  if (!x) throw new Error("no 2d context");
  x.scale(DPR, DPR);
  return [c, x];
}

export type Pt = readonly [number, number];

/** a closed polygon with each corner rounded by its own radius */
export function roundPoly(
  pts: readonly Pt[],
  radii: number | number[],
): Path2D {
  const p = new Path2D();
  const n = pts.length;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  p.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const b = pts[i];
    const m = mid(b, pts[(i + 1) % n]);
    p.arcTo(b[0], b[1], m[0], m[1], Array.isArray(radii) ? radii[i] : radii);
  }
  p.closePath();
  return p;
}

/** moves every edge of a polygon inward by `d` and returns the new corners */
export function inset(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const s = area > 0 ? 1 : -1;
  const lines = pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const nx = (-dy / len) * s;
    const ny = (dx / len) * s;
    return [
      [a[0] + nx * d, a[1] + ny * d],
      [b[0] + nx * d, b[1] + ny * d],
    ] as const;
  });
  return lines.map((l, i) => {
    const [p1, p2] = lines[(i + n - 1) % n];
    const [p3, p4] = l;
    const den =
      (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
    const t =
      ((p1[0] - p3[0]) * (p3[1] - p4[1]) - (p1[1] - p3[1]) * (p3[0] - p4[0])) /
      den;
    return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])] as const;
  });
}

export function polyline(pts: readonly Pt[]): Path2D {
  const p = new Path2D();
  pts.forEach((q, i) => {
    if (i) p.lineTo(q[0], q[1]);
    else p.moveTo(q[0], q[1]);
  });
  return p;
}

export function star(
  cx: number,
  cy: number,
  points: number,
  outer: number,
  inner: number,
  rot = -Math.PI / 2,
): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / points;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/* ------------------------------------------------------------------ knit */

export interface Cell {
  c: Rgb;
  purl?: boolean;
}

/** a chart gives each stitch its colour, and whether it is a purl */
export type Chart = (col: number, row: number) => Rgb | Cell;

interface KnitOptions {
  /** one stitch's width and height, wider than tall as a real gauge is */
  sw?: number;
  sh?: number;
  seed?: number;
  /** how much loose fibre stands off the surface */
  halo?: number;
}

/**
 * Stockinette. Each stitch is two legs leaning into a V, shaded across like a
 * round yarn, with plies twisting along it, and each row's feet tuck under
 * the row below. Rows wander a little, so the fabric is not a printed grid.
 */
export function knit(
  x: CanvasRenderingContext2D,
  w: number,
  h: number,
  chart: Chart,
  { sw = 10, sh = 8, seed = 1, halo = 1 }: KnitOptions = {},
): void {
  const r = rng(seed);
  const cols = Math.ceil(w / sw) + 1;
  const rows = Math.ceil(h / sh) + 1;
  const cell = (col: number, row: number): Cell => {
    const v = chart(col, row);
    return "c" in v ? v : { c: v };
  };

  // the gaps between stitches are the shade deep inside the fabric
  x.fillStyle = css(shade(cell(0, 0).c, 0.24));
  x.fillRect(0, 0, w, h);

  const purls: [number, number, Rgb][] = [];
  const knits: [number, number, Rgb][] = [];
  for (let row = -1; row <= rows; row++) {
    for (let col = -1; col <= cols; col++) {
      const v = cell(col, row);
      (v.purl ? purls : knits).push([col, row, v.c]);
    }
  }
  // purl columns sit lower than knit columns, so they go down first
  for (const [col, row, c] of purls) {
    purl(x, col * sw + sw / 2, row * sh + sh / 2, sw, sh, c, r);
  }
  for (const [col, row, c] of knits) {
    const wander = Math.sin(row * 0.37 + col * 0.11) * 0.5;
    const cx = col * sw + sw / 2 + wander + (r() - 0.5) * 0.7;
    const cy = row * sh + sh / 2 + (r() - 0.5) * 0.5;
    // heathered: each stitch is a little lighter or darker, and warmer or cooler
    const tone = mix(c, shade(c, 1.2), r() * 0.25);
    const k = 1 + (r() - 0.5) * 0.1;
    const lean = 0.52 + (r() - 0.5) * 0.1;
    leg(x, cx - sw * 0.22, cy, sw * 0.3, sh * 0.82, -lean, shade(tone, k), r);
    leg(
      x,
      cx + sw * 0.22,
      cy,
      sw * 0.3,
      sh * 0.82,
      lean,
      shade(tone, k * 0.92),
      r,
    );
  }

  // loose fibres catching the light
  x.lineCap = "round";
  const n = ((w * h) / 12) * halo;
  for (let i = 0; i < n; i++) {
    const px = r() * w;
    const py = r() * h;
    const c = cell(Math.floor(px / sw), Math.floor(py / sh)).c;
    const a = r() * Math.PI * 2;
    const len = 1.5 + r() * 4.5;
    x.strokeStyle = css(shade(c, 1.25 + r() * 0.25), 0.05 + r() * 0.1);
    x.lineWidth = 0.22 + r() * 0.25;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(
      px + Math.cos(a + 0.6) * len * 0.6,
      py + Math.sin(a + 0.6) * len * 0.6,
      px + Math.cos(a) * len,
      py + Math.sin(a) * len,
    );
    x.stroke();
  }

  // dye lots are never even: broad, faint patches lighter and darker
  for (let i = 0; i < Math.ceil((w * h) / 9000); i++) {
    const px = r() * w;
    const py = r() * h;
    const rad = 40 + r() * 90;
    const m = x.createRadialGradient(px, py, 0, px, py, rad);
    m.addColorStop(
      0,
      r() < 0.5 ? "rgb(255 255 255 / 0.05)" : "rgb(0 0 0 / 0.07)",
    );
    m.addColorStop(1, "rgb(0 0 0 / 0)");
    x.fillStyle = m;
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // one soft light from the top left
  const g = x.createLinearGradient(0, 0, w * 0.6, h);
  g.addColorStop(0, "rgb(255 255 255 / 0.07)");
  g.addColorStop(0.55, "rgb(255 255 255 / 0)");
  g.addColorStop(1, "rgb(0 0 0 / 0.16)");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
}

function leg(
  x: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot: number,
  c: Rgb,
  r: () => number,
): void {
  x.save();
  x.translate(cx, cy);
  x.rotate(rot);
  const p = new Path2D();
  p.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  const g = x.createLinearGradient(-rx, 0, rx, 0);
  g.addColorStop(0, css(shade(c, 0.58)));
  g.addColorStop(0.4, css(shade(c, 1.04)));
  g.addColorStop(0.58, css(shade(c, 1.13)));
  g.addColorStop(1, css(shade(c, 0.66)));
  x.fillStyle = g;
  x.fill(p);
  // the foot of each leg goes under the row below
  const v = x.createLinearGradient(0, -ry, 0, ry);
  v.addColorStop(0, "rgb(255 255 255 / 0.12)");
  v.addColorStop(0.5, "rgb(0 0 0 / 0)");
  v.addColorStop(1, "rgb(0 0 0 / 0.34)");
  x.fillStyle = v;
  x.fill(p);
  x.strokeStyle = css(shade(c, 0.42), 0.5);
  x.lineWidth = 0.45;
  x.stroke(p);
  // plies twisting along the leg
  x.clip(p);
  x.lineWidth = 0.32;
  for (let i = 0; i < 6; i++) {
    const light = i < 3;
    x.strokeStyle = light
      ? `rgb(255 255 255 / ${0.08 + r() * 0.12})`
      : `rgb(0 0 0 / ${0.08 + r() * 0.1})`;
    const ox = (r() - 0.5) * rx * 1.5;
    x.beginPath();
    x.moveTo(ox - rx * 0.7, -ry);
    x.quadraticCurveTo(ox + rx * 0.6, 0, ox - rx * 0.4, ry);
    x.stroke();
  }
  x.restore();
}

function purl(
  x: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sw: number,
  sh: number,
  c: Rgb,
  r: () => number,
): void {
  for (const dy of [-0.22, 0.26]) {
    x.save();
    x.translate(cx + (r() - 0.5) * 0.6, cy + dy * sh);
    const p = new Path2D();
    p.ellipse(0, 0, sw * 0.46, sh * 0.3, (r() - 0.5) * 0.2, 0, Math.PI * 2);
    const g = x.createLinearGradient(0, -sh * 0.3, 0, sh * 0.3);
    g.addColorStop(0, css(shade(c, 0.95)));
    g.addColorStop(1, css(shade(c, 0.52)));
    x.fillStyle = g;
    x.fill(p);
    x.strokeStyle = css(shade(c, 0.38), 0.5);
    x.lineWidth = 0.4;
    x.stroke(p);
    x.restore();
  }
}

/* ---------------------------------------------------------- the rest of it */

interface FuzzOptions {
  count?: number;
  reach?: number;
  alpha?: number;
}

/** fibres standing off a cut edge, found by testing points just inside it */
export function fuzzEdge(
  x: CanvasRenderingContext2D,
  path: Path2D,
  w: number,
  h: number,
  color: Rgb,
  r: () => number,
  { count = 900, reach = 2.6, alpha = 0.45 }: FuzzOptions = {},
): void {
  x.save();
  x.lineCap = "round";
  let placed = 0;
  for (let i = 0; i < count * 14 && placed < count; i++) {
    const px = r() * w;
    const py = r() * h;
    if (!x.isPointInPath(path, px * DPR, py * DPR)) continue;
    const a = r() * Math.PI * 2;
    const ox = (px + Math.cos(a) * reach) * DPR;
    const oy = (py + Math.sin(a) * reach) * DPR;
    if (x.isPointInPath(path, ox, oy)) continue;
    placed++;
    const len = 1 + r() * 3;
    x.strokeStyle = css(
      shade(color, 0.85 + r() * 0.4),
      alpha * (0.5 + r() * 0.5),
    );
    x.lineWidth = 0.28 + r() * 0.3;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(
      px + Math.cos(a + 0.5) * len * 0.5,
      py + Math.sin(a + 0.5) * len * 0.5,
      px + Math.cos(a) * len,
      py + Math.sin(a) * len,
    );
    x.stroke();
  }
  x.restore();
}

interface RunningOptions {
  dash?: number[];
  width?: number;
}

/** running stitch: a twisted thread on top, its shadow and needle holes under */
export function running(
  x: CanvasRenderingContext2D,
  path: Path2D,
  color: Rgb,
  { dash = [5, 3.6], width = 1.7 }: RunningOptions = {},
): void {
  x.save();
  x.lineCap = "round";
  x.setLineDash(dash);
  x.translate(0.5, 0.9);
  x.strokeStyle = "rgb(0 0 0 / 0.45)";
  x.lineWidth = width + 0.9;
  x.stroke(path);
  x.translate(-0.5, -0.9);
  x.strokeStyle = css(shade(color, 0.8));
  x.lineWidth = width;
  x.stroke(path);
  x.translate(-0.25, -0.35);
  x.strokeStyle = css(color);
  x.lineWidth = width * 0.62;
  x.stroke(path);
  x.strokeStyle = "rgb(255 255 255 / 0.42)";
  x.lineWidth = width * 0.22;
  x.stroke(path);
  x.restore();
}

/** an alpha mask the size of a piece, for satin to fill */
export function maskOf(
  w: number,
  h: number,
  draw: (x: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const [c, x] = canvas(w, h);
  x.fillStyle = "#000";
  draw(x);
  return c;
}

function tint(
  mask: HTMLCanvasElement,
  w: number,
  h: number,
  col: Rgb,
  a: number,
): HTMLCanvasElement {
  const [t, x] = canvas(w, h);
  x.fillStyle = css(col, a);
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "destination-in";
  x.drawImage(mask, 0, 0, w, h);
  return t;
}

/**
 * Satin stitch: tight parallel threads laid over a mask, raised off the
 * ground with a cast shadow below and a light rim at the top left.
 */
export function satin(
  x: CanvasRenderingContext2D,
  mask: HTMLCanvasElement,
  w: number,
  h: number,
  color: Rgb,
  seed: number,
  angle = -0.95,
): void {
  const r = rng(seed);
  const [c, s] = canvas(w, h);
  s.fillStyle = css(shade(color, 0.6));
  s.fillRect(0, 0, w, h);
  s.save();
  s.translate(w / 2, h / 2);
  s.rotate(angle);
  const D = Math.hypot(w, h);
  for (let y = -D / 2; y < D / 2; y += 1.05) {
    s.strokeStyle = css(shade(color, 0.86 + r() * 0.26));
    s.lineWidth = 0.82;
    s.beginPath();
    s.moveTo(-D / 2, y);
    s.lineTo(D / 2, y);
    s.stroke();
    s.strokeStyle = `rgb(255 255 255 / ${0.12 + r() * 0.15})`;
    s.lineWidth = 0.22;
    s.beginPath();
    s.moveTo(-D / 2, y - 0.18);
    s.lineTo(D / 2, y - 0.18);
    s.stroke();
  }
  s.restore();
  const g = s.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "rgb(255 255 255 / 0.2)");
  g.addColorStop(0.5, "rgb(255 255 255 / 0)");
  g.addColorStop(1, "rgb(0 0 0 / 0.18)");
  s.fillStyle = g;
  s.fillRect(0, 0, w, h);
  s.globalCompositeOperation = "destination-in";
  s.drawImage(mask, 0, 0, w, h);

  x.save();
  x.shadowColor = "rgb(0 0 0 / 0.5)";
  x.shadowBlur = 3;
  x.shadowOffsetY = 1.6;
  x.drawImage(tint(mask, w, h, [0, 0, 0], 0.55), 0, 0.6, w, h);
  x.restore();
  x.drawImage(tint(mask, w, h, [255, 255, 255], 0.35), -0.6, -0.6, w, h);
  x.drawImage(c, 0, 0, w, h);
}

/** wool felt: dense short fibres, soft mottling and a fuzzy edge */
export function felt(
  w: number,
  h: number,
  path: Path2D,
  color: Rgb,
  seed: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const r = rng(seed);
  const [c, x] = canvas(w, h);
  fuzzEdge(x, path, w, h, color, r, {
    count: (w + h) * 9,
    reach: 2.2,
    alpha: 0.7,
  });
  x.fillStyle = css(color);
  x.fill(path);
  x.save();
  x.clip(path);
  for (let i = 0; i < 14; i++) {
    x.fillStyle = css(shade(color, 0.85 + r() * 0.3), 0.18);
    x.beginPath();
    x.arc(r() * w, r() * h, 4 + r() * 10, 0, Math.PI * 2);
    x.fill();
  }
  x.lineCap = "round";
  for (let i = 0; i < w * h * 1.4; i++) {
    const px = r() * w;
    const py = r() * h;
    const a = r() * Math.PI * 2;
    const len = 1 + r() * 2.6;
    x.strokeStyle = css(shade(color, 0.7 + r() * 0.6), 0.22 + r() * 0.2);
    x.lineWidth = 0.25 + r() * 0.25;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(
      px + Math.cos(a + 0.7) * len * 0.5,
      py + Math.sin(a + 0.7) * len * 0.5,
      px + Math.cos(a) * len,
      py + Math.sin(a) * len,
    );
    x.stroke();
  }
  const g = x.createRadialGradient(
    w * 0.38,
    h * 0.32,
    2,
    w / 2,
    h / 2,
    w * 0.6,
  );
  g.addColorStop(0, "rgb(255 255 255 / 0.16)");
  g.addColorStop(1, "rgb(0 0 0 / 0.22)");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.restore();
  return [c, x];
}

/** aida cloth: a woven grid with holes, cross stitches over it, frayed sides */
export function aida(
  w: number,
  h: number,
  color: Rgb,
  chart: (col: number, row: number) => Rgb | null,
  seed: number,
): HTMLCanvasElement {
  const r = rng(seed);
  const [c, x] = canvas(w, h);
  const cell = 5;
  const body = new Path2D();
  body.rect(3, 3, w - 6, h - 6);
  // the frayed threads go first, so the cloth sits over their roots
  x.lineCap = "round";
  for (let i = 0; i < 240; i++) {
    const side = Math.floor(r() * 4);
    const t = 3 + r() * (w - 6);
    const len = 1.5 + r() * 3.5;
    const [px, py, dx, dy] = [
      [t, 3, 0, -1],
      [w - 3, t, 1, 0],
      [t, h - 3, 0, 1],
      [3, t, -1, 0],
    ][side];
    x.strokeStyle = css(shade(color, 0.9 + r() * 0.25), 0.8);
    x.lineWidth = 0.5;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + dx * len + (r() - 0.5), py + dy * len + (r() - 0.5));
    x.stroke();
  }
  x.save();
  x.clip(body);
  x.fillStyle = css(shade(color, 0.6));
  x.fillRect(0, 0, w, h);
  for (let yy = 0; yy < h; yy += cell) {
    for (let xx = 0; xx < w; xx += cell) {
      const k = 0.95 + r() * 0.1;
      const g = x.createLinearGradient(xx, yy, xx + cell, yy + cell);
      g.addColorStop(0, css(shade(color, 1.08 * k)));
      g.addColorStop(1, css(shade(color, 0.88 * k)));
      x.fillStyle = g;
      x.beginPath();
      x.roundRect(xx + 0.6, yy + 0.6, cell - 1.2, cell - 1.2, 1.2);
      x.fill();
      x.strokeStyle = "rgb(255 255 255 / 0.18)";
      x.lineWidth = 0.3;
      x.beginPath();
      x.moveTo(xx + 1, yy + cell / 2);
      x.lineTo(xx + cell - 1, yy + cell / 2);
      x.moveTo(xx + cell / 2, yy + 1);
      x.lineTo(xx + cell / 2, yy + cell - 1);
      x.stroke();
    }
  }
  // each cross is worked / first and \ over it, as a stitcher works them
  const rows = Math.floor(h / cell);
  const cols = Math.floor(w / cell);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const t = chart(col, row);
      if (!t) continue;
      const x0 = col * cell + 0.8;
      const y0 = row * cell + 0.8;
      const x1 = x0 + cell - 1.6;
      const y1 = y0 + cell - 1.6;
      const strokes: [number, number, number, number][] = [
        [x0, y1, x1, y0],
        [x0, y0, x1, y1],
      ];
      for (const [a, b, d, e] of strokes) {
        x.strokeStyle = "rgb(0 0 0 / 0.4)";
        x.lineWidth = 2.1;
        x.beginPath();
        x.moveTo(a + 0.3, b + 0.6);
        x.lineTo(d + 0.3, e + 0.6);
        x.stroke();
        x.strokeStyle = css(shade(t, 0.9 + r() * 0.15));
        x.lineWidth = 1.8;
        x.beginPath();
        x.moveTo(a, b);
        x.lineTo(d, e);
        x.stroke();
        x.strokeStyle = "rgb(255 255 255 / 0.35)";
        x.lineWidth = 0.45;
        x.beginPath();
        x.moveTo(a - 0.2, b - 0.3);
        x.lineTo(d - 0.2, e - 0.3);
        x.stroke();
      }
    }
  }
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "rgb(255 255 255 / 0.12)");
  g.addColorStop(1, "rgb(0 0 0 / 0.2)");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.restore();
  return c;
}

/**
 * A woven label, like the care tag in a sweater: a fine cream weave with its
 * two ends folded under and sewn down, and its type woven in as close
 * horizontal picks of the ink thread rather than printed.
 */
export function wovenLabel(
  w: number,
  h: number,
  ground: Rgb,
  ink: Rgb,
  type: (x: CanvasRenderingContext2D) => void,
  seed: number,
): HTMLCanvasElement {
  const r = rng(seed);
  const [c, x] = canvas(w, h);
  const body = new Path2D();
  body.roundRect(0, 0, w, h, 1.5);
  x.save();
  x.clip(body);
  x.fillStyle = css(ground);
  x.fillRect(0, 0, w, h);
  // the weave: a pick every 0.9px, each a touch lighter or darker
  for (let y = 0; y < h; y += 0.9) {
    x.strokeStyle = css(shade(ground, 0.93 + r() * 0.1));
    x.lineWidth = 0.6;
    x.beginPath();
    x.moveTo(0, y);
    x.lineTo(w, y);
    x.stroke();
  }
  x.strokeStyle = "rgb(0 0 0 / 0.04)";
  x.lineWidth = 0.4;
  for (let xx = 0; xx < w; xx += 1.3) {
    x.beginPath();
    x.moveTo(xx, 0);
    x.lineTo(xx, h);
    x.stroke();
  }

  // the type, woven in: picks of the ink thread through a mask of the letters
  const mask = maskOf(w, h, type);
  const [t, tx] = canvas(w, h);
  for (let y = 0; y < h; y += 0.9) {
    tx.strokeStyle = css(shade(ink, 0.85 + r() * 0.3));
    tx.lineWidth = 0.72;
    tx.beginPath();
    tx.moveTo(0, y);
    tx.lineTo(w, y);
    tx.stroke();
  }
  tx.globalCompositeOperation = "destination-in";
  tx.drawImage(mask, 0, 0, w, h);
  x.drawImage(t, 0, 0, w, h);

  // both ends are folded under, so they sit a little higher and catch shade
  for (const [from, to] of [
    [0, 9],
    [w, w - 9],
  ]) {
    const g = x.createLinearGradient(from, 0, to, 0);
    g.addColorStop(0, "rgb(0 0 0 / 0.22)");
    g.addColorStop(0.35, "rgb(255 255 255 / 0.12)");
    g.addColorStop(1, "rgb(0 0 0 / 0)");
    x.fillStyle = g;
    x.fillRect(Math.min(from, to), 0, 9, h);
  }
  const light = x.createLinearGradient(0, 0, 0, h);
  light.addColorStop(0, "rgb(255 255 255 / 0.1)");
  light.addColorStop(1, "rgb(0 0 0 / 0.1)");
  x.fillStyle = light;
  x.fillRect(0, 0, w, h);
  x.restore();

  // sewn down at each end with a short run of the card's thread
  for (const sx of [4.5, w - 4.5]) {
    running(
      x,
      polyline([
        [sx, 4],
        [sx, h - 4],
      ]),
      ink,
      { dash: [3.2, 2.4], width: 1.1 },
    );
  }
  return c;
}
