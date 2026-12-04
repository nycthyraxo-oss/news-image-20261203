// The World in One Day — Thursday 3 December 2026
// Deterministic TypeScript program (Node 22, standard library only) that draws
// a 1024x1024 newspaper front page summing up the day's world news in one image.
// Own PNG encoder + own serif stroke font (sentence case, lowercase a-z included).
// No network, no clock, no randomness: the same input always yields byte-identical output.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

// ---------------------------------------------------------------------------
// Canvas + rasterizer (3x supersampling, box-filter downsample)
// ---------------------------------------------------------------------------
const W = 1024, H = 1024, SS = 3;
const SW = W * SS, SH = H * SS;
const buf = new Uint8Array(SW * SH * 3); // RGB, supersampled
// Fill with paper background first.
function fillAll(r: number, g: number, b: number): void {
  for (let i = 0; i < SW * SH; i++) { buf[i * 3] = r; buf[i * 3 + 1] = g; buf[i * 3 + 2] = b; }
}
type RGB = [number, number, number];
// Clip rect in FINAL pixels; all pixel writes respect it (card-level clip guardrail).
let clipX0 = 0, clipY0 = 0, clipX1 = W, clipY1 = H;
function setClip(x0: number, y0: number, x1: number, y1: number): void {
  clipX0 = Math.max(0, Math.floor(x0)); clipY0 = Math.max(0, Math.floor(y0));
  clipX1 = Math.min(W, Math.ceil(x1)); clipY1 = Math.min(H, Math.ceil(y1));
}
function resetClip(): void { clipX0 = 0; clipY0 = 0; clipX1 = W; clipY1 = H; }
// Source-over blend of one supersampled pixel.
function blend(px: number, py: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  if (px < 0 || py < 0 || px >= SW || py >= SH) return;
  const fx = Math.floor(px / SS), fy = Math.floor(py / SS);
  if (fx < clipX0 || fx >= clipX1 || fy < clipY0 || fy >= clipY1) return;
  const i = (py * SW + px) * 3;
  if (a >= 1) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; return; }
  buf[i] = Math.round(buf[i] * (1 - a) + r * a);
  buf[i + 1] = Math.round(buf[i + 1] * (1 - a) + g * a);
  buf[i + 2] = Math.round(buf[i + 2] * (1 - a) + b * a);
}
// Filled rectangle, hard edge at supersampled resolution (downsample smooths it).
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x * SS)), y0 = Math.max(0, Math.round(y * SS));
  const x1 = Math.min(SW, Math.round((x + w) * SS)), y1 = Math.min(SH, Math.round((y + h) * SS));
  const cx0 = Math.max(x0, clipX0 * SS), cy0 = Math.max(y0, clipY0 * SS);
  const cx1 = Math.min(x1, clipX1 * SS), cy1 = Math.min(y1, clipY1 * SS);
  for (let py = cy0; py < cy1; py++) {
    let i = (py * SW + cx0) * 3;
    for (let px = cx0; px < cx1; px++) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; i += 3; }
  }
}
function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor((cx - r) * SS)), x1 = Math.min(SW, Math.ceil((cx + r) * SS));
  const y0 = Math.max(0, Math.floor((cy - r) * SS)), y1 = Math.min(SH, Math.ceil((cy + r) * SS));
  const rr = r * SS;
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const dx = px + 0.5 - cx * SS, dy = py + 0.5 - cy * SS;
    const d = Math.sqrt(dx * dx + dy * dy);
    const a = Math.max(0, Math.min(1, rr + 0.5 - d));
    if (a > 0) blend(px, py, c[0], c[1], c[2], a);
  }
}
function fillPoly(pts: number[][], c: RGB): void {
  // Even-odd point-in-polygon fill over the bounding box (final px -> SS px).
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [x, y] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const x0 = Math.max(0, Math.floor(minX * SS)), x1 = Math.min(SW, Math.ceil(maxX * SS));
  const y0 = Math.max(0, Math.floor(minY * SS)), y1 = Math.min(SH, Math.ceil(maxY * SS));
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const fx = (px + 0.5) / SS, fy = (py + 0.5) / SS;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (((yi > fy) !== (yj > fy)) && (fx < ((xj - xi) * (fy - yi)) / (yj - yi) + xi)) inside = !inside;
    }
    if (inside) blend(px, py, c[0], c[1], c[2], 1);
  }
}
// Anti-aliased thick line: distance-field alpha, round caps.
function strokeLine(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB): void {
  const r = (w * SS) / 2;
  const minX = Math.floor(Math.min(x1, x2) * SS - r - 1), maxX = Math.ceil(Math.max(x1, x2) * SS + r + 1);
  const minY = Math.floor(Math.min(y1, y2) * SS - r - 1), maxY = Math.ceil(Math.max(y1, y2) * SS + r + 1);
  const ax = x1 * SS, ay = y1 * SS, bx = x2 * SS, by = y2 * SS;
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  for (let py = Math.max(0, minY); py < Math.min(SH, maxY); py++) {
    for (let px = Math.max(0, minX); px < Math.min(SW, maxX); px++) {
      const cx = px + 0.5, cy = py + 0.5;
      let t = len2 === 0 ? 0 : ((cx - ax) * dx + (cy - ay) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const qx = ax + t * dx, qy = ay + t * dy;
      const d = Math.sqrt((cx - qx) * (cx - qx) + (cy - qy) * (cy - qy));
      const a = Math.max(0, Math.min(1, r + 0.5 - d));
      if (a > 0) blend(px, py, c[0], c[1], c[2], a);
    }
  }
}
function strokePolyline(pts: number[][], w: number, c: RGB): void {
  for (let i = 0; i + 1 < pts.length; i++) strokeLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, c);
}
// Ring (circle outline) via distance field.
function strokeCircle(cx: number, cy: number, r: number, w: number, c: RGB): void {
  const rad = r * SS, half = (w * SS) / 2;
  const x0 = Math.max(0, Math.floor((cx - r - w) * SS)), x1 = Math.min(SW, Math.ceil((cx + r + w) * SS));
  const y0 = Math.max(0, Math.floor((cy - r - w) * SS)), y1 = Math.min(SH, Math.ceil((cy + r + w) * SS));
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const dx = px + 0.5 - cx * SS, dy = py + 0.5 - cy * SS;
    const d = Math.abs(Math.sqrt(dx * dx + dy * dy) - rad);
    const a = Math.max(0, Math.min(1, half + 0.5 - d));
    if (a > 0) blend(px, py, c[0], c[1], c[2], a);
  }
}

// ---------------------------------------------------------------------------
// PNG encoder (filter 0, zlib deflate) — deterministic
// ---------------------------------------------------------------------------
function crc32(data: Buffer): number {
  let table = (crc32 as unknown as { t?: Int32Array }).t;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { t?: Int32Array }).t = table;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(rgb: Buffer, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    rgb.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0)),
  ]);
}
function downsample(): Buffer {
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const i = ((y * SS + dy) * SW + (x * SS + dx)) * 3;
      r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
    }
    const n = SS * SS, o = (y * W + x) * 3;
    out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------
const PAPER: RGB = [250, 248, 245];
const INK: RGB = [17, 24, 39];
const BODY: RGB = [55, 65, 81];
const NAVY: RGB = [15, 30, 54];
const RED: RGB = [178, 34, 34];
const DARKRED: RGB = [139, 0, 0];
const AMBER: RGB = [180, 120, 20];
const GREEN: RGB = [34, 120, 60];
const BLUE: RGB = [30, 90, 160];
const SKY: RGB = [220, 233, 242];
const CREAM: RGB = [242, 227, 200];
const LINE: RGB = [209, 213, 219];
const WHITE: RGB = [255, 255, 255];
const GOLD: RGB = [212, 175, 55];

// ---------------------------------------------------------------------------
// Serif stroke font — glyphs as polylines on a 100-unit em.
// y is UP from the baseline: cap height 72, x-height 48, ascender 70,
// descender -24. `a` is the advance width in the same units.
// Serif ticks are baked into stem ends. Draw and measure use the SAME
// advance function, so wrapped text is exactly as wide as drawn.
// ---------------------------------------------------------------------------
function P(s: string): number[][] {
  return s.trim().split(/\s+/).map((t) => { const [x, y] = t.split(",").map(Number); return [x, y]; });
}
type Glyph = { a: number; b?: number; p: number[][][] };
const GLYPHS: Record<string, Glyph> = {
  // ---- Uppercase (serif) ----
  A: { a: 98, p: [P("6,0 46,72"), P("86,0 46,72"), P("24,26 68,26"), P("0,0 12,0"), P("80,0 92,0")] },
  B: { a: 72, p: [P("8,0 8,72"), P("8,72 54,72 64,64 64,54 54,46 8,46"), P("8,46 56,46 66,38 66,26 56,18 54,10 40,0 8,0"), P("2,72 14,72"), P("2,0 14,0")] },
  C: { a: 82, p: [P("76,58 60,72 32,72 14,58 8,36 12,14 30,0 58,0 76,12")] },
  D: { a: 86, p: [P("8,0 8,72"), P("8,72 52,72 74,58 80,36 74,14 52,0 8,0"), P("2,72 14,72"), P("2,0 14,0")] },
  E: { a: 82, p: [P("76,72 8,72 8,0 76,0"), P("8,36 58,36"), P("2,72 14,72"), P("2,0 14,0")] },
  F: { a: 82, p: [P("8,0 8,72 76,72"), P("8,38 60,38"), P("2,72 14,72")] },
  G: { a: 82, p: [P("74,58 58,72 30,72 12,58 8,36 12,14 30,0 58,0 76,12 76,32"), P("52,32 76,32")] },
  H: { a: 98, p: [P("8,0 8,72"), P("86,0 86,72"), P("8,36 86,36"), P("2,0 14,0"), P("80,0 92,0"), P("2,72 14,72"), P("80,72 92,72")] },
  I: { a: 70, p: [P("46,0 46,72"), P("28,72 64,72"), P("28,0 64,0")] },
  J: { a: 78, p: [P("64,72 64,14 54,2 36,2 26,12"), P("56,72 72,72")] },
  K: { a: 90, p: [P("8,0 8,72"), P("84,72 10,34"), P("30,26 84,0"), P("2,0 14,0"), P("2,72 14,72")] },
  L: { a: 80, p: [P("8,72 8,0 74,0"), P("2,72 14,72"), P("2,0 14,0")] },
  M: { a: 98, p: [P("6,0 6,72 46,26 86,72 86,0"), P("0,0 12,0"), P("80,0 92,0"), P("0,72 12,72"), P("80,72 92,72")] },
  N: { a: 96, p: [P("8,0 8,72 84,0 84,72"), P("2,0 14,0"), P("78,0 90,0"), P("2,72 14,72"), P("78,72 90,72")] },
  O: { a: 84, p: [P("38,72 56,72 72,60 78,36 72,12 56,0 38,0 22,12 16,36 22,60 38,72")] },
  P: { a: 76, p: [P("8,0 8,72 56,72 70,60 70,46 56,36 8,36"), P("2,72 14,72"), P("2,0 14,0")] },
  Q: { a: 92, p: [P("38,72 56,72 72,60 78,36 72,12 56,0 38,0 22,12 16,36 22,60 38,72"), P("66,14 86,0")] },
  R: { a: 90, p: [P("8,0 8,72 56,72 70,60 70,46 56,36 8,36"), P("40,36 84,0"), P("2,72 14,72"), P("2,0 14,0")] },
  S: { a: 82, p: [P("74,56 58,72 32,72 16,58 14,46 30,36 60,36 76,26 76,14 60,0 34,0 18,12")] },
  T: { a: 98, p: [P("6,72 86,72"), P("46,72 46,0"), P("0,72 12,72"), P("80,72 92,72"), P("40,0 52,0")] },
  U: { a: 96, p: [P("8,72 8,16 24,0 68,0 84,16 84,72"), P("2,72 14,72"), P("78,72 90,72")] },
  V: { a: 98, p: [P("6,72 46,0 86,72"), P("0,72 12,72"), P("80,72 92,72")] },
  W: { a: 100, p: [P("4,72 20,0 46,30 72,0 88,72"), P("0,72 10,72"), P("82,72 94,72")] },
  X: { a: 90, p: [P("8,72 84,0"), P("84,72 8,0")] },
  Y: { a: 98, p: [P("6,72 46,28 86,72"), P("46,28 46,0"), P("0,72 12,72"), P("80,72 92,72"), P("40,0 52,0")] },
  Z: { a: 96, p: [P("8,72 84,72 8,0 84,0"), P("2,72 14,72"), P("2,0 14,0"), P("78,0 90,0")] },
  // ---- Lowercase (serif ticks on stems, x-height 48) ----
  a: { a: 74, p: [P("68,48 68,0"), P("28,48 48,48 64,40 68,24 64,8 48,0 28,0 12,8 8,24 12,40 28,48")] },
  b: { a: 60, p: [P("10,70 10,0"), P("10,48 28,48 48,42 54,24 48,8 28,0 10,0"), P("4,70 16,70"), P("4,0 16,0")] },
  c: { a: 72, p: [P("66,38 50,48 28,48 12,38 8,24 12,10 28,0 50,0 66,10")] },
  d: { a: 68, p: [P("56,70 56,0"), P("56,48 38,48 20,40 14,24 20,8 38,0 56,0"), P("50,70 62,70"), P("50,0 62,0")] },
  e: { a: 68, p: [P("62,18 50,0 28,0 12,12 8,26 12,40 28,48 50,48 62,38 62,26 10,26")] },
  f: { a: 70, p: [P("56,70 56,0"), P("56,70 42,62 38,50"), P("32,38 64,38"), P("50,0 62,0")] },
  g: { a: 74, p: [P("28,48 48,48 64,40 68,24 64,8 48,0 28,0 12,8 8,24 12,40 28,48"), P("68,48 68,-14 54,-24 34,-24 24,-14")] },
  h: { a: 58, p: [P("10,70 10,0"), P("10,48 28,48 46,42 52,28 52,0"), P("4,70 16,70"), P("4,0 16,0")] },
  i: { a: 26, p: [P("13,48 13,0"), P("13,70 13,60"), P("7,0 19,0")] },
  j: { a: 30, p: [P("20,48 20,-12 12,-22 2,-20"), P("20,70 20,60")] },
  k: { a: 58, p: [P("10,70 10,0"), P("52,48 12,22"), P("28,14 52,0"), P("4,70 16,70"), P("4,0 16,0")] },
  l: { a: 26, p: [P("13,70 13,0"), P("7,70 19,70"), P("7,0 19,0")] },
  m: { a: 86, p: [P("8,48 8,0"), P("8,48 24,48 40,42 44,28 44,0"), P("44,48 60,48 76,42 80,28 80,0"), P("2,48 14,48"), P("2,0 14,0")] },
  n: { a: 58, p: [P("8,48 8,0"), P("8,48 28,48 48,42 52,28 52,0"), P("2,48 14,48"), P("2,0 14,0")] },
  "ñ": { a: 58, p: [P("8,48 8,0"), P("8,48 28,48 48,42 52,28 52,0"), P("2,48 14,48"), P("2,0 14,0"), P("12,60 22,66 32,60 42,66")] },
  o: { a: 60, p: [P("20,48 36,48 50,40 54,24 50,8 36,0 20,0 8,8 4,24 8,40 20,48")] },
  p: { a: 60, p: [P("10,48 10,-24"), P("10,48 28,48 48,42 54,24 48,8 28,0 10,0"), P("4,48 16,48")] },
  q: { a: 68, p: [P("56,48 56,-24"), P("56,48 38,48 20,40 14,24 20,8 38,0 56,0"), P("50,48 62,48")] },
  r: { a: 52, p: [P("10,48 10,0"), P("10,48 26,48 40,44 46,36"), P("4,48 16,48"), P("4,0 16,0")] },
  s: { a: 68, p: [P("60,40 46,48 26,48 12,40 10,32 24,24 48,24 62,16 62,8 46,0 28,0 14,8")] },
  t: { a: 68, p: [P("46,70 46,0"), P("30,38 62,38"), P("46,0 60,0")] },
  u: { a: 62, p: [P("8,48 8,12 20,0 44,0 56,12 56,48")] },
  v: { a: 52, p: [P("6,48 26,0 46,48")] },
  w: { a: 78, p: [P("4,48 16,0 30,26 44,0 58,48")] },
  x: { a: 54, p: [P("8,48 48,0"), P("48,48 8,0")] },
  y: { a: 52, p: [P("6,48 26,2 46,48"), P("26,2 26,-14 16,-24")] },
  z: { a: 54, p: [P("8,48 48,48 8,0 48,0")] },
  // ---- Digits (cap height 72) ----
  // "9" is circle on TOP, stem down to the baseline — v3 drew it flipped.
  "0": { a: 64, p: [P("22,72 40,72 54,60 58,36 54,12 40,0 22,0 8,12 4,36 8,60 22,72")] },
  "1": { a: 56, p: [P("16,58 38,72 38,0"), P("24,0 50,0")] },
  "2": { a: 78, p: [P("16,56 28,72 52,72 66,58 66,44 22,8 16,0 72,0")] },
  "3": { a: 72, p: [P("16,60 30,72 54,72 66,60 66,48 54,38 36,36"), P("54,36 66,26 66,12 54,0 30,0 16,12")] },
  "4": { a: 68, p: [P("52,72 14,12 62,12"), P("52,72 52,0")] },
  "5": { a: 72, p: [P("66,72 16,72 16,40 52,40 64,30 64,14 52,0 28,0 16,10")] },
  "6": { a: 72, p: [P("66,60 52,72 28,72 12,58 8,36 12,14 28,0 52,0 66,12 66,28 54,38 32,38 18,28")] },
  "7": { a: 76, p: [P("12,72 70,72 36,0")] },
  "8": { a: 60, p: [P("22,72 40,72 52,62 54,50 46,38 34,38 22,48 20,60 22,72"), P("20,38 34,38 48,30 54,18 50,6 38,0 22,0 10,8 8,20 12,32 20,38")] },
  "9": { a: 66, p: [P("24,72 42,72 56,62 60,48 54,38 38,38 24,46 20,60 24,72"), P("60,66 60,0")] },
  // ---- Punctuation ----
  " ": { a: 30, p: [] },
  ".": { a: 26, p: [P("8,4 18,4")] },
  ",": { a: 26, p: [P("8,6 18,6"), P("16,6 10,-10")] },
  ":": { a: 26, p: [P("8,34 18,34"), P("8,4 18,4")] },
  ";": { a: 26, p: [P("8,34 18,34"), P("16,6 10,-10")] },
  "'": { a: 26, p: [P("14,70 10,58")] },
  "\u2019": { a: 26, p: [P("14,70 10,58")] },
  '"': { a: 44, p: [P("12,70 8,58"), P("30,70 26,58")] },
  "-": { a: 40, p: [P("6,36 34,36")] },
  "\u2013": { a: 46, p: [P("4,36 40,36")] },
  "\u2014": { a: 60, p: [P("2,36 54,36")] },
  "(": { a: 34, p: [P("26,72 14,36 26,0")] },
  ")": { a: 34, p: [P("8,72 20,36 8,0")] },
  "%": { a: 80, p: [P("16,72 28,72 34,64 34,56 28,48 16,48 10,56 10,64 16,72"), P("64,24 52,24 46,16 46,8 52,0 64,0 70,8 70,16 64,24"), P("70,72 10,0")] },
  "+": { a: 52, p: [P("26,12 26,60"), P("6,36 46,36")] },
  "/": { a: 40, p: [P("30,72 10,0")] },
  "&": { a: 66, p: [P("52,54 40,62 26,62 14,52 14,40 26,32 44,32 58,22 58,10 46,0 28,0 14,10"), P("26,32 44,48 52,62")] },
  "$": { a: 62, p: [P("52,56 40,68 22,68 10,58 10,46 24,38 44,38 56,30 56,18 44,8 24,8 12,16"), P("34,74 34,-6")] },
  "#": { a: 68, p: [P("22,72 18,0"), P("46,72 42,0"), P("8,48 60,48"), P("10,20 62,20")] },
  "?": { a: 62, p: [P("18,54 28,68 46,68 56,56 56,44 42,34 36,28 36,20"), P("32,6 42,6")] },
  "!": { a: 30, p: [P("15,72 15,20"), P("11,4 19,4")] },
  "\u2022": { a: 30, p: [P("8,36 15,36 20,41 20,48 15,53 8,53 3,48 3,41 8,36")] },
  "\u00b0": { a: 30, p: [P("10,66 18,66 22,70 22,76 18,80 10,80 6,76 6,70 10,66")] },
  "\u2192": { a: 56, p: [P("4,36 48,36"), P("36,26 50,36 36,46")] },
  "\u00b7": { a: 26, p: [P("8,40 18,40")] },
  "~": { a: 52, p: [P("6,32 16,42 26,32 36,42 46,32")] },
};
// Left-bearing normalization (v5 fix, verified from the render): shift every
// glyph so its ink starts at the cursor and set the advance to ink width + 12.
// Without this, glyphs whose ink sits right of the advance origin ("t" at
// x=30, "f" at x=32) read detached from the preceding letter ("hea t",
// "s trikes"). Computed from each glyph's own polygons at load time.
for (const g of Object.values(GLYPHS)) {
  if (g.p.length === 0) { g.b = 0; continue; } // space: no ink
  let minX = 1e9, maxX = -1e9;
  for (const line of g.p) for (const [x] of line) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  g.b = minX;
  g.a = maxX - minX + 12;
}
const warnings: string[] = [];
// Advance of one character at cap-height `size`, in final pixels.
// Identical for draw and measure — the v3 overflow bug was measuring something
// different from what was drawn. No case transform anywhere: text is drawn
// exactly as authored (sentence case), so measure and draw always agree.
// v5: every advance is the ink width + 12 units (left-bearing normalized,
// computed from each glyph's own polygons at load time), plus weight * 0.52
// per character so measured width matches drawn width including stroke weight.
// The earlier max(x)+6 rule left "t"/"f" detached ("hea t"); the bearing
// normalization fixes that while keeping a uniform gap and no overlaps.
function glyphAdvance(ch: string, size: number, weight: number): number {
  const g = GLYPHS[ch];
  if (!g) { if (!warnings.includes("missing glyph: " + ch)) warnings.push("missing glyph: " + ch); return size * 0.5; }
  return (g.a * size) / 72 + weight * 0.52;
}
function measure(text: string, size: number, tracking = 0, weight = 1.0): number {
  let w = 0;
  for (let i = 0; i < text.length; i++) { w += glyphAdvance(text[i], size, weight); if (i < text.length - 1) w += tracking; }
  return w;
}
function drawGlyph(ch: string, x: number, baselineY: number, size: number, c: RGB, weight: number): void {
  const g = GLYPHS[ch];
  if (!g) return;
  const s = size / 72; // units -> px (size is cap height in px)
  const b = g.b || 0; // left bearing: ink starts at the cursor, not at x+b
  const drawLine = (line: number[][]): void => {
    const pts = line.map(([gx, gy]) => [x + (gx - b) * s, baselineY - gy * s]);
    strokePolyline(pts, weight, c);
    // Double-stem bolding: a second pass offset by weight*0.15 px makes bold
    // strokes read solid instead of hollow wireframe.
    if (weight >= 1.8) strokePolyline(pts.map(([px, py]) => [px + weight * 0.15, py]), weight, c);
  };
  // i and j: the dot is polyline 1 (a short vertical segment). Draw it as a
  // filled circle so it stays a dot at every size instead of a dash.
  if ((ch === "i" || ch === "j") && g.p.length > 1) {
    const dot = g.p[1];
    const dcx = x + ((dot[0][0] + dot[dot.length - 1][0]) / 2 - b) * s;
    const dcy = baselineY - ((dot[0][1] + dot[dot.length - 1][1]) / 2) * s;
    fillCircle(dcx, dcy, Math.max(5 * s, weight * 0.5), c);
    g.p.forEach((line, idx) => { if (idx !== 1) drawLine(line); });
    return;
  }
  for (const line of g.p) drawLine(line);
}
// Draw left-aligned text at (x, baselineY). Returns the x after the last glyph.
function drawText(x: number, baselineY: number, text: string, size: number, c: RGB, weight: number, tracking = 0): number {
  let cx = x;
  for (let i = 0; i < text.length; i++) {
    drawGlyph(text[i], cx, baselineY, size, c, weight);
    cx += glyphAdvance(text[i], size, weight) + (i < text.length - 1 ? tracking : 0);
  }
  return cx;
}
function drawTextC(cx: number, baselineY: number, text: string, size: number, c: RGB, weight: number, tracking = 0): number {
  const w = measure(text, size, tracking, weight);
  return drawText(cx - w / 2, baselineY, text, size, c, weight, tracking);
}
// Greedy word wrap by PIXEL width; at most maxLines lines; overflow truncated
// with "..." so text can never spill out of its card.
function wrapText(text: string, maxW: number, size: number, maxLines: number, tracking = 0, weight = 1.0): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const cand = cur ? cur + " " + word : word;
    if (measure(cand, size, tracking, weight) <= maxW || cur === "") { cur = cand; continue; }
    lines.push(cur);
    if (lines.length >= maxLines) { cur = ""; break; }
    cur = word;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  // If words remain or the last line still overflows, trim it with "...".
  const used = lines.join(" ").split(/\s+/).filter((w) => w.length > 0).length;
  if (used < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && measure(last + "...", size, tracking, weight) > maxW) last = last.slice(0, -1).trimEnd();
    lines[lines.length - 1] = last + "...";
    warnings.push(`truncated: "${text}"`);
  }
  return lines;
}
// Draw a wrapped block of exactly `maxLines` slots (short blocks leave blanks,
// keeping WHY IT MATTERS / source baselines aligned across a row).
function drawBlock(x: number, yTop: number, text: string, size: number, c: RGB, weight: number, maxW: number, maxLines: number, leading: number, tracking = 0): void {
  const lines = wrapText(text, maxW, size, maxLines, tracking, weight);
  for (let i = 0; i < lines.length; i++) drawText(x, yTop + (i + 1) * size * 0.72 + i * (leading - size * 0.72), lines[i], size, c, weight, tracking);
}
// Auto-shrink centred text to fit maxW (numbers strip).
function drawTextFit(cx: number, baselineY: number, text: string, size: number, maxW: number, c: RGB, weight: number): void {
  let s = size, w = weight;
  const m = measure(text, size, 0, weight);
  if (m > maxW) { const k = maxW / m; s = size * k; w = Math.max(0.7, weight * k); }
  drawTextC(cx, baselineY, text, s, c, w, 0);
}

// ---------------------------------------------------------------------------
// Scenes — flat editorial vector art, one per card (x, y, w, h in final px)
// ---------------------------------------------------------------------------
function roundRect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
  fillRect(x + r, y, w - 2 * r, h, c);
  fillRect(x, y + r, w, h - 2 * r, c);
  fillCircle(x + r, y + r, r, c); fillCircle(x + w - r, y + r, r, c);
  fillCircle(x + r, y + h - r, r, c); fillCircle(x + w - r, y + h - r, r, c);
}
function pill(x: number, y: number, text: string, size: number, bg: RGB, fg: RGB): void {
  const w = measure(text, size, 0.4, 1.0) + 12;
  roundRect(x - w, y, w, size + 7, 4, bg);
  drawText(x - w + 6, y + size + 1, text, size, fg, 1.0, 0.4);
}
function badge(cx: number, cy: number, n: number): void {
  fillCircle(cx, cy, 9, RED);
  strokeCircle(cx, cy, 9, 1, WHITE);
  drawTextC(cx, cy + 3, String(n), 9, WHITE, 1.2, 0);
}
function sceneKyiv(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [214, 226, 235]); // pale sky
  fillRect(x, y + h * 0.62, w, h * 0.38, [120, 128, 138]); // street
  // mall block
  fillRect(x + w * 0.08, y + h * 0.30, w * 0.84, h * 0.36, [240, 240, 238]);
  fillRect(x + w * 0.08, y + h * 0.30, w * 0.84, h * 0.07, [90, 120, 160]);
  for (let i = 0; i < 7; i++) fillRect(x + w * (0.12 + i * 0.115), y + h * 0.42, w * 0.075, h * 0.16, [140, 175, 205]);
  // roof hole + flame
  fillPoly([[x + w * 0.55, y + h * 0.30], [x + w * 0.62, y + h * 0.30], [x + w * 0.60, y + h * 0.38], [x + w * 0.56, y + h * 0.38]], [40, 40, 40]);
  fillPoly([[x + w * 0.56, y + h * 0.32], [x + w * 0.585, y + h * 0.14], [x + w * 0.61, y + h * 0.32]], [255, 140, 0]);
  fillPoly([[x + w * 0.575, y + h * 0.32], [x + w * 0.59, y + h * 0.20], [x + w * 0.60, y + h * 0.32]], [255, 210, 0]);
  // smoke plume
  fillCircle(x + w * 0.66, y + h * 0.16, 7, [90, 90, 95]); fillCircle(x + w * 0.72, y + h * 0.08, 9, [110, 110, 115]); fillCircle(x + w * 0.79, y + h * 0.03, 7, [130, 130, 135]);
  // fire engine
  fillRect(x + w * 0.06, y + h * 0.72, w * 0.22, h * 0.14, [200, 30, 30]);
  fillRect(x + w * 0.26, y + h * 0.68, w * 0.10, h * 0.18, [200, 30, 30]);
  fillRect(x + w * 0.27, y + h * 0.70, w * 0.07, h * 0.07, [180, 220, 240]);
  fillCircle(x + w * 0.11, y + h * 0.88, 4, [30, 30, 30]); fillCircle(x + w * 0.30, y + h * 0.88, 4, [30, 30, 30]);
  // debris
  fillRect(x + w * 0.55, y + h * 0.70, 6, 3, [70, 70, 70]); fillRect(x + w * 0.68, y + h * 0.76, 8, 3, [90, 90, 90]); fillRect(x + w * 0.82, y + h * 0.68, 5, 3, [60, 60, 60]);
}
function sceneClimate(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, NAVY);
  const n = 12, bw = (w * 0.82) / n;
  for (let i = 0; i < n; i++) {
    const bh = h * (0.18 + 0.55 * (i / (n - 1)));
    const r = Math.round(240 - i * 8), g = Math.round(190 - i * 10), b = Math.round(60 + i * 4);
    fillRect(x + w * 0.05 + i * bw, y + h * 0.88 - bh, bw * 0.8, bh, [r, g, b]);
  }
  // dashed 2C line
  for (let dx = 0; dx < w * 0.9; dx += 10) strokeLine(x + w * 0.05 + dx, y + h * 0.22, x + w * 0.05 + dx + 6, y + h * 0.22, 1.5, [255, 220, 120]);
  drawText(x + w * 0.06, y + h * 0.18, "2\u00b0C LINE", 7, [255, 220, 120], 1.0, 0.3);
  // thermometer
  fillRect(x + w * 0.90, y + h * 0.20, 6, h * 0.55, WHITE);
  fillRect(x + w * 0.90, y + h * 0.55, 6, h * 0.20, [230, 40, 40]);
  fillCircle(x + w * 0.90 + 3, y + h * 0.78, 7, [230, 40, 40]);
  strokeCircle(x + w * 0.90 + 3, y + h * 0.78, 7, 1.5, WHITE);
  drawText(x + w * 0.06, y + h * 0.97, "2015", 7, [200, 210, 225], 0.8, 0.3);
  drawText(x + w * 0.42, y + h * 0.97, "2021", 7, [200, 210, 225], 0.8, 0.3);
  drawText(x + w * 0.76, y + h * 0.97, "2026", 7, [200, 210, 225], 0.8, 0.3);
}
function sceneIndia(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [238, 228, 205]);
  // parliament dome + columns
  fillRect(x + w * 0.06, y + h * 0.62, w * 0.42, h * 0.30, [210, 180, 140]);
  fillPoly([[x + w * 0.10, y + h * 0.62], [x + w * 0.27, y + h * 0.34], [x + w * 0.44, y + h * 0.62]], [190, 155, 110]);
  fillCircle(x + w * 0.27, y + h * 0.34, 4, [190, 155, 110]);
  for (let i = 0; i < 4; i++) fillRect(x + w * (0.10 + i * 0.10), y + h * 0.66, 3, h * 0.24, [240, 220, 190]);
  // flag
  strokeLine(x + w * 0.27, y + h * 0.34, x + w * 0.27, y + h * 0.16, 1.5, [60, 60, 60]);
  fillRect(x + w * 0.27, y + h * 0.16, 14, 4, [255, 140, 40]); fillRect(x + w * 0.27, y + h * 0.20, 14, 4, WHITE); fillRect(x + w * 0.27, y + h * 0.24, 14, 4, [20, 140, 60]);
  // seat semicircle: rows of coloured dots
  const cols: RGB[] = [[255, 140, 40], [20, 140, 60], [30, 90, 160], [200, 40, 40], [120, 120, 120], [200, 160, 40]];
  const cx = x + w * 0.72, cy = y + h * 0.78;
  for (let row = 0; row < 4; row++) {
    const r = 14 + row * 11, cnt = 5 + row * 3;
    for (let i = 0; i < cnt; i++) {
      const a = Math.PI + (Math.PI * i) / (cnt - 1);
      fillCircle(cx + r * Math.cos(a), cy + r * Math.sin(a) * 0.9, 3.2, cols[(i + row) % cols.length]);
    }
  }
}
function sceneJobless(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [232, 240, 232]);
  const n = 8, bw = (w * 0.86) / n;
  for (let i = 0; i < n; i++) {
    const bh = h * (0.62 - 0.45 * (i / (n - 1)));
    fillRect(x + w * 0.05 + i * bw, y + h * 0.82 - bh, bw * 0.72, bh, [34, 120, 60]);
  }
  strokeLine(x + w * 0.06, y + h * 0.22, x + w * 0.92, y + h * 0.55, 2, RED);
  fillPoly([[x + w * 0.92, y + h * 0.55], [x + w * 0.86, y + h * 0.50], [x + w * 0.86, y + h * 0.58]], RED);
  // factory
  fillRect(x + w * 0.62, y + h * 0.62, w * 0.30, h * 0.20, [80, 80, 85]);
  fillRect(x + w * 0.66, y + h * 0.48, 4, h * 0.16, [80, 80, 85]); fillRect(x + w * 0.74, y + h * 0.42, 4, h * 0.22, [80, 80, 85]);
  fillRect(x + w * 0.66, y + h * 0.66, 6, 5, [255, 220, 120]); fillRect(x + w * 0.78, y + h * 0.66, 6, 5, [255, 220, 120]);
}
function sceneEU(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [20, 50, 120]);
  const cx = x + w * 0.30, cy = y + h * 0.52, r = h * 0.30;
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12 - Math.PI / 2;
    fillCircle(cx + r * Math.cos(a), cy + r * Math.sin(a), 3.5, GOLD);
  }
  // passport
  fillRect(x + w * 0.62, y + h * 0.30, w * 0.24, h * 0.44, [150, 20, 30]);
  strokeCircle(x + w * 0.74, y + h * 0.48, 7, 1.5, GOLD);
  drawText(x + w * 0.65, y + h * 0.40, "EU", 8, GOLD, 1.2, 0.5);
  // no-entry stamp
  strokeCircle(x + w * 0.80, y + h * 0.78, 9, 3, RED);
  strokeLine(x + w * 0.80 - 7, y + h * 0.78 - 4, x + w * 0.80 + 7, y + h * 0.78 + 4, 3, RED);
}
function sceneNvidia(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [12, 40, 28]);
  // senate columns left
  for (let i = 0; i < 3; i++) { fillRect(x + w * (0.06 + i * 0.13), y + h * 0.30, w * 0.08, h * 0.55, [230, 225, 210]); fillRect(x + w * (0.04 + i * 0.13), y + h * 0.26, w * 0.12, h * 0.06, [230, 225, 210]); }
  fillRect(x + w * 0.04, y + h * 0.22, w * 0.40, h * 0.06, [230, 225, 210]);
  // chip
  fillRect(x + w * 0.58, y + h * 0.30, w * 0.30, h * 0.44, [20, 140, 70]);
  strokeCircle(x + w * 0.73, y + h * 0.52, 9, 1.5, WHITE);
  for (let i = 0; i < 4; i++) { strokeLine(x + w * 0.58, y + h * (0.36 + i * 0.10), x + w * 0.52, y + h * (0.36 + i * 0.10), 1.5, [120, 200, 150]); strokeLine(x + w * 0.88, y + h * (0.36 + i * 0.10), x + w * 0.94, y + h * (0.36 + i * 0.10), 1.5, [120, 200, 150]); }
  drawText(x + w * 0.66, y + h * 0.56, "AI", 11, WHITE, 1.4, 0.5);
  // circuit traces
  strokeLine(x + w * 0.52, y + h * 0.80, x + w * 0.94, y + h * 0.80, 1.5, [120, 200, 150]);
  strokeLine(x + w * 0.60, y + h * 0.80, x + w * 0.60, y + h * 0.92, 1.5, [120, 200, 150]);
  strokeLine(x + w * 0.86, y + h * 0.80, x + w * 0.86, y + h * 0.92, 1.5, [120, 200, 150]);
}
function sceneGaza(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [200, 210, 220]);
  // rain
  for (let i = 0; i < 14; i++) strokeLine(x + w * (0.04 + i * 0.07), y + h * 0.06, x + w * (0.02 + i * 0.07), y + h * 0.16, 1, [140, 170, 200]);
  // tents
  for (let i = 0; i < 3; i++) {
    const tx = x + w * (0.08 + i * 0.30);
    fillPoly([[tx, y + h * 0.62], [tx + w * 0.11, y + h * 0.36], [tx + w * 0.22, y + h * 0.62]], [240, 230, 210]);
    fillPoly([[tx + w * 0.11, y + h * 0.36], [tx + w * 0.16, y + h * 0.62], [tx + w * 0.22, y + h * 0.62]], [210, 195, 170]);
  }
  // flood water
  fillRect(x, y + h * 0.66, w, h * 0.34, [70, 130, 180]);
  strokeLine(x + w * 0.06, y + h * 0.74, x + w * 0.30, y + h * 0.74, 1.5, [200, 230, 245]);
  strokeLine(x + w * 0.55, y + h * 0.82, x + w * 0.85, y + h * 0.82, 1.5, [200, 230, 245]);
  strokeLine(x + w * 0.20, y + h * 0.90, x + w * 0.48, y + h * 0.90, 1.5, [200, 230, 245]);
}
function sceneNepal(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [205, 220, 235]);
  fillPoly([[x, y + h * 0.75], [x + w * 0.25, y + h * 0.18], [x + w * 0.50, y + h * 0.75]], [120, 130, 150]);
  fillPoly([[x + w * 0.30, y + h * 0.75], [x + w * 0.58, y + h * 0.10], [x + w * 0.86, y + h * 0.75]], [90, 105, 130]);
  fillPoly([[x + w * 0.25, y + h * 0.18], [x + w * 0.20, y + h * 0.30], [x + w * 0.30, y + h * 0.30]], WHITE);
  fillPoly([[x + w * 0.58, y + h * 0.10], [x + w * 0.52, y + h * 0.24], [x + w * 0.64, y + h * 0.24]], WHITE);
  // river
  fillPoly([[x, y + h * 0.78], [x + w * 0.30, y + h * 0.72], [x + w * 0.70, y + h * 0.86], [x + w, y + h * 0.80], [x + w, y + h], [x, y + h]], [90, 150, 200]);
  // prayer flags
  strokeLine(x + w * 0.06, y + h * 0.14, x + w * 0.55, y + h * 0.08, 1, [60, 60, 60]);
  const fc: RGB[] = [[200, 40, 40], [255, 160, 40], [40, 120, 200], [30, 140, 70], [240, 230, 240]];
  for (let i = 0; i < 5; i++) fillPoly([[x + w * (0.10 + i * 0.09), y + h * 0.135 - i * 0.6], [x + w * (0.16 + i * 0.09), y + h * 0.128 - i * 0.6], [x + w * (0.13 + i * 0.09), y + h * 0.135 + 8 - i * 0.6]], fc[i]);
}
function sceneKim(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [215, 225, 230]);
  // port crane
  strokeLine(x + w * 0.82, y + h * 0.10, x + w * 0.82, y + h * 0.70, 3, [70, 80, 95]);
  strokeLine(x + w * 0.82, y + h * 0.10, x + w * 0.98, y + h * 0.22, 2, [70, 80, 95]);
  strokeLine(x + w * 0.98, y + h * 0.22, x + w * 0.98, y + h * 0.34, 1.5, [70, 80, 95]);
  // flags
  fillRect(x + w * 0.08, y + h * 0.12, 12, 8, [200, 40, 40]); fillRect(x + w * 0.24, y + h * 0.12, 12, 8, [200, 40, 40]);
  strokeLine(x + w * 0.08, y + h * 0.12, x + w * 0.08, y + h * 0.28, 1.5, [60, 60, 60]);
  strokeLine(x + w * 0.24, y + h * 0.12, x + w * 0.24, y + h * 0.28, 1.5, [60, 60, 60]);
  // armored train
  fillRect(x + w * 0.06, y + h * 0.52, w * 0.80, h * 0.22, [30, 90, 50]);
  fillRect(x + w * 0.06, y + h * 0.52, w * 0.80, h * 0.05, [220, 180, 40]);
  for (let i = 0; i < 5; i++) fillRect(x + w * (0.10 + i * 0.155), y + h * 0.60, w * 0.09, h * 0.09, [190, 220, 235]);
  fillCircle(x + w * 0.14, y + h * 0.80, 4, [30, 30, 30]); fillCircle(x + w * 0.42, y + h * 0.80, 4, [30, 30, 30]); fillCircle(x + w * 0.74, y + h * 0.80, 4, [30, 30, 30]);
  strokeLine(x, y + h * 0.84, x + w, y + h * 0.84, 2, [60, 60, 60]);
}
function sceneCongo(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [220, 230, 200]);
  fillPoly([[x, y + h * 0.70], [x + w * 0.30, y + h * 0.30], [x + w * 0.60, y + h * 0.70]], [120, 160, 90]);
  fillPoly([[x + w * 0.45, y + h * 0.70], [x + w * 0.72, y + h * 0.22], [x + w, y + h * 0.70]], [100, 145, 80]);
  // tents
  for (let i = 0; i < 2; i++) {
    const tx = x + w * (0.10 + i * 0.32);
    fillPoly([[tx, y + h * 0.68], [tx + w * 0.08, y + h * 0.50], [tx + w * 0.16, y + h * 0.68]], [235, 225, 200]);
  }
  // walking group with bundles
  for (let i = 0; i < 3; i++) {
    const px = x + w * (0.55 + i * 0.13), py = y + h * 0.74;
    fillCircle(px, py - 10, 3.5, [90, 60, 40]);
    strokeLine(px, py - 6, px, py + 6, 2.5, [90, 60, 40]);
    strokeLine(px, py + 6, px - 4, py + 14, 2, [90, 60, 40]);
    strokeLine(px, py + 6, px + 4, py + 14, 2, [90, 60, 40]);
    fillCircle(px + 1, py - 14, 3, [200, 160, 60]);
  }
}
function sceneBrazil(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [20, 140, 70]);
  fillPoly([[x + w * 0.50, y + h * 0.08], [x + w * 0.92, y + h * 0.50], [x + w * 0.50, y + h * 0.92], [x + w * 0.08, y + h * 0.50]], [255, 210, 0]);
  fillCircle(x + w * 0.50, y + h * 0.50, h * 0.24, [20, 60, 160]);
  // congress: twin towers + dome
  fillRect(x + w * 0.10, y + h * 0.62, w * 0.16, h * 0.24, [240, 240, 235]);
  fillRect(x + w * 0.30, y + h * 0.62, w * 0.16, h * 0.24, [240, 240, 235]);
  fillPoly([[x + w * 0.55, y + h * 0.86], [x + w * 0.70, y + h * 0.60], [x + w * 0.85, y + h * 0.86]], [240, 240, 235]);
  // gavel
  strokeLine(x + w * 0.78, y + h * 0.16, x + w * 0.92, y + h * 0.30, 2.5, [120, 80, 40]);
  fillRect(x + w * 0.72, y + h * 0.10, 12, 6, [120, 80, 40]);
}
function sceneQuake(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [190, 215, 235]);
  // coast
  fillPoly([[x, y + h * 0.55], [x + w * 0.30, y + h * 0.45], [x + w * 0.55, y + h * 0.60], [x + w * 0.80, y + h * 0.50], [x + w, y + h * 0.62], [x + w, y + h], [x, y + h]], [240, 225, 180]);
  fillRect(x, y + h * 0.62, w, h * 0.38, [110, 170, 210]);
  // house
  fillPoly([[x + w * 0.14, y + h * 0.52], [x + w * 0.26, y + h * 0.38], [x + w * 0.38, y + h * 0.52]], [190, 50, 40]);
  fillRect(x + w * 0.16, y + h * 0.52, w * 0.20, h * 0.14, [245, 240, 225]);
  // seismograph
  fillRect(x + w * 0.60, y + h * 0.18, w * 0.34, h * 0.30, WHITE);
  strokePolyline([[x + w * 0.62, y + h * 0.36], [x + w * 0.67, y + h * 0.36], [x + w * 0.69, y + h * 0.24], [x + w * 0.71, y + h * 0.44], [x + w * 0.73, y + h * 0.30], [x + w * 0.76, y + h * 0.42], [x + w * 0.79, y + h * 0.28], [x + w * 0.82, y + h * 0.40], [x + w * 0.86, y + h * 0.36], [x + w * 0.92, y + h * 0.36]], 1.5, RED);
}
function sceneClipper(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [10, 18, 48]);
  for (let i = 0; i < 24; i++) {
    const sx = x + ((i * 37) % 100) / 100 * w, sy = y + ((i * 53) % 100) / 100 * h;
    fillCircle(sx, sy, 1, WHITE);
  }
  // Earth
  fillCircle(x + w * 0.20, y + h * 0.72, h * 0.30, [40, 110, 200]);
  fillCircle(x + w * 0.16, y + h * 0.66, h * 0.10, [60, 170, 90]);
  fillCircle(x + w * 0.26, y + h * 0.80, h * 0.08, [60, 170, 90]);
  // trajectory arc
  for (let dx = 0; dx < w * 0.55; dx += 9) {
    const t = dx / (w * 0.55);
    strokeLine(x + w * 0.28 + dx, y + h * 0.72 - t * t * h * 0.45, x + w * 0.28 + dx + 5, y + h * 0.72 - (t + 0.02) * (t + 0.02) * h * 0.45, 1.2, [255, 220, 120]);
  }
  // spacecraft
  fillRect(x + w * 0.68, y + h * 0.28, w * 0.16, h * 0.10, [210, 200, 170]);
  fillRect(x + w * 0.52, y + h * 0.30, w * 0.16, h * 0.06, [40, 90, 180]);
  fillRect(x + w * 0.84, y + h * 0.30, w * 0.14, h * 0.06, [40, 90, 180]);
  fillCircle(x + w * 0.76, y + h * 0.33, 4, [255, 220, 120]);
}
const SCENES: ((x: number, y: number, w: number, h: number) => void)[] = [
  sceneKyiv, sceneClimate, sceneIndia, sceneJobless, sceneEU, sceneNvidia,
  sceneGaza, sceneNepal, sceneKim, sceneCongo, sceneBrazil, sceneQuake, sceneClipper,
];

// ---------------------------------------------------------------------------
// World map — simplified equirectangular continents, pins by lat/lon
// ---------------------------------------------------------------------------
const CONTINENTS: number[][][] = [
  [[-168, 66], [-140, 70], [-125, 71], [-110, 68], [-95, 69], [-85, 66], [-75, 62], [-65, 60], [-55, 52], [-60, 46], [-70, 42], [-75, 35], [-80, 26], [-85, 30], [-90, 21], [-95, 19], [-105, 20], [-115, 28], [-125, 40], [-125, 49], [-140, 60], [-155, 58], [-165, 60]],
  [[-80, 10], [-75, 5], [-70, 0], [-60, -5], [-50, -5], [-35, -8], [-40, -20], [-50, -30], [-60, -38], [-68, -52], [-72, -45], [-75, -30], [-80, -15], [-80, -5]],
  [[-17, 15], [-10, 30], [0, 35], [10, 37], [20, 32], [30, 31], [35, 28], [43, 12], [48, 10], [40, 0], [35, -10], [30, -25], [20, -35], [15, -30], [12, -18], [9, -5], [8, 4], [-8, 5], [-15, 10]],
  [[-10, 36], [-9, 43], [-2, 48], [0, 50], [5, 53], [8, 57], [10, 59], [18, 56], [21, 55], [28, 59], [30, 60], [23, 65], [18, 69], [12, 70], [5, 60], [0, 52], [-5, 48], [-10, 44]],
  [[30, 60], [40, 68], [60, 69], [80, 72], [100, 77], [120, 76], [140, 72], [160, 69], [178, 66], [170, 60], [162, 55], [150, 60], [142, 50], [135, 43], [127, 40], [122, 38], [120, 30], [110, 20], [105, 10], [100, 8], [95, 15], [90, 22], [80, 15], [75, 10], [70, 20], [60, 25], [55, 28], [50, 30], [40, 35], [35, 36], [30, 42]],
  [[113, -22], [114, -30], [115, -35], [120, -34], [129, -32], [137, -35], [140, -38], [147, -39], [150, -37], [153, -27], [150, -22], [146, -19], [142, -11], [136, -12], [132, -12], [126, -14], [122, -17], [118, -20]],
];
const PINS: { n: number; lat: number; lon: number }[] = [
  { n: 1, lat: 50.45, lon: 30.52 },
  { n: 3, lat: 28.6, lon: 77.2 },
  { n: 4, lat: 38.9, lon: -77.0 },
  { n: 5, lat: 50.85, lon: 4.35 },
  { n: 6, lat: 36.5, lon: -75.5 },
  { n: 7, lat: 31.5, lon: 34.47 },
  { n: 8, lat: 27.7, lon: 85.3 },
  { n: 9, lat: 39.1, lon: 117.4 },
  { n: 10, lat: -3.4, lon: 29.9 },
  { n: 11, lat: -15.8, lon: -47.9 },
  { n: 12, lat: -21.1, lon: 149.2 },
  { n: 13, lat: 2, lon: -18 },
];
function drawMap(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  const proj = (lon: number, lat: number): [number, number] => [
    x + ((lon + 180) / 360) * w,
    y + ((80 - lat) / 140) * h,
  ];
  for (const cont of CONTINENTS) fillPoly(cont.map(([lon, lat]) => proj(lon, lat)), CREAM);
  for (const pin of PINS) {
    const [px, py] = proj(pin.lon, pin.lat);
    fillCircle(px, py, 7, RED);
    strokeCircle(px, py, 7, 1, WHITE);
    drawTextC(px, py + 3, String(pin.n), 8, WHITE, 1.2, 0);
  }
}

// ---------------------------------------------------------------------------
// Data + layout
// ---------------------------------------------------------------------------
type Card = { n: number; cat: string; pill: string; headline: string; summary: string; why: string; source: string; badge: string };
type Brief = { n: number; cat: string; text: string; source: string };
type Data = {
  topLeft: string; topRight: string; masthead: string; ticker: string;
  numbers: { figure: string; label: string; pin: number }[];
  cards: Card[]; briefs: Brief[];
  mapCaption: string; excluded: string; footerLeft: string; footerRight: string; footerLine2: string;
};
const data = JSON.parse(fs.readFileSync(new URL("./stories.json", import.meta.url), "utf8")) as Data;

const M = 8, CW = W - 2 * M; // margin, content width
function badgeColor(b: string): RGB { return b === "CONFIRMED" ? GREEN : b === "OFFICIAL" ? BLUE : AMBER; }

// Wrap text with a label ("WHY IT MATTERS: ") inline on the first line.
// Returns the lines of body text; line 0 is drawn after the label.
function wrapInline(text: string, maxW: number, size: number, weight: number, maxLines: number, labelW: number, tracking = 0): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = "", first = true;
  for (const word of words) {
    const avail = first ? maxW - labelW : maxW;
    const cand = cur ? cur + " " + word : word;
    if (measure(cand, size, tracking, weight) <= avail || cur === "") { cur = cand; continue; }
    lines.push(cur);
    if (lines.length >= maxLines) { cur = ""; break; }
    cur = word; first = false;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  const used = lines.join(" ").split(/\s+/).filter((w) => w.length > 0).length;
  if (used < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    const avail = lines.length === 1 ? maxW - labelW : maxW;
    while (last.length > 1 && measure(last + "...", size, tracking, weight) > avail) last = last.slice(0, -1).trimEnd();
    lines[lines.length - 1] = last + "...";
    warnings.push(`truncated: "${text}"`);
  }
  return lines;
}
// Trim a source to whole words so it never cuts a word in half; the outlet
// that survives is always the first one.
function trimSource(src: string, maxW: number, size: number): string {
  if (measure(src, size, 0.2, 0.8) <= maxW) return src;
  const words = src.split(" ");
  while (words.length > 1) {
    words.pop();
    const t = words.join(" ").replace(/[·\s]+$/, "");
    if (measure(t + " ...", size, 0.2, 0.8) <= maxW) return t + " ...";
  }
  return src.slice(0, 8) + " ...";
}
function drawCard(c: Card, x: number, y: number, w: number, h: number, big: boolean, sceneH: number): void {
  setClip(x, y, x + w, y + h);
  SCENES[c.n - 1](x + 1, y + 1, w - 2, sceneH);
  badge(x + 14, y + 14, c.n);
  pill(x + w - 6, y + 6, c.pill, big ? 8 : 7.5, RED, WHITE);
  const pad = 8;
  const tw = w - 2 * pad; // text width
  // Kicker, auto-fit down to 6.5 px so the longest category never overflows.
  let ks = big ? 8.5 : 8;
  while (ks > 6.5 && measure(c.cat, ks, 0.4, 1.2) > tw) ks -= 0.25;
  const hs = big ? 13.5 : 9, hw = big ? 2.2 : 1.8, hl = big ? 17 : 13;
  const ss = 8, sw = big ? 0.9 : 0.85, sl = 10.5;
  const kickerY = y + sceneH + 12;
  drawText(x + pad, kickerY, c.cat, ks, RED, 1.2, 0.4);
  const headTop = kickerY + 5;
  drawBlock(x + pad, headTop, c.headline, hs, INK, hw, tw, big ? 2 : 3, hl, 0.1);
  const sumTop = headTop + (big ? 2 : 3) * hl + 3; // 3 px gap headline-summary
  drawBlock(x + pad, sumTop, c.summary, ss, BODY, sw, tw, 3, sl);
  // WHY IT MATTERS inline at the start of the second paragraph.
  const labelSize = big ? 7.5 : 6.5;
  const whyTop = sumTop + 3 * sl + 4; // 4 px gap summary-why
  const labelW = measure("WHY IT MATTERS: ", labelSize, 0.4, 1.0);
  const whyLines = wrapInline(c.why, tw, ss, sw, 3, labelW);
  for (let i = 0; i < whyLines.length; i++) {
    const by = whyTop + (i + 1) * ss * 0.72 + i * (sl - ss * 0.72);
    if (i === 0) {
      drawText(x + pad, by, "WHY IT MATTERS: ", labelSize, RED, 1.0, 0.4);
      drawText(x + pad + labelW, by, whyLines[i], ss, BODY, sw, 0);
    } else {
      drawText(x + pad, by, whyLines[i], ss, BODY, sw, 0);
    }
  }
  // Source row, pinned to the card bottom; source auto-trimmed to whole words.
  const srcY = y + h - 6;
  const srcSize = big ? 7.5 : 6.5;
  const bw = measure(c.badge, 6.5, 0.4, 1.0) + 8;
  const src = trimSource(c.source, tw - bw - 6, srcSize);
  drawText(x + pad, srcY, src, srcSize, BODY, 0.8, 0.2);
  roundRect(x + w - pad - bw, srcY - 9, bw, 11, 2, badgeColor(c.badge));
  drawText(x + w - pad - bw + 4, srcY + 1, c.badge, 6.5, WHITE, 1.0, 0.4);
  resetClip();
  // card border
  strokeLine(x + 0.5, y + 0.5, x + w - 0.5, y + 0.5, 1, LINE);
  strokeLine(x + 0.5, y + h - 0.5, x + w - 0.5, y + h - 0.5, 1, LINE);
  strokeLine(x + 0.5, y + 0.5, x + 0.5, y + h - 0.5, 1, LINE);
  strokeLine(x + w - 0.5, y + 0.5, x + w - 0.5, y + h - 0.5, 1, LINE);
}

function drawNumbersStrip(y: number, h: number): void {
  const labelX = M, labelW = 96;
  drawText(labelX, y + 16, "THURSDAY", 8.5, INK, 1.0, 0.4);
  drawText(labelX, y + 28, "IN NUMBERS", 8.5, INK, 1.0, 0.4);
  const x0 = M + labelW + 8, gap = 4;
  const bw = (W - M - x0 - gap * 5) / 6;
  data.numbers.forEach((n, i) => {
    const bx = x0 + i * (bw + gap);
    // figure, auto-shrunk to fit, with superscript story number
    drawTextFit(bx + bw / 2, y + 22, n.figure, 18, bw - 10, RED, 2.6);
    const fw = Math.min(measure(n.figure, 18, 0, 2.6), bw - 10);
    drawText(bx + bw / 2 + fw / 2 + 2, y + 12, String(n.pin), 7, RED, 1.2, 0);
    const lines = wrapText(n.label, bw - 8, 6.5, 2, 0, 0.85);
    lines.forEach((ln, li) => drawTextC(bx + bw / 2, y + 33 + li * 10.5, ln, 6.5, BODY, 0.85, 0));
  });
}

function drawBriefs(x: number, y: number, w: number, h: number): void {
  // NAVY panel, one column, one line per item, GOLD numbers, source right.
  fillRect(x, y, w, h, NAVY);
  const rowH = h / 16;
  for (let i = 0; i < 16; i++) {
    const b = data.briefs[i];
    const ry = y + i * rowH;
    const by = ry + 10;
    drawText(x + 10, by, String(b.n), 8.5, GOLD, 1.2, 0.3);
    const catX = x + 30;
    drawText(catX, by, b.cat, 8, [255, 120, 90], 1.0, 0.3);
    const catW = measure(b.cat, 8, 0.3, 1.0);
    const textX = catX + catW + 6;
    const srcW = measure(b.source, 7, 0.3, 1.0);
    const srcX = x + w - 8 - srcW;
    drawText(textX, by, b.text, 8.5, WHITE, 0.85, 0);
    drawText(srcX, by, b.source, 7, [180, 190, 205], 1.0, 0.3);
  }
}

function main(): void {
  fillAll(PAPER[0], PAPER[1], PAPER[2]);
  // Top bar
  drawText(M, 11, data.topLeft, 8.5, INK, 1.0, 0.5);
  const trW = measure(data.topRight, 8.5, 0.5, 1.0);
  drawText(W - M - trW, 11, data.topRight, 8.5, INK, 1.0, 0.5);
  // Masthead on PAPER with double rules (v4's white-on-navy band read hollow).
  fillRect(0, 18, W, 2, NAVY);
  drawTextC(W / 2, 66, data.masthead, 43, NAVY, 4.8, 0.5);
  fillRect(0, 84, W, 2, NAVY);
  // Ticker
  drawText(M, 96, data.ticker, 8.5, INK, 1.0, 0.1);
  fillRect(0, 100, W, 2, RED);
  // Numbers strip (48 px tall so labels never touch row 1)
  drawNumbersStrip(104, 48);
  // Card rows: row 1 (3 big), rows 2-3 (5 small each)
  const gap = 6;
  const bigW = (CW - 2 * gap) / 3, smallW = (CW - 4 * gap) / 5;
  const row1Y = 156, row1H = 196, row2Y = 358, row2H = 186, row3Y = 550, row3H = 183;
  for (let i = 0; i < 3; i++) drawCard(data.cards[i], M + i * (bigW + gap), row1Y, bigW, row1H, true, 61);
  for (let i = 0; i < 5; i++) drawCard(data.cards[3 + i], M + i * (smallW + gap), row2Y, smallW, row2H, false, 47);
  for (let i = 0; i < 5; i++) drawCard(data.cards[8 + i], M + i * (smallW + gap), row3Y, smallW, row3H, false, 44);
  // Bottom band header
  const bandY = 737;
  fillRect(0, bandY, W, 22, NAVY);
  drawText(M, bandY + 15, "THE DAY ON THE MAP", 9, WHITE, 1.0, 0.4);
  drawText(M + 250, bandY + 15, "PINS 1–13", 9, WHITE, 1.0, 0.4);
  drawText(M + 336, bandY + 15, "ALSO ON THURSDAY 3 DECEMBER", 9, WHITE, 1.0, 0.4);
  const more = "16 MORE STORIES";
  drawText(W - M - measure(more, 9, 0.4, 1.0), bandY + 15, more, 9, WHITE, 1.0, 0.4);
  // Gold rule under the briefs header, in the gap above the panel.
  fillRect(M + 336, 761, W - M - (M + 336), 2, GOLD);
  // Map + briefs (single column, one line per item)
  drawMap(M, 763, 328, 180);
  const capLines = wrapText(data.mapCaption, 328, 7.5, 2, 0, 0.8);
  capLines.forEach((ln, li) => drawText(M, 953 + li * 10, ln, 7.5, BODY, 0.8, 0));
  drawBriefs(M + 336, 763, W - M - (M + 336), 208);
  // Excluded strip
  fillRect(0, 973, W, 18, NAVY);
  drawText(M, 985, data.excluded, 7.5, WHITE, 0.9, 0.1);
  // Footer, three lines so left and right never collide
  drawText(M, 1000, data.footerLeft, 8, BODY, 0.8, 0.2);
  drawText(M, 1010, data.footerRight, 8, BODY, 0.8, 0.2);
  drawTextC(W / 2, 1020, data.footerLine2, 8, BODY, 0.8, 0.2);
  // Write output
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const png = encodePNG(downsample(), W, H);
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  const hash = crypto.createHash("sha256").update(png).digest("hex");
  console.log(`wrote ${outPath} ${png.length} bytes sha256 ${hash}`);
  if (warnings.length > 0) console.log("WARNINGS:\n" + warnings.join("\n"));
}
main();
