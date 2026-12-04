// news-image-20261203 — "The World in One Day"
// A program that draws one flat editorial newspaper front page summing up
// Thursday 3 December 2026: 13 illustrated stories, 6 numbers, a world map
// with pins, 16 briefs, and an excluded-events footer.
// Node 22, standard library only. No network, no clock, no randomness:
// the same run always writes the same bytes.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const W = 1024;
const H = 1024;

type RGB = [number, number, number];
function hx(s: string): RGB {
  return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
}

// ---------------------------------------------------------------- palette
const PAPER = hx("#FAF8F5");
const INK = hx("#1A1A1A");
const MUTED = hx("#5C5648");
const NAVY = hx("#0F1E36");
const CRIMSON = hx("#B03A2E");
const AMBER = hx("#C67A1E");
const FOREST = hx("#2E6B4F");
const BLUE = hx("#4A6FA5");
const TERRA = hx("#C96F4A");
const GOLD = hx("#E8B54D");
const RULE = hx("#D8D2C8");
const CARDLINE = hx("#C9C2B4");
const LAND = hx("#EFDCC4");
const LANDLINE = hx("#C9A97F");
const WHITE: RGB = [255, 255, 255];

// ---------------------------------------------------------------- 5x7 font
// Each glyph is 7 rows; each row is a 5-bit number, bit 4 = leftmost pixel.
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  a: [0x00, 0x00, 0x0e, 0x01, 0x0f, 0x11, 0x0f],
  b: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1e],
  c: [0x00, 0x00, 0x0e, 0x10, 0x10, 0x11, 0x0e],
  d: [0x01, 0x01, 0x0d, 0x13, 0x11, 0x11, 0x0f],
  e: [0x00, 0x00, 0x0e, 0x11, 0x1f, 0x10, 0x0e],
  f: [0x06, 0x08, 0x1e, 0x08, 0x08, 0x08, 0x08],
  g: [0x00, 0x0f, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  h: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11],
  i: [0x04, 0x00, 0x0c, 0x04, 0x04, 0x04, 0x0e],
  j: [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0c],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  l: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  m: [0x00, 0x00, 0x1a, 0x15, 0x15, 0x15, 0x15],
  n: [0x00, 0x00, 0x16, 0x19, 0x11, 0x11, 0x11],
  o: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x11, 0x0e],
  p: [0x00, 0x00, 0x1e, 0x11, 0x11, 0x1e, 0x10],
  q: [0x00, 0x00, 0x0d, 0x13, 0x11, 0x0f, 0x01],
  r: [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10],
  s: [0x00, 0x00, 0x0f, 0x10, 0x0e, 0x01, 0x1e],
  t: [0x08, 0x08, 0x1e, 0x08, 0x08, 0x09, 0x06],
  u: [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0d],
  v: [0x00, 0x00, 0x11, 0x11, 0x11, 0x0a, 0x04],
  w: [0x00, 0x00, 0x11, 0x15, 0x15, 0x15, 0x0a],
  x: [0x00, 0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11],
  y: [0x00, 0x00, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  z: [0x00, 0x00, 0x1f, 0x02, 0x04, 0x08, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  '"': [0x0a, 0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  $: [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "%": [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "'": [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "*": [0x00, 0x04, 0x15, 0x0e, 0x15, 0x04, 0x00],
  "+": [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  ",": [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08],
  "-": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  ":": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  ";": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x04, 0x08],
  "<": [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  "=": [0x00, 0x00, 0x1f, 0x00, 0x1f, 0x00, 0x00],
  ">": [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  "@": [0x0e, 0x11, 0x01, 0x0d, 0x15, 0x15, 0x0e],
  "[": [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e],
  "]": [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e],
  _: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f],
  "°": [0x06, 0x09, 0x09, 0x06, 0x00, 0x00, 0x00],
  "•": [0x00, 0x00, 0x04, 0x0e, 0x0e, 0x04, 0x00],
  "·": [0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c, 0x00],
  "→": [0x00, 0x04, 0x02, 0x1f, 0x02, 0x04, 0x00],
  "—": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  "–": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  "×": [0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x00],
  "~": [0x00, 0x00, 0x00, 0x0a, 0x15, 0x00, 0x00],
};

// ---------------------------------------------------------------- canvas
class Canvas {
  data = new Uint8Array(W * H * 3);
  constructor(bg: RGB) {
    for (let i = 0; i < W * H; i++) {
      this.data[i * 3] = bg[0];
      this.data[i * 3 + 1] = bg[1];
      this.data[i * 3 + 2] = bg[2];
    }
  }
  px(x: number, y: number, c: RGB): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
    const o = (iy * W + ix) * 3;
    this.data[o] = c[0];
    this.data[o + 1] = c[1];
    this.data[o + 2] = c[2];
  }
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(W, Math.round(x + w));
    const y1 = Math.min(H, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      const base = (yy * W + x0) * 3;
      for (let xx = x0; xx < x1; xx++) {
        const o = base + (xx - x0) * 3;
        this.data[o] = c[0];
        this.data[o + 1] = c[1];
        this.data[o + 2] = c[2];
      }
    }
  }
  hline(x: number, y: number, w: number, c: RGB): void {
    this.rect(x, y, w, 1, c);
  }
  vline(x: number, y: number, h: number, c: RGB): void {
    this.rect(x, y, 1, h, c);
  }
  frame(x: number, y: number, w: number, h: number, c: RGB): void {
    this.hline(x, y, w, c);
    this.hline(x, y + h - 1, w, c);
    this.vline(x, y, h, c);
    this.vline(x + w - 1, y, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1) * 2;
    const r = Math.max(0, Math.floor(w / 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.disc(x0 + dx * t, y0 + dy * t, r, c);
    }
  }
  disc(cx: number, cy: number, r: number, c: RGB): void {
    const rr = Math.max(0, Math.round(r));
    for (let dy = -rr; dy <= rr; dy++) {
      const dx = Math.floor(Math.sqrt(rr * rr - dy * dy));
      this.rect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
    }
  }
  ring(cx: number, cy: number, r: number, w: number, c: RGB): void {
    const rr = Math.max(1, Math.round(r));
    const inner = Math.max(0, rr - Math.round(w));
    for (let dy = -rr; dy <= rr; dy++) {
      const outer = Math.floor(Math.sqrt(rr * rr - dy * dy));
      const innerDx = dy * dy <= inner * inner ? Math.floor(Math.sqrt(inner * inner - dy * dy)) : -1;
      if (innerDx >= 0) {
        this.rect(cx - outer, cy + dy, outer - innerDx, 1, c);
        this.rect(cx + innerDx + 1, cy + dy, outer - innerDx, 1, c);
      } else {
        this.rect(cx - outer, cy + dy, outer * 2 + 1, 1, c);
      }
    }
  }
  // Filled polygon, points as [x, y] pairs. Scanline fill.
  poly(pts: [number, number][], c: RGB): void {
    let minY = H;
    let maxY = 0;
    for (const p of pts) {
      minY = Math.min(minY, Math.floor(p[1]));
      maxY = Math.max(maxY, Math.ceil(p[1]));
    }
    minY = Math.max(0, minY);
    maxY = Math.min(H - 1, maxY);
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          const t = (y - a[1]) / (b[1] - a[1]);
          xs.push(a[0] + t * (b[0] - a[0]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        this.rect(Math.ceil(xs[i]), y, Math.floor(xs[i + 1]) - Math.ceil(xs[i]) + 1, 1, c);
      }
    }
  }
  // Filled triangle helper.
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    this.poly([[x0, y0], [x1, y1], [x2, y2]], c);
  }
  // Rounded rect: plain rect with the 4 corner pixels trimmed per corner radius.
  rrect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
    this.rect(x + r, y, w - 2 * r, h, c);
    this.rect(x, y + r, w, h - 2 * r, c);
    const corners: [number, number][] = [
      [x + r, y + r],
      [x + w - r - 1, y + r],
      [x + r, y + h - r - 1],
      [x + w - r - 1, y + h - r - 1],
    ];
    for (const [cx, cy] of corners) this.disc(cx, cy, r, c);
  }
}

// ---------------------------------------------------------------- text
function textWidth(s: string, scale: number): number {
  let w = 0;
  for (const ch of s) {
    if (FONT[ch]) w += 6 * scale;
    else w += 6 * scale; // unknown char: blank advance
  }
  return w > 0 ? w - scale : 0; // no trailing space
}

function drawGlyph(cv: Canvas, ch: string, x: number, y: number, scale: number, c: RGB, bold: boolean): void {
  const g = FONT[ch];
  if (!g) return;
  const dxs = bold ? [0, Math.max(1, Math.floor(scale / 2))] : [0];
  for (let row = 0; row < 7; row++) {
    const bits = g[row];
    for (let col = 0; col < 5; col++) {
      if (bits & (1 << (4 - col))) {
        for (const dx of dxs) {
          cv.rect(x + dx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
  }
}

interface TextOpts {
  bold?: boolean;
  align?: "left" | "center" | "right";
  tracking?: number; // extra px between chars
}
function drawText(cv: Canvas, x: number, y: number, s: string, scale: number, c: RGB, opts: TextOpts = {}): void {
  const bold = opts.bold ?? false;
  const tracking = opts.tracking ?? 0;
  let w = textWidth(s, scale);
  if (tracking) w += tracking * (s.length - 1);
  let cx = x;
  if (opts.align === "center") cx = x - Math.floor(w / 2);
  if (opts.align === "right") cx = x - w;
  for (const ch of s) {
    drawGlyph(cv, ch, cx, y, scale, c, bold);
    cx += 6 * scale + tracking;
  }
}

// Wrap text to lines of at most maxW px (scale 1 = 6px per char cell).
function wrap(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur ? cur + " " + word : word;
    if (textWidth(trial, scale) <= maxW || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- PNG out
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(cv: Canvas): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(cv.data.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- scenes
// Each scene is drawn in a box (x, y, w, h) using fractional coordinates so
// the same drawing works for the wide row-1 cards and the narrow rows below.
function drawScene(cv: Canvas, n: number, x: number, y: number, w: number, h: number): void {
  const X = (fx: number): number => x + fx * w;
  const Y = (fy: number): number => y + fy * h;
  const S = (f: number): number => f * Math.min(w, h);
  switch (n) {
    case 1: {
      // Kyiv mall: pale sky, mall block, fire burst on the roof, smoke, drone.
      cv.rect(x, y, w, h, hx("#DCE6F2"));
      cv.rect(X(0.05), Y(0.62), w * 0.9, h * 0.38, hx("#F4EFE8"));
      cv.rect(X(0.05), Y(0.55), w * 0.9, h * 0.08, hx("#8A97A8"));
      for (let i = 0; i < 8; i++) {
        cv.rect(X(0.09 + i * 0.105), Y(0.68), w * 0.06, h * 0.22, hx("#7FA3C8"));
      }
      cv.rect(X(0.42), Y(0.78), w * 0.16, h * 0.22, hx("#5B7FA6"));
      // fire burst
      cv.disc(X(0.52), Y(0.52), S(0.16), hx("#E8A33D"));
      cv.disc(X(0.52), Y(0.52), S(0.10), hx("#D95D28"));
      cv.disc(X(0.52), Y(0.50), S(0.05), hx("#F6D365"));
      // smoke
      cv.disc(X(0.60), Y(0.30), S(0.13), hx("#6E6A63"));
      cv.disc(X(0.68), Y(0.18), S(0.10), hx("#8A857C"));
      cv.disc(X(0.76), Y(0.08), S(0.08), hx("#A39D93"));
      // drone + dashed path
      for (let i = 0; i < 6; i++) cv.disc(X(0.86 - i * 0.03), Y(0.22 + i * 0.02), 1, INK);
      cv.disc(X(0.88), Y(0.20), S(0.035), INK);
      cv.line(X(0.845), Y(0.165), X(0.915), Y(0.235), 2, INK);
      cv.line(X(0.845), Y(0.235), X(0.915), Y(0.165), 2, INK);
      break;
    }
    case 2: {
      // November heat: navy sky, rising bars amber to red, thermometer.
      cv.rect(x, y, w, h, hx("#12263F"));
      const bars = [0.28, 0.34, 0.40, 0.46, 0.52, 0.60, 0.68, 0.86];
      const cols = ["#E8B54D", "#E8B54D", "#DD9A3C", "#DD9A3C", "#D97B2E", "#D97B2E", "#C9502E", "#C0392B"];
      for (let i = 0; i < bars.length; i++) {
        const bw = w * 0.075;
        cv.rect(X(0.05 + i * 0.095), Y(0.92) - h * bars[i], bw, h * bars[i], hx(cols[i]));
      }
      // thermometer
      cv.rect(X(0.88), Y(0.18), w * 0.045, h * 0.52, WHITE);
      cv.disc(X(0.9025), Y(0.74), S(0.075), WHITE);
      cv.rect(X(0.893), Y(0.42), w * 0.02, h * 0.30, hx("#C0392B"));
      cv.disc(X(0.9025), Y(0.74), S(0.05), hx("#C0392B"));
      break;
    }
    case 3: {
      // India parliament: sandstone dome building + semicircular seat chart.
      cv.rect(x, y, w, h, hx("#F3E4C8"));
      cv.rect(X(0.04), Y(0.62), w * 0.42, h * 0.38, hx("#D9A45B"));
      cv.poly([[X(0.10), Y(0.62)], [X(0.40), Y(0.62)], [X(0.25), Y(0.30)]], hx("#C98F3D"));
      cv.rect(X(0.245), Y(0.16), w * 0.01, h * 0.16, INK);
      cv.rect(X(0.25), Y(0.16), w * 0.07, h * 0.05, hx("#E8822E"));
      cv.rect(X(0.25), Y(0.21), w * 0.07, h * 0.05, WHITE);
      cv.rect(X(0.25), Y(0.26), w * 0.07, h * 0.05, hx("#2E6B4F"));
      for (let i = 0; i < 4; i++) cv.rect(X(0.10 + i * 0.09), Y(0.72), w * 0.04, h * 0.20, hx("#8A5A24"));
      // seat semicircle: rows of dots on a true semicircle (pixel radius)
      const seatCols = [hx("#E8822E"), hx("#2E6B4F"), hx("#4A6FA5"), hx("#B03A2E"), hx("#8A97A8")];
      const radii = [0.30, 0.23, 0.16, 0.09];
      for (let r = 0; r < radii.length; r++) {
        const R = S(radii[r]);
        const count = 9 - r;
        for (let i = 0; i < count; i++) {
          const a = Math.PI * (0.06 + (0.88 * i) / (count - 1));
          const px = X(0.72) + Math.cos(a) * R;
          const py = Y(0.86) - Math.sin(a) * R;
          cv.disc(px, py, Math.max(1, Math.round(S(0.025))), seatCols[(i + r) % seatCols.length]);
        }
      }
      break;
    }
    case 4: {
      // US jobless: falling green bars, down arrow.
      cv.rect(x, y, w, h, hx("#E4EFE6"));
      const bars = [0.78, 0.70, 0.62, 0.55, 0.46, 0.34];
      for (let i = 0; i < bars.length; i++) {
        const bw = w * 0.09;
        cv.rect(X(0.06 + i * 0.13), Y(0.92) - h * bars[i], bw, h * bars[i], hx(i < 4 ? "#5B8A6E" : "#2E6B4F"));
      }
      cv.line(X(0.08), Y(0.18), X(0.86), Y(0.62), 3, hx("#2E6B4F"));
      cv.tri(X(0.86), Y(0.62), X(0.76), Y(0.58), X(0.84), Y(0.74), hx("#2E6B4F"));
      break;
    }
    case 5: {
      // EU visas: blue field, circle of gold stars, passport with red slash.
      cv.rect(x, y, w, h, hx("#1F3A6E"));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        cv.disc(X(0.30) + Math.cos(a) * w * 0.20, Y(0.50) + Math.sin(a) * h * 0.36, S(0.028), GOLD);
      }
      // passport
      cv.rect(X(0.62), Y(0.24), w * 0.26, h * 0.56, hx("#7A1F1A"));
      cv.rect(X(0.65), Y(0.30), w * 0.20, h * 0.10, GOLD);
      cv.disc(X(0.75), Y(0.60), S(0.07), GOLD);
      cv.ring(X(0.75), Y(0.52), S(0.17), 3, hx("#C0392B"));
      cv.line(X(0.63), Y(0.40), X(0.87), Y(0.64), 3, hx("#C0392B"));
      break;
    }
    case 6: {
      // Nvidia / Senate: dark navy, capitol dome silhouette, green chip.
      cv.rect(x, y, w, h, hx("#0F1E36"));
      cv.rect(X(0.06), Y(0.58), w * 0.5, h * 0.42, hx("#E8E4DA"));
      cv.poly([[X(0.16), Y(0.58)], [X(0.46), Y(0.58)], [X(0.31), Y(0.28)]], hx("#E8E4DA"));
      cv.rect(X(0.295), Y(0.18), w * 0.03, h * 0.12, hx("#E8E4DA"));
      for (let i = 0; i < 5; i++) cv.rect(X(0.10 + i * 0.09), Y(0.68), w * 0.04, h * 0.22, hx("#8A97A8"));
      // chip
      cv.rect(X(0.66), Y(0.30), w * 0.24, h * 0.44, hx("#1E7A4C"));
      cv.rect(X(0.71), Y(0.40), w * 0.14, h * 0.24, hx("#27AE60"));
      for (let i = 0; i < 4; i++) {
        cv.rect(X(0.66), Y(0.34 + i * 0.11), w * 0.05, h * 0.02, GOLD);
        cv.rect(X(0.85), Y(0.34 + i * 0.11), w * 0.05, h * 0.02, GOLD);
        cv.rect(X(0.70 + i * 0.06), Y(0.30), w * 0.02, h * 0.05, GOLD);
        cv.rect(X(0.70 + i * 0.06), Y(0.69), w * 0.02, h * 0.05, GOLD);
      }
      break;
    }
    case 7: {
      // Gaza floods: grey rain sky, tents half-submerged, wave band.
      cv.rect(x, y, w, h, hx("#B9C4CC"));
      for (let i = 0; i < 10; i++) {
        cv.line(X(0.05 + i * 0.10), Y(0.06), X(0.02 + i * 0.10), Y(0.22), 1, hx("#7C8A96"));
      }
      // tents
      cv.tri(X(0.06), Y(0.78), X(0.20), Y(0.78), X(0.13), Y(0.48), hx("#EFE8DC"));
      cv.tri(X(0.24), Y(0.78), X(0.38), Y(0.78), X(0.31), Y(0.52), hx("#D8CDB8"));
      cv.tri(X(0.44), Y(0.78), X(0.58), Y(0.78), X(0.51), Y(0.46), hx("#EFE8DC"));
      cv.tri(X(0.62), Y(0.78), X(0.76), Y(0.78), X(0.69), Y(0.54), hx("#D8CDB8"));
      cv.tri(X(0.80), Y(0.78), X(0.94), Y(0.78), X(0.87), Y(0.50), hx("#EFE8DC"));
      // flood water
      cv.rect(x, Y(0.78), w, h * 0.22, hx("#3E6E8E"));
      cv.line(X(0.04), Y(0.86), X(0.30), Y(0.86), 2, WHITE);
      cv.line(X(0.40), Y(0.92), X(0.66), Y(0.92), 2, WHITE);
      cv.line(X(0.72), Y(0.85), X(0.96), Y(0.85), 2, WHITE);
      break;
    }
    case 8: {
      // Nepal: pale sky, grey-blue mountains with snow caps.
      cv.rect(x, y, w, h, hx("#DCE8F0"));
      cv.poly([[X(0.00), Y(1.0)], [X(0.34), Y(1.0)], [X(0.17), Y(0.22)]], hx("#7C8A96"));
      cv.poly([[X(0.24), Y(1.0)], [X(0.62), Y(1.0)], [X(0.43), Y(0.10)]], hx("#5B6B7A"));
      cv.poly([[X(0.52), Y(1.0)], [X(0.90), Y(1.0)], [X(0.71), Y(0.30)]], hx("#8A97A8"));
      cv.poly([[X(0.13), Y(0.38)], [X(0.21), Y(0.38)], [X(0.17), Y(0.22)]], WHITE);
      cv.poly([[X(0.38), Y(0.30)], [X(0.48), Y(0.30)], [X(0.43), Y(0.10)]], WHITE);
      cv.poly([[X(0.67), Y(0.44)], [X(0.75), Y(0.44)], [X(0.71), Y(0.30)]], WHITE);
      cv.rect(X(0.84), Y(0.12), w * 0.02, h * 0.30, hx("#8A5A24"));
      cv.tri(X(0.85), Y(0.12), X(0.85), Y(0.24), X(0.93), Y(0.18), hx("#C0392B"));
      break;
    }
    case 9: {
      // Kim China visit: teal sky, port crane, green armored train.
      cv.rect(x, y, w, h, hx("#C8DCD8"));
      // crane
      cv.rect(X(0.68), Y(0.20), w * 0.03, h * 0.60, hx("#C96F4A"));
      cv.line(X(0.68), Y(0.22), X(0.95), Y(0.30), 3, hx("#C96F4A"));
      cv.line(X(0.88), Y(0.30), X(0.88), Y(0.44), 2, INK);
      cv.rect(X(0.85), Y(0.44), w * 0.06, h * 0.08, hx("#8A5A24"));
      // train
      cv.rect(X(0.05), Y(0.58), w * 0.58, h * 0.24, hx("#1E5C46"));
      cv.rect(X(0.05), Y(0.58), w * 0.58, h * 0.05, GOLD);
      for (let i = 0; i < 6; i++) cv.rect(X(0.09 + i * 0.09), Y(0.66), w * 0.05, h * 0.10, hx("#BFE3D2"));
      cv.disc(X(0.14), Y(0.86), S(0.045), INK);
      cv.disc(X(0.30), Y(0.86), S(0.045), INK);
      cv.disc(X(0.46), Y(0.86), S(0.045), INK);
      cv.line(x, Y(0.88), x + w, Y(0.88), 2, INK);
      // red flag
      cv.rect(X(0.95), Y(0.55), w * 0.012, h * 0.30, INK);
      cv.rect(X(0.95), Y(0.55), w * 0.05, h * 0.10, hx("#C0392B"));
      break;
    }
    case 10: {
      // DR Congo: ochre ground, green hills, walking figures, tents.
      cv.rect(x, y, w, h, hx("#E8D9B0"));
      cv.poly([[x, Y(0.75)], [X(0.55), Y(0.75)], [X(0.22), Y(0.30)]], hx("#6E8F5A"));
      cv.poly([[X(0.40), Y(0.75)], [x + w, Y(0.75)], [X(0.78), Y(0.38)]], hx("#5A7A48"));
      cv.tri(X(0.62), Y(0.72), X(0.74), Y(0.72), X(0.68), Y(0.52), hx("#EFE8DC"));
      cv.tri(X(0.78), Y(0.72), X(0.90), Y(0.72), X(0.84), Y(0.54), hx("#D8CDB8"));
      // walking figures
      const fig = (fx: number, fy: number, c: RGB): void => {
        cv.disc(X(fx), Y(fy), S(0.035), c);
        cv.line(X(fx), Y(fy + 0.04), X(fx), Y(fy + 0.16), 2, c);
        cv.line(X(fx), Y(fy + 0.16), X(fx - 0.03), Y(fy + 0.26), 2, c);
        cv.line(X(fx), Y(fy + 0.16), X(fx + 0.03), Y(fy + 0.26), 2, c);
      };
      fig(0.16, 0.44, hx("#7A3B2E"));
      fig(0.26, 0.50, hx("#3E5A7A"));
      fig(0.36, 0.46, hx("#7A3B2E"));
      break;
    }
    case 11: {
      // Brazil: green field, yellow diamond, blue globe, white shield check.
      cv.rect(x, y, w, h, hx("#1E7A4C"));
      cv.poly([[X(0.50), Y(0.10)], [X(0.92), Y(0.50)], [X(0.50), Y(0.90)], [X(0.08), Y(0.50)]], GOLD);
      cv.disc(X(0.50), Y(0.50), S(0.20), hx("#1F3A6E"));
      cv.line(X(0.33), Y(0.44), X(0.67), Y(0.56), 2, WHITE);
      // shield with check
      cv.poly([[X(0.74), Y(0.14)], [X(0.94), Y(0.14)], [X(0.94), Y(0.44)], [X(0.84), Y(0.62)], [X(0.74), Y(0.44)]], WHITE);
      cv.line(X(0.78), Y(0.36), X(0.82), Y(0.44), 3, hx("#2E6B4F"));
      cv.line(X(0.82), Y(0.44), X(0.90), Y(0.24), 3, hx("#2E6B4F"));
      break;
    }
    case 12: {
      // Queensland quake: pale sky, house on coast, red seismic wave.
      cv.rect(x, y, w, h, hx("#F3E4C8"));
      cv.disc(X(0.82), Y(0.20), S(0.09), hx("#E8B54D"));
      cv.rect(X(0.10), Y(0.55), w * 0.34, h * 0.30, WHITE);
      cv.poly([[X(0.06), Y(0.55)], [X(0.48), Y(0.55)], [X(0.27), Y(0.32)]], hx("#B03A2E"));
      cv.rect(X(0.24), Y(0.66), w * 0.08, h * 0.19, hx("#5B7FA6"));
      cv.rect(X(0.13), Y(0.60), w * 0.06, h * 0.08, hx("#7FA3C8"));
      cv.rect(X(0.34), Y(0.60), w * 0.06, h * 0.08, hx("#7FA3C8"));
      // seismic wave
      cv.line(X(0.52), Y(0.42), X(0.60), Y(0.42), 2, hx("#C0392B"));
      cv.line(X(0.60), Y(0.42), X(0.64), Y(0.22), 2, hx("#C0392B"));
      cv.line(X(0.64), Y(0.22), X(0.68), Y(0.62), 2, hx("#C0392B"));
      cv.line(X(0.68), Y(0.62), X(0.72), Y(0.30), 2, hx("#C0392B"));
      cv.line(X(0.72), Y(0.30), X(0.78), Y(0.42), 2, hx("#C0392B"));
      cv.line(X(0.78), Y(0.42), X(0.90), Y(0.42), 2, hx("#C0392B"));
      // sea
      cv.rect(x, Y(0.85), w, h * 0.15, hx("#5B8AA8"));
      cv.line(X(0.55), Y(0.90), X(0.75), Y(0.90), 2, WHITE);
      cv.line(X(0.80), Y(0.94), X(0.95), Y(0.94), 2, WHITE);
      break;
    }
    case 13: {
      // Europa Clipper: dark space, Earth, spacecraft, Jupiter.
      cv.rect(x, y, w, h, hx("#0B1526"));
      for (let i = 0; i < 14; i++) {
        const sx = 0.04 + ((i * 37) % 90) / 100;
        const sy = 0.06 + ((i * 53) % 80) / 100;
        cv.disc(X(sx), Y(sy), 1, WHITE);
      }
      // Jupiter top right
      cv.disc(X(0.82), Y(0.22), S(0.11), hx("#C98F5A"));
      cv.line(X(0.72), Y(0.18), X(0.92), Y(0.18), 2, hx("#A86A3C"));
      cv.line(X(0.72), Y(0.26), X(0.92), Y(0.26), 2, hx("#A86A3C"));
      // Earth bottom left
      cv.disc(X(0.18), Y(0.78), S(0.13), hx("#3E7CB1"));
      cv.disc(X(0.14), Y(0.74), S(0.05), hx("#4E9A51"));
      cv.disc(X(0.22), Y(0.82), S(0.04), hx("#4E9A51"));
      // spacecraft: gold panels + silver body + dish
      cv.rect(X(0.44), Y(0.44), w * 0.20, h * 0.10, GOLD);
      cv.rect(X(0.52), Y(0.36), w * 0.10, h * 0.26, hx("#C9CDD3"));
      cv.ring(X(0.72), Y(0.49), S(0.09), 2, WHITE);
      cv.line(X(0.62), Y(0.49), X(0.68), Y(0.49), 2, WHITE);
      cv.line(X(0.44), Y(0.49), X(0.30), Y(0.30), 2, hx("#C9CDD3"));
      break;
    }
  }
}

// ---------------------------------------------------------------- world map
// Simplified continent outlines in [lon, lat]. Flat stylised map, equirect.
const CONTINENTS: [number, number][][] = [
  // North America
  [[-168, 66], [-165, 60], [-158, 58], [-152, 60], [-140, 60], [-135, 58], [-130, 54], [-125, 49], [-124, 42], [-120, 34], [-114, 29], [-110, 24], [-105, 20], [-97, 16], [-94, 17], [-90, 14], [-86, 12], [-83, 9], [-80, 8], [-79, 9], [-82, 12], [-84, 16], [-87, 21], [-90, 21], [-91, 19], [-96, 19], [-97, 26], [-93, 30], [-89, 30], [-84, 30], [-81, 26], [-80, 32], [-76, 35], [-74, 39], [-70, 42], [-68, 45], [-65, 44], [-60, 47], [-55, 52], [-60, 55], [-65, 60], [-68, 58], [-78, 62], [-85, 66], [-92, 66], [-95, 69], [-110, 68], [-125, 70], [-140, 70], [-155, 71], [-165, 68]],
  // Greenland
  [[-58, 64], [-52, 60], [-43, 60], [-40, 64], [-32, 68], [-22, 70], [-20, 74], [-25, 78], [-35, 80], [-55, 80], [-60, 76], [-68, 76], [-58, 70], [-55, 66]],
  // South America
  [[-80, 9], [-77, 4], [-80, -3], [-81, -6], [-77, -12], [-72, -18], [-70, -23], [-70, -30], [-72, -37], [-73, -44], [-74, -50], [-70, -54], [-66, -55], [-68, -50], [-65, -45], [-62, -41], [-58, -35], [-52, -32], [-48, -28], [-41, -23], [-39, -17], [-35, -9], [-35, -6], [-41, -3], [-44, -2], [-50, 0], [-53, 4], [-58, 6], [-62, 9], [-68, 11], [-72, 12], [-77, 8]],
  // Africa
  [[-17, 15], [-17, 21], [-15, 27], [-10, 31], [-6, 34], [-2, 35], [5, 37], [10, 37], [11, 34], [15, 32], [20, 32], [25, 32], [30, 31], [32, 31], [34, 28], [35, 24], [37, 20], [38, 18], [40, 15], [43, 12], [48, 11], [51, 12], [51, 10], [46, 5], [42, 0], [40, -5], [40, -10], [39, -15], [36, -20], [33, -26], [28, -33], [20, -35], [17, -32], [15, -27], [13, -20], [12, -15], [13, -10], [12, -5], [9, -1], [9, 4], [4, 6], [-2, 5], [-8, 5], [-13, 8], [-16, 12]],
  // Eurasia
  [[-10, 36], [-9, 43], [-2, 44], [-1, 46], [-4, 48], [-2, 50], [2, 51], [5, 53], [8, 57], [10, 59], [6, 62], [12, 66], [18, 70], [28, 71], [35, 68], [42, 68], [50, 69], [58, 69], [66, 72], [72, 73], [80, 73], [90, 75], [100, 77], [110, 74], [120, 73], [130, 72], [140, 72], [150, 70], [160, 70], [170, 67], [178, 65], [178, 62], [170, 60], [162, 58], [158, 52], [150, 59], [142, 55], [140, 50], [135, 43], [130, 42], [127, 40], [126, 38], [122, 38], [120, 32], [122, 28], [118, 25], [110, 20], [108, 18], [105, 10], [103, 8], [100, 8], [98, 12], [95, 15], [92, 16], [90, 22], [88, 22], [85, 20], [80, 15], [77, 8], [75, 12], [72, 20], [68, 23], [66, 25], [62, 25], [58, 25], [56, 27], [52, 28], [50, 29], [48, 30], [44, 29], [40, 28], [38, 24], [36, 21], [35, 18], [39, 21], [38, 24], [35, 28], [34, 28], [35, 31], [36, 36], [33, 36], [30, 36], [27, 37], [23, 36], [22, 37], [20, 39], [18, 40], [15, 40], [12, 42], [10, 44], [8, 44], [3, 43], [0, 40], [-2, 37], [-6, 36], [-9, 37], [-10, 36]],
  // UK
  [[-5, 50], [-3, 53], [-5, 56], [-3, 58], [-1, 57], [0, 53], [-1, 51]],
  // Japan
  [[130, 31], [132, 33], [134, 34], [137, 35], [139, 35], [140, 38], [141, 41], [143, 42], [145, 44], [142, 45], [140, 44], [139, 40], [137, 37], [135, 34], [132, 33]],
  // Sumatra
  [[95, 5], [100, 0], [104, -3], [106, -6], [102, -5], [98, -2], [95, 2]],
  // Borneo
  [[109, 1], [113, 4], [117, 2], [119, -2], [116, -4], [110, -3], [108, -1]],
  // New Guinea
  [[131, -1], [136, -2], [141, -3], [146, -6], [150, -9], [146, -8], [141, -6], [136, -4], [132, -3]],
  // Java
  [[105, -6], [110, -7], [114, -8], [112, -7], [108, -7]],
  // Australia
  [[113, -22], [114, -30], [115, -35], [118, -35], [124, -33], [129, -32], [132, -32], [135, -35], [138, -35], [140, -38], [145, -38], [150, -37], [153, -32], [153, -27], [150, -23], [146, -19], [142, -15], [142, -11], [140, -17], [136, -15], [135, -12], [132, -11], [130, -13], [126, -14], [122, -17], [118, -20], [114, -21]],
  // Madagascar
  [[44, -16], [47, -15], [50, -16], [49, -20], [47, -25], [44, -25], [43, -20]],
  // New Zealand
  [[167, -45], [170, -43], [173, -41], [175, -38], [177, -38], [175, -40], [172, -43], [168, -46]],
];

interface Card {
  n: number;
  badge: string;
  headline: string;
  summary: string;
  why: string;
  source: string;
  verdict: string;
  pill: string;
  pillKind: string;
  accent: string;
  lat: number | null;
  lon: number | null;
  pinDx?: number;
  pinDy?: number;
}
interface Brief {
  cat: string;
  text: string;
  source: string;
}
interface NumBox {
  value: string;
  label: string;
}
interface Data {
  day: string;
  topBarLeft: string;
  topBarRight: string;
  ticker: string;
  numbers: NumBox[];
  cards: Card[];
  briefs: Brief[];
  mapNote: string;
  excluded: string;
  footerNote: string[];
}

// ---------------------------------------------------------------- layout
const MX = 8; // page margin
const CW = W - 2 * MX; // content width 1008

function pillColor(kind: string): RGB {
  if (kind === "confirmed") return FOREST;
  if (kind === "official") return NAVY;
  if (kind === "reported") return hx("#8A6D1B");
  return CRIMSON;
}

function drawPill(cv: Canvas, x: number, y: number, text: string, kind: string): number {
  const w = textWidth(text, 1) + 10;
  cv.rrect(x, y, w, 13, 3, pillColor(kind));
  drawText(cv, x + 5, y + 3, text, 1, WHITE, { bold: true });
  return w;
}

function drawCard(cv: Canvas, card: Card, x: number, y: number, w: number, h: number, big: boolean): void {
  cv.rect(x, y, w, h, WHITE);
  cv.frame(x, y, w, h, CARDLINE);
  // number tab, top-left over the illustration
  const sceneH = big ? 72 : 62;
  drawScene(cv, card.n, x + 1, y + 1, w - 2, sceneH);
  cv.rect(x + 1, y + 1, 20, 20, NAVY);
  drawText(cv, x + 11, y + 7, String(card.n), 1, WHITE, { bold: true, align: "center" });
  // pill, top-right over the illustration
  const pillW = textWidth(card.pill, 1) + 10;
  cv.rrect(x + w - pillW - 5, y + 5, pillW, 13, 3, pillColor(card.pillKind));
  drawText(cv, x + w - pillW, y + 8, card.pill, 1, WHITE, { bold: true });
  let cy = y + sceneH + 7;
  // badge
  drawText(cv, x + 7, cy, card.badge, 1, hx(card.accent), { bold: true, tracking: 0 });
  cy += 11;
  // headline, scale 2
  const headLines = wrap(card.headline, w - 14, 2);
  const headMax = big ? 2 : 3;
  const shown = headLines.slice(0, headMax);
  for (const ln of shown) {
    drawText(cv, x + 7, cy, ln, 2, INK, { bold: true });
    cy += 15;
  }
  cy += 3;
  // summary, scale 1
  const sumLines = wrap(card.summary, w - 14, 1);
  for (const ln of sumLines.slice(0, 3)) {
    drawText(cv, x + 7, cy, ln, 1, MUTED);
    cy += 9;
  }
  cy += 3;
  // why it matters
  drawText(cv, x + 7, cy, "WHY IT MATTERS", 1, CRIMSON, { bold: true });
  cy += 10;
  const whyLines = wrap(card.why, w - 14, 1);
  for (const ln of whyLines.slice(0, 2)) {
    drawText(cv, x + 7, cy, ln, 1, INK);
    cy += 9;
  }
  // source + verdict pill, anchored at card bottom
  const sy = y + h - 16;
  drawText(cv, x + 7, sy, card.source, 1, MUTED);
  drawPill(cv, x + w - (textWidth(card.verdict, 1) + 10) - 6, sy - 3, card.verdict, card.pillKind);
}

function drawNumbers(cv: Canvas, numbers: NumBox[], y: number): void {
  drawText(cv, MX, y, "THURSDAY IN NUMBERS", 1, NAVY, { bold: true, tracking: 1 });
  cv.hline(MX, y + 11, CW, RULE);
  const gap = 6;
  const bw = (CW - gap * (numbers.length - 1)) / numbers.length;
  const by = y + 15;
  const bh = 44;
  for (let i = 0; i < numbers.length; i++) {
    const bx = MX + i * (bw + gap);
    cv.rect(bx, by, bw, bh, WHITE);
    cv.frame(bx, by, bw, bh, RULE);
    const nb = numbers[i];
    let scale = 3;
    if (textWidth(nb.value, 3) > bw - 12) scale = 2;
    drawText(cv, bx + bw / 2, by + 3, nb.value, scale, CRIMSON, { bold: true, align: "center" });
    const lab = wrap(nb.label, bw - 10, 1);
    let ly = by + 3 + 7 * scale + 3;
    for (const ln of lab.slice(0, 2)) {
      drawText(cv, bx + bw / 2, ly, ln, 1, INK, { align: "center" });
      ly += 9;
    }
  }
}

function drawMap(cv: Canvas, cards: Card[], x: number, y: number, w: number, h: number, note: string): void {
  // header band
  cv.rect(x, y, w, 18, NAVY);
  drawText(cv, x + 7, y + 5, "THE DAY ON THE MAP", 1, WHITE, { bold: true });
  drawText(cv, x + w - 7, y + 5, "PINS 1-13", 1, WHITE, { bold: true, align: "right" });
  const mapY0 = y + 20;
  const mapH = h - 20 - 12;
  const mapX = (lon: number): number => x + 8 + ((lon + 180) / 360) * (w - 16);
  const mapY = (lat: number): number => mapY0 + ((78 - lat) / 134) * mapH;
  for (const poly of CONTINENTS) {
    const pts: [number, number][] = poly.map(([lo, la]) => [mapX(lo), mapY(la)]);
    cv.poly(pts, LAND);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      cv.line(a[0], a[1], b[0], b[1], 1, LANDLINE);
    }
  }
  // pins
  for (const card of cards) {
    if (card.lat === null || card.lon === null) continue; // pin 2 is global
    let px = mapX(card.lon);
    let py = mapY(card.lat);
    if (card.pinDx) px += card.pinDx;
    if (card.pinDy) py += card.pinDy;
    cv.disc(px, py, 8, CRIMSON);
    cv.ring(px, py, 8, 1, WHITE);
    drawText(cv, px, py - 3, String(card.n), 1, WHITE, { bold: true, align: "center" });
  }
  drawText(cv, x + 7, y + h - 10, note, 1, MUTED);
}

function drawBriefs(cv: Canvas, briefs: Brief[], x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, 18, NAVY);
  drawText(cv, x + 7, y + 5, "ALSO ON THURSDAY 3 DECEMBER", 1, WHITE, { bold: true });
  drawText(cv, x + w - 7, y + 5, "16 MORE STORIES", 1, WHITE, { bold: true, align: "right" });
  const colW = (w - 8) / 2;
  const rowH = (h - 22) / 8;
  for (let i = 0; i < briefs.length; i++) {
    const col = i < 8 ? 0 : 1;
    const row = i % 8;
    const bx = x + col * (colW + 8);
    const by = y + 22 + row * rowH;
    const b = briefs[i];
    const srcW = textWidth(b.source, 1);
    const first = b.cat + "  " + b.text;
    const lines = wrap(first, colW - srcW - 10, 1);
    // category in accent colour: redraw first line as cat + rest
    const catW = textWidth(b.cat, 1);
    drawText(cv, bx, by, b.cat, 1, CRIMSON, { bold: true });
    const rest = lines[0].slice(b.cat.length).trim();
    drawText(cv, bx + catW + 6, by, rest, 1, INK);
    if (lines[1]) drawText(cv, bx, by + 8, lines[1], 1, INK);
    // source tag, right aligned on first line
    drawText(cv, bx + colW, by, b.source, 1, MUTED, { align: "right" });
    if (row < 7) cv.hline(bx, by + rowH - 1, colW, RULE);
  }
}

// ---------------------------------------------------------------- compose
function build(): Canvas {
  const here = dirname(fileURLToPath(import.meta.url));
  const data: Data = JSON.parse(readFileSync(join(here, "stories.json"), "utf8"));
  const cv = new Canvas(PAPER);

  // Top bar
  drawText(cv, MX, 4, data.topBarLeft, 1, NAVY, { bold: true, tracking: 1 });
  drawText(cv, MX + CW, 4, data.topBarRight, 1, INK, { align: "right" });
  cv.hline(MX, 14, CW, INK);

  // Masthead: navy band, huge white date
  cv.rect(MX, 15, CW, 62, NAVY);
  const title = data.day;
  drawText(cv, MX + CW / 2, 27, title, 5, WHITE, { bold: true, align: "center" });
  cv.rect(MX, 77, CW, 2, CRIMSON);

  // Ticker
  drawText(cv, MX + CW / 2, 84, data.ticker, 1, INK, { align: "center" });
  cv.hline(MX, 94, CW, RULE);

  // Numbers
  drawNumbers(cv, data.numbers, 98);

  // Story rows
  const row1Y = 164;
  const rowH = 204;
  const row1Cards = data.cards.slice(0, 3);
  const bigW = (CW - 12) / 3;
  for (let i = 0; i < 3; i++) {
    drawCard(cv, row1Cards[i], MX + i * (bigW + 6), row1Y, bigW, rowH, true);
  }
  const row2Cards = data.cards.slice(3, 8);
  const row3Cards = data.cards.slice(8, 13);
  const smallW = (CW - 24) / 5;
  for (let i = 0; i < 5; i++) {
    drawCard(cv, row2Cards[i], MX + i * (smallW + 6), row1Y + rowH + 6, smallW, rowH, false);
    drawCard(cv, row3Cards[i], MX + i * (smallW + 6), row1Y + 2 * (rowH + 6), smallW, rowH, false);
  }

  // Bottom: map left, briefs right
  const bottomY = row1Y + 3 * rowH + 12 + 6;
  const bottomH = 158;
  const halfW = (CW - 8) / 2;
  drawMap(cv, data.cards, MX, bottomY, halfW, bottomH, data.mapNote);
  drawBriefs(cv, data.briefs, MX + halfW + 8, bottomY, halfW, bottomH);

  // Excluded strip
  const exY = bottomY + bottomH + 6;
  cv.rect(MX, exY, CW, 26, NAVY);
  drawText(cv, MX + CW / 2, exY + 9, data.excluded, 1, WHITE, { align: "center" });

  // Footer note
  let fy = exY + 26 + 10;
  for (const line of data.footerNote) {
    drawText(cv, MX + CW / 2, fy, line, 1, MUTED, { align: "center" });
    fy += 11;
  }
  return cv;
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outDir, { recursive: true });
  const cv = build();
  const png = encodePNG(cv);
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, png);
  const sha = createHash("sha256").update(png).digest("hex");
  console.log(`wrote ${outPath} ${png.length} bytes sha256=${sha}`);
}

main();
