import {
  aida,
  type Chart,
  canvas,
  css,
  felt,
  fuzzEdge,
  hex,
  inset,
  knit,
  maskOf,
  type Pt,
  polyline,
  rng,
  roundPoly,
  running,
  satin,
  shade,
  star,
  wovenLabel,
} from "./textiles";

/*
 * The envelope, the card and the things stuck on them, each knitted, sewn or
 * cut into its own canvas. `index.tsx` only places and moves these.
 */

/**
 * The yarns. They are the object's own colours, so they are scoped here and
 * are not tokens: a dusty blue envelope lined in coral, a green card worked
 * in lemon with a cream label woven in pine, a pink patch and two felt
 * stars.
 */
export const YARN = {
  blue: hex("#a3c0cf"),
  green: hex("#5ea95a"),
  greenHi: hex("#8fd184"),
  greenMid: hex("#7fc673"),
  lemon: hex("#eef27a"),
  coral: hex("#e4684a"),
  peach: hex("#f4c4a6"),
  pink: hex("#ec9fd2"),
  starGreen: hex("#4c9a47"),
  starLemon: hex("#f2f07c"),
  cream: hex("#f3eedf"),
  pine: hex("#2c5a2a"),
} as const;

/** the envelope, its flap and the card, in the scene's own pixels */
export const W = 440;
export const H = 290;
export const FLAP_H = 180;
export const CW = 400;
export const CH = 252;
/** where the card sits inside the envelope */
export const CARD_X = 20;
export const CARD_Y = 19;
export const SEAL = 68;

/* --------------------------------------------------------------- charts */

const SNOW = [
  "...#...",
  ".#.#.#.",
  "..###..",
  "#######",
  "..###..",
  ".#.#.#.",
  "...#...",
];
const DIAMOND = ["..#...", ".#.#..", "#...#.", ".#.#..", "..#..."];
const CROSS = [".#.", "###", ".#."];
const HEART = [
  "..........",
  ".##...##..",
  "####.####.",
  "#########.",
  "#########.",
  ".#######..",
  "..#####...",
  "...###....",
  "....#.....",
];

type Hit = (col: number, row: number) => boolean;

function stamp(pattern: string[], c0: number, r0: number): Hit {
  return (col, row) => {
    const y = row - r0;
    const x = col - c0;
    return (
      y >= 0 &&
      y < pattern.length &&
      x >= 0 &&
      x < pattern[0].length &&
      pattern[y][x] === "#"
    );
  };
}

const wrap = (v: number, n: number) => ((v % n) + n) % n;

/** coral with a peach cross on every other block, the lining's Fair Isle */
function lining(odd: number): Chart {
  return (col, row) => {
    const on = wrap(col, 8);
    const rn = wrap(row, 7);
    const block = (Math.floor(col / 8) + Math.floor(row / 7)) % 2;
    const cross =
      rn < 3 && on < 3 && CROSS[rn][on] === "#" && Math.abs(block) === odd;
    return cross ? YARN.peach : YARN.coral;
  };
}

/* --------------------------------------------------------------- pieces */

/** the back panel: its inside is the lining, its rim the envelope's blue */
export function buildBack(): HTMLCanvasElement {
  const [c, x] = canvas(W, H);
  const shape = roundPoly(
    [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ],
    12,
  );
  x.save();
  x.clip(shape);
  knit(x, W, H, lining(0), { seed: 11 });
  x.lineWidth = 30;
  x.strokeStyle = css(shade(YARN.blue, 0.86));
  x.stroke(shape);
  x.restore();
  fuzzEdge(x, shape, W, H, YARN.blue, rng(12), { count: 700 });
  return c;
}

const POCKET: Pt[] = [
  [0, 0],
  [W / 2, H * 0.45],
  [W, 0],
  [W, H],
  [0, H],
];

/** the front pocket the card slides out of, with its two folds pressed in */
export function buildPocket(): HTMLCanvasElement {
  const [c, x] = canvas(W, H);
  const shape = roundPoly(POCKET, [12, 16, 12, 12, 12]);
  x.save();
  x.clip(shape);
  knit(x, W, H, () => YARN.blue, { seed: 21 });
  const folds: [Pt, Pt][] = [
    [
      [0, H],
      [W / 2, H * 0.52],
    ],
    [
      [W, H],
      [W / 2, H * 0.52],
    ],
  ];
  for (const [a, b] of folds) {
    x.strokeStyle = "rgb(0 0 0 / 0.18)";
    x.lineWidth = 7;
    x.filter = "blur(3px)";
    x.beginPath();
    x.moveTo(a[0], a[1]);
    x.lineTo(b[0], b[1]);
    x.stroke();
    x.filter = "none";
    x.strokeStyle = "rgb(255 255 255 / 0.1)";
    x.lineWidth = 1.2;
    x.beginPath();
    x.moveTo(a[0], a[1] - 2.5);
    x.lineTo(b[0], b[1] - 2.5);
    x.stroke();
  }
  // the mouth of the pocket is a little shadowed, where the card goes in
  const mouth = x.createLinearGradient(0, 0, 0, H * 0.3);
  mouth.addColorStop(0, "rgb(0 0 0 / 0.12)");
  mouth.addColorStop(1, "rgb(0 0 0 / 0)");
  x.fillStyle = mouth;
  x.fillRect(0, 0, W, H * 0.3);
  x.restore();
  const seam = inset(POCKET, 9);
  running(x, polyline([seam[0], seam[1], seam[2]]), YARN.cream);
  fuzzEdge(x, shape, W, H, YARN.blue, rng(22), { count: 900 });
  return c;
}

/**
 * One face of the flap. The inside face is turned over with the flap, so it
 * is drawn tip up, and after the turn it hangs tip up above the envelope.
 */
export function buildFlap(inside: boolean): HTMLCanvasElement {
  const [c, x] = canvas(W, FLAP_H);
  const pts: Pt[] = inside
    ? [
        [0, FLAP_H],
        [W, FLAP_H],
        [W / 2, 0],
      ]
    : [
        [0, 0],
        [W, 0],
        [W / 2, FLAP_H],
      ];
  const shape = roundPoly(pts, [12, 12, 22]);
  x.save();
  x.clip(shape);
  if (inside) knit(x, W, FLAP_H, lining(1), { seed: 31 });
  else knit(x, W, FLAP_H, () => shade(YARN.blue, 1.03), { seed: 32 });
  x.restore();
  const seam = inset(pts, 9);
  running(
    x,
    polyline([seam[0], seam[2], seam[1]]),
    inside ? YARN.peach : YARN.cream,
  );
  fuzzEdge(
    x,
    shape,
    W,
    FLAP_H,
    inside ? YARN.coral : YARN.blue,
    rng(inside ? 33 : 34),
    {
      count: 700,
    },
  );
  return c;
}

/** the seal: a felt star, sewn on in lemon */
export function buildSeal(): HTMLCanvasElement {
  const pts = star(SEAL / 2, SEAL / 2, 8, 31, 17);
  const [c, x] = felt(SEAL, SEAL, roundPoly(pts, 2), YARN.starGreen, 41);
  running(x, roundPoly(inset(pts, 5), 1.5), YARN.lemon, {
    dash: [3, 2.6],
    width: 1.2,
  });
  return c;
}

/**
 * The card: green stockinette with a Fair Isle band and a snowflake knitted
 * in a lighter green, a rib hem at the foot and a lemon running stitch round
 * it. The words lead, large and left-aligned in satin stitch, and the amount
 * is on a woven label sewn on below them, as a sweater's care tag is.
 */
export function buildCard(script: string, sans: string): HTMLCanvasElement {
  const [c, x] = canvas(CW, CH);
  const shape = new Path2D();
  shape.roundRect(0, 0, CW, CH, 14);
  const SW = 9;
  const SH = 7;
  const rows = Math.floor(CH / SH);
  const flake = stamp(SNOW, 4, 22);
  const band: Hit = (col, row) =>
    row >= 2 && row <= 6 && DIAMOND[row - 2][wrap(col, 6)] === "#";
  x.save();
  x.clip(shape);
  knit(
    x,
    CW,
    CH,
    (col, row) => {
      // a k1 p1 rib hem, as on a sweater cuff
      if (row >= rows - 4) {
        return wrap(col, 2)
          ? { c: shade(YARN.green, 0.82), purl: true }
          : shade(YARN.green, 1.04);
      }
      if (band(col, row)) return YARN.greenHi;
      if (flake(col, row)) return YARN.greenMid;
      return YARN.green;
    },
    { sw: SW, sh: SH, seed: 51 },
  );
  x.restore();

  const hem = new Path2D();
  hem.roundRect(11, 11, CW - 22, CH - 22, 8);
  running(x, hem, YARN.lemon, { dash: [6, 4] });

  // written lowercase, since the stylesheet's lowercase does not reach a canvas,
  // and sized to fill the line between the hem's stitches
  const words = maskOf(CW, CH, (m) => {
    m.font = `100px ${script}`;
    const size = Math.min(
      100,
      (100 * (CW - 76)) / m.measureText("gift card").width,
    );
    m.font = `${size}px ${script}`;
    m.fillText("gift card", 32, 132);
  });
  satin(x, words, CW, CH, YARN.lemon, 52);

  const stars = maskOf(CW, CH, (m) => {
    const at: [number, number, number][] = [
      [356, 74, 8],
      [374, 98, 4.5],
    ];
    for (const [sx, sy, sr] of at) {
      m.fill(roundPoly(star(sx, sy, 5, sr, sr * 0.45), 0.6));
    }
  });
  satin(x, stars, CW, CH, YARN.lemon, 53, 0.6);

  // the label, a little off square, as a hand sews one on
  const LW = 136;
  const LH = 58;
  const label = wovenLabel(
    LW,
    LH,
    YARN.cream,
    YARN.pine,
    (m) => {
      m.font = `600 7.5px ${sans}`;
      m.letterSpacing = "1.6px";
      m.fillText("gift value", 15, 19);
      m.letterSpacing = "-0.5px";
      m.font = `700 25px ${sans}`;
      m.fillText("$100.00", 14, 45);
    },
    55,
  );
  x.save();
  x.translate(CW - 42 - LW / 2, 186);
  x.rotate(-0.035);
  x.shadowColor = "rgb(0 0 0 / 0.4)";
  x.shadowBlur = 4;
  x.shadowOffsetY = 2;
  x.drawImage(label, -LW / 2, -LH / 2, LW, LH);
  x.restore();

  fuzzEdge(x, shape, CW, CH, YARN.green, rng(54), { count: 800 });
  return c;
}

/** a pink aida patch with a coral cross-stitched heart */
export function buildPatch(): HTMLCanvasElement {
  const heart = stamp(HEART, 4, 4);
  const edge = shade(YARN.pink, 0.72);
  return aida(
    86,
    86,
    YARN.pink,
    (col, row) => {
      if (row === 2 || row === 14 || col === 2 || col === 14) {
        return (col + row) % 2 ? edge : null;
      }
      return heart(col, row) ? YARN.coral : null;
    },
    61,
  );
}

/** a small lemon felt star, sewn on in coral */
export function buildSmallStar(): HTMLCanvasElement {
  const s = 52;
  const pts = star(s / 2, s / 2, 6, 24, 12, 0.2);
  const [c, x] = felt(s, s, roundPoly(pts, 1.5), YARN.starLemon, 71);
  running(x, roundPoly(inset(pts, 4.5), 1), YARN.coral, {
    dash: [2.6, 2.2],
    width: 1,
  });
  return c;
}
