// Procedural Antique Repousse Brass Prayer Wheel studio icon generator (180, 192, 512 PNG, zero external deps).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const len2 = vx * vx + vy * vy || 1e-9;
  const t = clamp01((wx * vx + wy * vy) / len2);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function roundBoxDist(px, py, cx, cy, hx, hy, r) {
  const dx = Math.abs(px - cx) - hx + r;
  const dy = Math.abs(py - cy) - hy + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderPixel(u, v) {
  // Warm studio stone background with soft radial lighting
  const rg = Math.hypot(u - 0.48, (v - 0.44) * 0.96);
  let r = mix(226, 174, clamp01(rg * 1.18));
  let g = mix(219, 166, clamp01(rg * 1.18));
  let b = mix(209, 156, clamp01(rg * 1.18));

  const cx = 0.47;

  // Soft contact shadow under rosewood plinth
  const sh = smoothstep(0.06, -0.02, roundBoxDist(u, v, cx, 0.865, 0.34, 0.032, 0.02));
  r = mix(r, r * 0.68, sh * 0.5);
  g = mix(g, g * 0.67, sh * 0.5);
  b = mix(b, b * 0.66, sh * 0.5);

  // Rosewood arch pillars, top crossbeam & stepped Sumeru plinth
  const pillarL = segDist(u, v, cx - 0.285, 0.21, cx - 0.285, 0.81);
  const pillarR = segDist(u, v, cx + 0.285, 0.21, cx + 0.285, 0.81);
  const topBeam = roundBoxDist(u, v, cx, 0.198, 0.325, 0.021, 0.01);
  const plinthTop = roundBoxDist(u, v, cx, 0.815, 0.32, 0.018, 0.008);
  const plinthLow = roundBoxDist(u, v, cx, 0.844, 0.335, 0.022, 0.01);
  const frameD = Math.min(Math.min(pillarL, pillarR) - 0.018, topBeam, plinthTop, plinthLow);
  const frameA = smoothstep(0.004, -0.002, frameD);
  if (frameA > 0) {
    const grain = 0.5 + 0.5 * Math.sin(u * 55 + Math.sin(v * 80) * 1.4);
    const topLight = smoothstep(0.822, 0.798, v) * 0.28 + smoothstep(0.20, 0.178, v) * 0.25;
    const wr = mix(64, 102, grain * 0.65) + topLight * 46;
    const wg = mix(32, 54, grain * 0.65) + topLight * 30;
    const wb = mix(23, 39, grain * 0.65) + topLight * 20;
    r = mix(r, wr, frameA);
    g = mix(g, wg, frameA);
    b = mix(b, wb, frameA);

    // Brass pillar ferrules
    const ferMask = (Math.abs(u - (cx - 0.285)) < 0.023 || Math.abs(u - (cx + 0.285)) < 0.023) &&
      ((v > 0.218 && v < 0.244) || (v > 0.774 && v < 0.800));
    if (ferMask) {
      r = mix(r, 212, 0.88);
      g = mix(g, 174, 0.88);
      b = mix(b, 102, 0.88);
    }
  }

  // Central vertical brass spindle, lotus bearing pedestal & stupa finial
  const spindleD = segDist(u, v, cx, 0.105, cx, 0.80) - 0.013;
  const finialBulb = Math.hypot((u - cx) * 0.95, (v - 0.145) * 1.35) - 0.028;
  const pedBell = (v > 0.71 && v < 0.805) ? Math.abs(u - cx) - (0.014 + Math.pow((v - 0.71) / 0.095, 1.6) * 0.048) : 1.0;
  const spA = smoothstep(0.004, -0.002, Math.min(spindleD, Math.min(finialBulb, pedBell)));
  if (spA > 0) {
    const cylLight = clamp01(0.65 - (u - cx) * 14.0);
    let sr = mix(118, 238, cylLight);
    let sg = mix(88, 198, cylLight);
    let sb = mix(46, 122, cylLight);
    if (Math.abs(v - 0.146) < 0.006 && Math.abs(u - cx) < 0.028) {
      sr = 58; sg = 148; sb = 136;
    }
    r = mix(r, sr, spA);
    g = mix(g, sg, spA);
    b = mix(b, sb, spA);
  }

  // Swinging centrifugal copper bead & braided cord on right side
  const lugX = cx + 0.162, lugY = 0.50;
  const beadX = cx + 0.305, beadY = 0.548;
  const cordD = segDist(u, v, lugX, lugY, beadX, beadY);
  const cordA = smoothstep(0.007, 0.002, cordD);
  if (cordA > 0) {
    r = mix(r, 64, cordA * 0.94);
    g = mix(g, 42, cordA * 0.94);
    b = mix(b, 28, cordA * 0.94);
  }

  // Main antique repousse brass prayer drum + ogee lotus dome
  const drumW = 0.162;
  const drumBody = roundBoxDist(u, v, cx, 0.515, drumW, 0.19, 0.016);
  const domeU = clamp01((0.335 - v) / 0.078);
  const domeR = drumW * (0.12 + 0.88 * Math.cos(Math.pow(domeU, 1.35) * Math.PI * 0.5));
  const domeD = (v >= 0.258 && v <= 0.34) ? Math.abs(u - cx) - domeR : 1.0;
  const drumD = Math.min(drumBody, domeD);
  const drumA = smoothstep(0.004, -0.003, drumD);

  if (drumA > 0) {
    const xNorm = Math.max(-0.99, Math.min(0.99, (u - cx) / drumW));
    const nz = Math.sqrt(Math.max(0.04, 1.0 - xNorm * xNorm));
    const theta = Math.asin(xNorm);

    const upperLotus = v >= 0.34 && v < 0.405;
    const lowerLotus = v > 0.625 && v <= 0.692;
    const silverRim = Math.abs(v - 0.412) < 0.011 || Math.abs(v - 0.618) < 0.011;
    const midBand = v >= 0.424 && v <= 0.606;

    let relief = 0.45;
    let isSilver = false;
    let gem = 0;

    if (v < 0.34) {
      // Dome 12-petal radiating ribs
      relief = 0.48 + 0.48 * Math.pow(Math.abs(Math.cos(theta * 6.0)), 0.7);
    } else if (upperLotus || lowerLotus) {
      // Pointed repousse lotus petals
      const lv = upperLotus ? (0.405 - v) / 0.065 : (v - 0.625) / 0.067;
      const cell = (((theta * 14.0) / (Math.PI * 2) + 10) % 1) * 2 - 1;
      const pw = (1.0 - Math.pow(lv, 1.5)) * 1.08;
      if (Math.abs(cell) < pw) {
        const nu = Math.abs(cell) / Math.max(0.05, pw);
        relief = 0.35 + 0.65 * Math.sqrt(1 - nu * nu) * Math.sin(clamp01(lv) * Math.PI);
      } else {
        relief = 0.08;
      }
    } else if (silverRim) {
      isSilver = true;
      const pearlWave = 0.5 + 0.5 * Math.cos(theta * 36.0);
      relief = 0.42 + 0.58 * Math.pow(pearlWave, 0.7);
    } else if (midBand) {
      // BaoXiangHua 8-petal rosette medallions + scrolling vine
      const sector = (Math.PI * 2) / 6.0;
      const aCell = ((theta + sector * 2.5) % sector) - sector * 0.5;
      const du = aCell * drumW;
      const dv = v - 0.515;
      const rm = Math.hypot(du, dv);
      const am = Math.atan2(dv, du);
      const outer = 0.058 + 0.007 * Math.cos(am * 8.0);
      if (rm < 0.015) {
        gem = Math.abs(theta) < 0.45 ? 1 : 2;
        relief = 0.85;
      } else if (rm < 0.023) {
        isSilver = true;
        relief = 0.88;
      } else if (rm < 0.041) {
        relief = 0.30 + 0.68 * Math.max(0, Math.cos(am * 8.0));
      } else if (rm < outer) {
        isSilver = true;
        relief = 0.45 + 0.52 * Math.exp(-Math.pow((outer - rm - 0.005) / 0.005, 2));
      } else {
        const stem = Math.abs(dv - 0.036 * Math.sin((du / (sector * 0.5 * drumW)) * Math.PI));
        const vine = Math.exp(-Math.pow(stem / 0.007, 2));
        relief = 0.16 + 0.72 * vine;
      }
    }

    const softbox = Math.pow(Math.max(0, nz * 0.84 - xNorm * 0.42), 2.1);
    const spec = Math.pow(Math.max(0, nz * 0.86 - xNorm * 0.46), 20.0) * (0.35 + 0.65 * relief);
    const patina = smoothstep(0.12, 0.78, relief);

    let mr = mix(54, 222, patina) * (0.38 + 0.76 * softbox) + spec * 96;
    let mg = mix(36, 174, patina) * (0.38 + 0.76 * softbox) + spec * 84;
    let mb = mix(20, 96, patina) * (0.38 + 0.76 * softbox) + spec * 56;

    if (isSilver) {
      mr = mix(64, 222, patina) * (0.44 + 0.68 * softbox) + spec * 82;
      mg = mix(62, 216, patina) * (0.44 + 0.68 * softbox) + spec * 80;
      mb = mix(58, 204, patina) * (0.44 + 0.68 * softbox) + spec * 76;
    } else if (gem === 1) {
      mr = 44 + spec * 70;
      mg = 132 + spec * 70;
      mb = 122 + spec * 70;
    } else if (gem === 2) {
      mr = 152 + spec * 65;
      mg = 52 + spec * 55;
      mb = 42 + spec * 55;
    }

    r = mix(r, clamp01(mr / 255) * 255, drumA);
    g = mix(g, clamp01(mg / 255) * 255, drumA);
    b = mix(b, clamp01(mb / 255) * 255, drumA);
  }

  // Turned red-copper governor weight bead
  const bRad = 0.033;
  const bdx = (u - beadX) / bRad;
  const bdy = (v - beadY) / bRad;
  const bd2 = bdx * bdx + bdy * bdy;
  const beadA = smoothstep(1.05, 0.91, Math.sqrt(bd2));
  if (beadA > 0) {
    const bnz = Math.sqrt(Math.max(0, 1 - Math.min(1, bd2)));
    const bSpec = Math.pow(Math.max(0, -bdx * 0.38 - bdy * 0.52 + bnz * 0.76), 14);
    const groove = 1.0 - 0.42 * Math.exp(-Math.pow(bdy * 4.8, 2));
    const cr = mix(84, 224, bnz) * groove + bSpec * 115;
    const cg = mix(42, 136, bnz) * groove + bSpec * 92;
    const cb = mix(26, 94, bnz) * groove + bSpec * 74;
    r = mix(r, clamp01(cr / 255) * 255, beadA);
    g = mix(g, clamp01(cg / 255) * 255, beadA);
    b = mix(b, clamp01(cb / 255) * 255, beadA);
  }

  return [
    Math.round(clamp01(r / 255) * 255),
    Math.round(clamp01(g / 255) * 255),
    Math.round(clamp01(b / 255) * 255)
  ];
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    const rowOff = y * (n * 3 + 1);
    data[rowOff] = 0;
    const v = (y + 0.5) / n;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const [r, g, b] = renderPixel(u, v);
      const off = rowOff + 1 + x * 3;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
