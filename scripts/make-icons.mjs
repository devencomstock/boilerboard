#!/usr/bin/env node
// Draws BoilerBoard's original icon (a gold "B" mark on a near-black rounded square) at
// 16/32/48/128 px with no dependencies: shapes are signed-distance functions, supersampled,
// and encoded as PNG by hand. No Purdue logos or official branding are used.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'icons');
const BG = [11, 11, 12]; const GOLD = [218, 170, 0];

// rounded rectangle SDF (negative inside); box [x0,x1]x[y0,y1], corner radius r
const rrect = (x, y, x0, y0, x1, y1, r) => {
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - ((x1 - x0) / 2 - r); const qy = Math.abs(y - cy) - ((y1 - y0) / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
// One bowl of the B: a pill clipped on the left so its left edge is straight, hollowed out.
const bowl = (x, y, y0, y1, xr, t) => {
  const r = (y1 - y0) / 2; const left = 0.29;
  const outer = Math.max(rrect(x, y, left - r, y0, xr, y1, r), left - x);
  const inner = Math.max(rrect(x, y, left - r, y0 + t, xr - t, y1 - t, Math.max(r - t, 0.001)), left - x);
  return Math.max(outer, -inner);
};
const letterB = (x, y) => {
  const t = 0.115;
  const stem = rrect(x, y, 0.29, 0.2, 0.29 + t, 0.8, 0.012);
  return Math.min(stem, bowl(x, y, 0.2, 0.2 + 0.3225, 0.68, t), bowl(x, y, 0.8 - 0.3375 - 0.0, 0.8, 0.73, t));
};

function render(size) {
  const ss = size <= 32 ? 6 : 4; const px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let aBg = 0; let aB = 0;
    for (let sj = 0; sj < ss; sj++) for (let si = 0; si < ss; si++) {
      const x = (i + (si + 0.5) / ss) / size; const y = (j + (sj + 0.5) / ss) / size;
      if (rrect(x, y, 0, 0, 1, 1, 0.225) <= 0) { aBg++; if (letterB(x, y) <= 0) aB++; }
    }
    const n = ss * ss; const o = (j * size + i) * 4; const mix = aBg ? aB / aBg : 0;
    for (let c = 0; c < 3; c++) px[o + c] = Math.round(BG[c] + (GOLD[c] - BG[c]) * mix);
    px[o + 3] = Math.round((aBg / n) * 255);
  }
  return px;
}

function png(size, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(out, { recursive: true });
for (const size of [16, 32, 48, 128]) writeFileSync(join(out, `icon${size}.png`), png(size, render(size)));
console.log('icons written to extension/icons');
