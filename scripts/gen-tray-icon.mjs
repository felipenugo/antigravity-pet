// Zero-dependency 32x32 RGBA PNG generator for the Antigravity Pet tray icon.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '../assets/tray-icon.png');

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x1 - x2, y1 - y2);
}

function blend(pixels, idx, r, g, b, a = 1) {
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = pixels[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  pixels[idx] = Math.round((r * srcA + pixels[idx] * dstA * (1 - srcA)) / outA);
  pixels[idx + 1] = Math.round((g * srcA + pixels[idx + 1] * dstA * (1 - srcA)) / outA);
  pixels[idx + 2] = Math.round((b * srcA + pixels[idx + 2] * dstA * (1 - srcA)) / outA);
  pixels[idx + 3] = Math.round(outA * 255);
}

const W = 32;
const H = 32;
const pixels = Buffer.alloc(W * H * 4);

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const dCenter = dist(x + 0.5, y + 0.5, 16, 17);

    // Outer rounded badge
    const nx = Math.max(Math.abs(x + 0.5 - 16) - 8, 0);
    const ny = Math.max(Math.abs(y + 0.5 - 16) - 8, 0);
    const sdBadge = Math.hypot(nx, ny) - 7;
    if (sdBadge < 1) {
      const aa = Math.max(0, Math.min(1, 1 - sdBadge));
      const t = (x + y) / (W + H);
      blend(pixels, i, 20 + t * 24, 24 + t * 14, 52 + t * 38, aa);
    }

    // Glowing halo ring
    const ringDist = Math.abs(dCenter - 11.2);
    if (ringDist < 1.3) {
      const aa = 1 - ringDist / 1.3;
      const t = x / W;
      blend(pixels, i, 110 + t * 100, 220 - t * 90, 249, aa * 0.92);
    }

    // Cat ears
    const leftEar = y >= 5 && y <= 14 && x >= 7 && x <= 14 && y - 5 >= Math.abs(x - 10) * 1.4;
    const rightEar = y >= 5 && y <= 14 && x >= 18 && x <= 25 && y - 5 >= Math.abs(x - 21) * 1.4;
    if (leftEar || rightEar) {
      blend(pixels, i, 242, 246, 255, 1);
    }

    // Cat face
    const dFace = dist((x + 0.5 - 16) / 8.2, (y + 0.5 - 17.5) / 7.2, 0, 0);
    if (dFace < 1.05) {
      const aa = Math.max(0, Math.min(1, (1.05 - dFace) * 6));
      blend(pixels, i, 244, 248, 255, aa);
    }

    // Visor
    const vx = Math.max(Math.abs(x + 0.5 - 16) - 4.2, 0);
    const vy = Math.max(Math.abs(y + 0.5 - 17.4) - 1.3, 0);
    const dVisor = Math.hypot(vx, vy) - 2.3;
    if (dVisor < 0.8) {
      const aa = Math.max(0, Math.min(1, 0.8 - dVisor));
      blend(pixels, i, 28, 25, 68, aa);
    }

    // Glowing eyes
    const dEyeL = dist(x + 0.5, y + 0.5, 13, 17.4);
    const dEyeR = dist(x + 0.5, y + 0.5, 19, 17.4);
    if (dEyeL < 1.9) {
      blend(pixels, i, 110, 231, 249, Math.max(0, Math.min(1, 1.9 - dEyeL)));
    }
    if (dEyeR < 1.9) {
      blend(pixels, i, 167, 139, 250, Math.max(0, Math.min(1, 1.9 - dEyeR)));
    }

    // Sparkle top-right
    const dSpark = dist(x + 0.5, y + 0.5, 25.5, 7.5);
    if (dSpark < 2.2) {
      const cross = Math.abs(x + 0.5 - 25.5) < 0.8 || Math.abs(y + 0.5 - 7.5) < 0.8;
      if (cross) blend(pixels, i, 110, 231, 249, 1 - dSpark / 2.2);
    }
  }
}

const rawRows = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) {
  rawRows[y * (W * 4 + 1)] = 0;
  pixels.copy(rawRows, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(rawRows)),
  chunk('IEND', Buffer.alloc(0)),
]);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes)`);
