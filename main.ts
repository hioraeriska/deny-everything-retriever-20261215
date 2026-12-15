import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

// Deny Everything: one editorial cartoon, drawn from bold shapes.
// A golden retriever sits like a king in the wreckage of a sofa cushion,
// one paw raised in an oath, the other blaming the cat in the portrait.

const S = 2; // supersample factor, downsampled for smooth edges
const W = 1024 * S;
const H = 1024 * S;
const px = new Uint8ClampedArray(W * H * 4);

function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
function blend(x, y, rgb, a) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  px[i] = px[i] * (1 - a) + rgb[0] * a;
  px[i + 1] = px[i + 1] * (1 - a) + rgb[1] * a;
  px[i + 2] = px[i + 2] * (1 - a) + rgb[2] * a;
  px[i + 3] = 255;
}
function fillAll(c) {
  const rgb = hex(c);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) blend(x, y, rgb, 1);
}
function rect(x, y, w, h, c, a = 1) {
  const rgb = hex(c);
  const x0 = Math.round(x * S), y0 = Math.round(y * S);
  const x1 = Math.round((x + w) * S), y1 = Math.round((y + h) * S);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) blend(xx, yy, rgb, a);
}
function ellipse(cx, cy, rx, ry, c, a = 1, rot = 0) {
  const rgb = hex(c);
  const R = Math.max(rx, ry) * S + 2;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  for (let yy = Math.floor(cy * S - R); yy <= cy * S + R; yy++) {
    for (let xx = Math.floor(cx * S - R); xx <= cx * S + R; xx++) {
      const dx = xx / S - cx, dy = yy / S - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) blend(xx, yy, rgb, a);
    }
  }
}
function poly(pts, c, a = 1) {
  const rgb = hex(c);
  let minY = 1e9, maxY = -1e9;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let yy = Math.floor(minY * S); yy <= maxY * S; yy++) {
    const y = yy / S;
    const nodes = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        nodes.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    nodes.sort((m, n) => m - n);
    for (let k = 0; k + 1 < nodes.length; k += 2) {
      for (let xx = Math.round(nodes[k] * S); xx <= nodes[k + 1] * S; xx++) blend(xx, yy, rgb, a);
    }
  }
}
function capsule(x1, y1, x2, y2, w, c, a = 1) {
  const rgb = hex(c);
  const r = w / 2;
  const minX = Math.min(x1, x2) - r - 2, maxX = Math.max(x1, x2) + r + 2;
  const minY = Math.min(y1, y2) - r - 2, maxY = Math.max(y1, y2) + r + 2;
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  for (let yy = Math.floor(minY * S); yy <= maxY * S; yy++) {
    for (let xx = Math.floor(minX * S); xx <= maxX * S; xx++) {
      const x = xx / S, y = yy / S;
      let t = ((x - x1) * dx + (y - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = x - (x1 + t * dx), ey = y - (y1 + t * dy);
      if (ex * ex + ey * ey <= r * r) blend(xx, yy, rgb, a);
    }
  }
}
function pathLine(pts, w, c, a = 1) {
  for (let i = 0; i + 1 < pts.length; i++) capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, c, a);
}
function arcLine(cx, cy, rx, ry, a0, a1, w, c, alpha = 1) {
  const pts = [];
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]);
  }
  pathLine(pts, w, c, alpha);
}
function roundRect(x, y, w, h, r, c, a = 1) {
  rect(x + r, y, w - 2 * r, h, c, a);
  rect(x, y + r, w, h - 2 * r, c, a);
  ellipse(x + r, y + r, r, r, c, a);
  ellipse(x + w - r, y + r, r, r, c, a);
  ellipse(x + r, y + h - r, r, r, c, a);
  ellipse(x + w - r, y + h - r, r, r, c, a);
}
function blob(cx, cy, r, c, a = 1) {
  ellipse(cx, cy, r, r * 0.82, c, a);
  ellipse(cx - r * 0.62, cy + r * 0.18, r * 0.62, r * 0.5, c, a);
  ellipse(cx + r * 0.62, cy + r * 0.16, r * 0.66, r * 0.52, c, a);
  ellipse(cx - r * 0.3, cy - r * 0.42, r * 0.55, r * 0.45, c, a);
  ellipse(cx + r * 0.34, cy - r * 0.4, r * 0.58, r * 0.46, c, a);
}
function fluff(cx, cy, r) {
  blob(cx, cy + 5, r, "#c9d6dd");
  blob(cx, cy, r, "#ffffff");
  arcLine(cx - r * 0.3, cy + r * 0.25, r * 0.34, r * 0.2, 0.2, 2.6, 4, "#d7e3ea");
  arcLine(cx + r * 0.38, cy + r * 0.1, r * 0.28, r * 0.17, 0.4, 2.8, 4, "#d7e3ea");
}

// Tiny stroke lettering, drawn as polylines on a 4 by 6 grid.
const GLYPH = {
  A: [[[0, 6], [2, 0], [4, 6]], [[1, 4], [3, 4]]],
  B: [[[0, 0], [0, 6]], [[0, 0], [3, 0], [4, 1.5], [3, 3], [0, 3]], [[3, 3], [4, 4.5], [3, 6], [0, 6]]],
  C: [[[4, 1], [2, 0], [0, 1.5], [0, 4.5], [2, 6], [4, 5]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  G: [[[4, 1], [2, 0], [0, 1.5], [0, 4.5], [2, 6], [4, 6], [4, 3.5], [2.5, 3.5]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  I: [[[2, 0], [2, 6]], [[0, 0], [4, 0]], [[0, 6], [4, 6]]],
  K: [[[0, 0], [0, 6]], [[4, 0], [0, 3.5], [4, 6]]],
  L: [[[0, 0], [0, 6], [4, 6]]],
  M: [[[0, 6], [0, 0], [2, 3], [4, 0], [4, 6]]],
  N: [[[0, 6], [0, 0], [4, 6], [4, 0]]],
  O: [[[1, 0], [3, 0], [4, 1.5], [4, 4.5], [3, 6], [1, 6], [0, 4.5], [0, 1.5], [1, 0]]],
  R: [[[0, 6], [0, 0], [3, 0], [4, 1.5], [3, 3], [0, 3]], [[2.5, 3], [4, 6]]],
  S: [[[4, 1], [2, 0], [0, 1], [0, 2.5], [4, 3.5], [4, 5], [2, 6], [0, 5]]],
  T: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]],
  W: [[[0, 0], [1, 6], [2, 2.5], [3, 6], [4, 0]]],
  X: [[[0, 0], [4, 6]], [[4, 0], [0, 6]]],
  ".": [[[2, 5.6], [2, 6]]],
  "!": [[[2, 0], [2, 4.2]], [[2, 5.6], [2, 6]]],
};
function text(str, cx, y, size, c, weight = 7) {
  const adv = size * 0.8;
  const total = adv * str.length - size * 0.18;
  let x = cx - total / 2;
  for (const ch of str) {
    const g = GLYPH[ch];
    if (g) {
      for (const stroke of g) {
        pathLine(stroke.map(([gx, gy]) => [x + (gx / 4) * size * 0.62, y + (gy / 6) * size]), weight, c);
      }
    }
    x += adv;
  }
}

const INK = "#22303c";
const GOLD = "#e8a83e";
const GOLD_D = "#c97f22";
const CREAM = "#ffe3ae";
const CORAL = "#e4572e";
const CORAL_D = "#b93c1c";

// ---------- room ----------
fillAll("#2a9d8f");
rect(0, 0, 1024, 150, "#238276");
for (let i = 0; i < 9; i++) rect(40 + i * 118, 0, 34, 760, "#ffffff", 0.05);
rect(0, 800, 1024, 224, "#9a5b33");
for (let i = 0; i < 6; i++) capsule(-20, 838 + i * 34, 1044, 826 + i * 34, 5, "#7c4525", 0.55);
ellipse(512, 905, 470, 92, "#7c4525", 0.35);

// framed portrait of the cat, the prime suspect
roundRect(58, 74, 196, 226, 14, "#f4d35e");
roundRect(74, 90, 164, 194, 10, "#fdf0d5");
ellipse(156, 196, 58, 52, "#5b6770");
poly([[112, 164], [104, 112], [146, 142]], "#5b6770");
poly([[200, 164], [208, 112], [166, 142]], "#5b6770");
poly([[116, 152], [112, 126], [134, 142]], "#f2a7bb");
poly([[196, 152], [200, 126], [178, 142]], "#f2a7bb");
ellipse(136, 192, 9, 13, "#22303c");
ellipse(176, 192, 9, 13, "#22303c");
poly([[150, 212], [162, 212], [156, 220]], "#e4572e");
arcLine(156, 218, 20, 12, 0.15, Math.PI - 0.15, 5, INK);
capsule(96, 206, 128, 210, 4, INK);
capsule(216, 206, 184, 210, 4, INK);
text("THE CAT", 156, 262, 26, INK, 5);

// a crooked wall clock, stopped at the moment of the crime
ellipse(884, 150, 74, 74, "#fdf0d5");
arcLine(884, 150, 74, 74, 0, Math.PI * 2, 10, INK);
capsule(884, 150, 884, 102, 8, INK);
capsule(884, 150, 922, 172, 8, INK);
ellipse(884, 150, 10, 10, CORAL);

// ---------- sofa ----------
ellipse(512, 838, 430, 54, "#000000", 0.22);
roundRect(96, 392, 832, 330, 70, CORAL_D);
roundRect(116, 404, 792, 300, 62, CORAL);
capsule(150, 470, 874, 470, 6, CORAL_D, 0.5);
// back cushions, the left one smugly intact
roundRect(150, 428, 330, 218, 44, "#ef6a3d");
roundRect(544, 428, 330, 218, 44, "#ef6a3d");
arcLine(315, 537, 120, 76, 0, Math.PI * 2, 5, CORAL_D, 0.45);
ellipse(315, 537, 13, 13, CORAL_D);
// armrests
roundRect(66, 556, 150, 252, 56, CORAL_D);
roundRect(808, 556, 150, 252, 56, CORAL_D);
roundRect(84, 568, 116, 220, 46, "#ef6a3d");
roundRect(824, 568, 116, 220, 46, "#ef6a3d");
// seat base
roundRect(150, 648, 724, 150, 40, CORAL_D);
roundRect(150, 648, 356, 116, 36, "#f07a4a");
ellipse(328, 706, 12, 12, CORAL_D);

// the exploded cushion: a torn crater where the seat used to be
poly([[500, 690], [560, 648], [640, 676], [720, 644], [800, 682], [862, 660],
      [874, 730], [820, 772], [700, 788], [580, 780], [506, 752]], "#6e2410");
poly([[528, 696], [590, 664], [660, 690], [736, 662], [812, 694], [848, 684],
      [842, 724], [780, 754], [660, 764], [566, 748], [528, 724]], "#8f3418");
// springs boinging out of the wreckage
for (const [sx, sy, lean] of [[600, 690, -26], [712, 676, 18], [812, 700, 34]]) {
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    pts.push([sx + lean * t + Math.sin(t * Math.PI * 7) * 17, sy - t * 92]);
  }
  pathLine(pts, 7, "#8d99ae");
  ellipse(sx + lean, sy - 100, 15, 9, "#8d99ae");
}
// torn fabric flaps
poly([[500, 690], [446, 724], [512, 742]], "#f07a4a");
poly([[874, 700], [934, 742], [862, 756]], "#f07a4a");
poly([[640, 676], [612, 618], [678, 640]], "#ef6a3d");

// fluff eruption behind and around the throne
fluff(392, 640, 62);
fluff(640, 618, 74);
fluff(806, 646, 58);
fluff(512, 676, 82);
fluff(700, 700, 66);
fluff(430, 712, 56);

// ---------- the accused ----------
// plume tail, wagging with suspicious cheer
pathLine([[648, 700], [756, 668], [824, 596], [846, 516]], 74, GOLD_D);
pathLine([[648, 700], [756, 668], [824, 596], [846, 516]], 52, GOLD);
arcLine(862, 560, 66, 92, -1.2, 0.7, 8, INK, 0.55);
arcLine(896, 576, 66, 92, -1.2, 0.7, 8, INK, 0.35);

// haunches planted wide in the fluff, a king on his throne
ellipse(384, 724, 128, 104, GOLD_D, 1, 0.5);
ellipse(646, 724, 128, 104, GOLD_D, 1, -0.5);
ellipse(392, 716, 108, 88, GOLD, 1, 0.5);
ellipse(638, 716, 108, 88, GOLD, 1, -0.5);
// hind paws splayed in front, toes full of evidence
for (const sgn of [-1, 1]) {
  const fx = 512 + sgn * 168;
  ellipse(fx, 806, 82, 42, GOLD);
  arcLine(fx, 806, 82, 42, 0.15, Math.PI - 0.15, 7, GOLD_D);
  capsule(fx - 34, 782, fx - 30, 812, 6, GOLD_D);
  capsule(fx, 778, fx, 812, 6, GOLD_D);
  capsule(fx + 34, 782, fx + 30, 812, 6, GOLD_D);
  fluff(fx + 30, 784, 16);
}
// upright torso, chest out, dignity intact
poly([[392, 780], [404, 540], [452, 452], [578, 452], [628, 540], [640, 780]], GOLD);
ellipse(515, 640, 118, 168, GOLD);
poly([[452, 486], [578, 486], [562, 668], [515, 724], [468, 668]], CREAM);
for (let i = 0; i < 5; i++) {
  capsule(478 + i * 18, 560 + (i % 2) * 26, 484 + i * 18, 640 + (i % 2) * 22, 6, "#e8b96a", 0.8);
}
// red collar with a tag that says he is a good boy
arcLine(515, 478, 92, 44, 0.25, Math.PI - 0.25, 30, "#c1272d");
ellipse(515, 528, 24, 24, "#f4d35e");
arcLine(515, 528, 24, 24, 0, Math.PI * 2, 5, "#b8860b");
text("OK", 515, 516, 24, INK, 5);

// left foreleg pointing straight at the cat portrait
capsule(446, 560, 292, 414, 76, GOLD_D);
capsule(446, 560, 292, 414, 56, GOLD);
ellipse(282, 402, 52, 44, GOLD, 1, -0.7);
capsule(256, 378, 202, 338, 30, GOLD);
ellipse(196, 334, 19, 15, CREAM, 1, -0.6);
capsule(268, 372, 240, 338, 24, GOLD);
capsule(294, 376, 282, 338, 24, GOLD);
// right foreleg raised in a solemn oath
capsule(590, 556, 748, 430, 76, GOLD_D);
capsule(590, 556, 748, 430, 56, GOLD);
ellipse(764, 410, 54, 62, GOLD, 1, 0.35);
ellipse(764, 424, 27, 21, "#b93c1c", 0.8);
for (const [tx, ty] of [[736, 374], [764, 364], [792, 374]]) {
  ellipse(tx, ty, 14, 17, "#b93c1c", 0.8);
}
capsule(734, 380, 728, 348, 22, GOLD);
capsule(762, 372, 762, 338, 22, GOLD);
capsule(790, 380, 798, 348, 22, GOLD);

// floppy ears, one flipped inside out by the blast
ellipse(366, 386, 66, 128, GOLD_D, 1, 0.34);
ellipse(372, 392, 44, 102, "#a86414", 1, 0.34);
ellipse(662, 378, 66, 122, GOLD_D, 1, -0.4);
ellipse(654, 384, 42, 96, "#f2c14e", 1, -0.4);
// head held high
ellipse(515, 368, 158, 142, GOLD);
ellipse(515, 300, 132, 84, "#f2b64a");
fluff(452, 238, 34);
fluff(548, 226, 28);
// muzzle, chin up
ellipse(515, 440, 104, 70, CREAM);
ellipse(515, 404, 62, 40, "#fff0d0");
ellipse(515, 398, 40, 27, INK);
ellipse(500, 388, 13, 8, "#ffffff", 0.85, -0.4);
// a tuft of fluff stuck right on the nose
fluff(560, 382, 20);
// smug flat mouth, whistling innocence
capsule(464, 468, 538, 460, 9, INK);
arcLine(552, 452, 24, 17, -0.5, 2.2, 8, INK);
// eyes sliding sideways toward the cat, brows innocent as lambs
for (const sgn of [-1, 1]) {
  const ex = 515 + sgn * 72;
  ellipse(ex, 344, 34, 30, "#ffffff");
  ellipse(ex - 17, 350, 15, 17, INK);
  ellipse(ex - 22, 343, 5, 6, "#ffffff");
  poly([[ex - 36, 318], [ex + 36, 318], [ex + 34, 338], [ex - 34, 338]], GOLD);
  arcLine(ex, 336, 36, 30, Math.PI * 1.08, Math.PI * 1.92, 9, GOLD_D);
  capsule(ex - 34, 292 + (sgn < 0 ? 8 : 0), ex + 30, 282 + (sgn < 0 ? 0 : 8), 11, "#8a5510");
}
// rosy cheeks of a dog who has never done anything wrong
ellipse(398, 428, 30, 19, "#f2a65a", 0.75, 0.3);
ellipse(632, 428, 30, 19, "#f2a65a", 0.75, -0.3);

// torn cushion halves spilling out either side of the king
poly([[196, 700], [300, 664], [352, 716], [316, 768], [220, 782], [176, 744]], "#8f3418");
poly([[214, 706], [292, 682], [328, 716], [300, 750], [232, 758], [202, 734]], "#f07a4a");
poly([[828, 700], [724, 664], [672, 716], [708, 768], [804, 782], [848, 744]], "#8f3418");
poly([[810, 706], [732, 682], [696, 716], [724, 750], [792, 758], [822, 734]], "#f07a4a");
for (const [sx, sy, lean] of [[252, 712, -30], [782, 706, 30]]) {
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    pts.push([sx + lean * t + Math.sin(t * Math.PI * 7) * 15, sy - t * 84]);
  }
  pathLine(pts, 7, "#8d99ae");
  ellipse(sx + lean, sy - 92, 14, 9, "#8d99ae");
}
fluff(268, 728, 40);
fluff(762, 730, 42);

// ---------- evidence, everywhere ----------
// drifts of fluff across the sofa and floor
fluff(238, 742, 54);
fluff(796, 758, 60);
fluff(150, 848, 58);
fluff(886, 852, 64);
fluff(512, 852, 70);
fluff(316, 884, 52);
fluff(714, 890, 56);
fluff(96, 660, 40);
fluff(930, 648, 42);
// fluff still falling from the sky
for (const [fx, fy, fr] of [[180, 380, 24], [300, 300, 18], [742, 286, 22],
    [856, 392, 26], [660, 180, 16], [392, 150, 15], [120, 520, 20], [918, 520, 19]]) {
  fluff(fx, fy, fr);
}
// paw prints marching away from the scene, in fluff dust
for (const [pxx, pyy, rot] of [[250, 930, 0.4], [330, 958, 0.2], [420, 936, 0.45], [640, 950, -0.3], [728, 924, -0.45]]) {
  ellipse(pxx, pyy, 24, 17, "#ffffff", 0.85, rot);
  ellipse(pxx - 24, pyy - 18, 9, 12, "#ffffff", 0.85, rot);
  ellipse(pxx - 4, pyy - 26, 9, 12, "#ffffff", 0.85, rot);
  ellipse(pxx + 17, pyy - 20, 9, 12, "#ffffff", 0.85, rot);
}
// exhibit tag tied to the biggest pile
capsule(806, 812, 852, 852, 5, INK);
poly([[826, 838], [946, 838], [966, 872], [946, 908], [826, 908], [806, 872]], "#f4d35e");
ellipse(824, 872, 8, 8, "#ffffff");
arcLine(824, 872, 8, 8, 0, Math.PI * 2, 4, INK);
text("EXHIBIT A", 900, 861, 17, INK, 5);

// ---------- the denial ----------
poly([[470, 196], [548, 196], [520, 262]], "#ffffff");
roundRect(258, 44, 512, 162, 46, INK);
roundRect(268, 54, 492, 142, 38, "#ffffff");
text("IT WAS LIKE THIS", 514, 72, 38, INK, 8);
text("WHEN I GOT HERE.", 514, 126, 38, INK, 8);

// ---------- write the picture ----------
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable.push(c >>> 0);
}
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const outW = 1024, outH = 1024;
const raw = Buffer.alloc(outH * (1 + outW * 4));
for (let y = 0; y < outH; y++) {
  const row = y * (1 + outW * 4);
  raw[row] = 0;
  for (let x = 0; x < outW; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < S; dy++) {
      for (let dx = 0; dx < S; dx++) {
        const i = ((y * S + dy) * W + x * S + dx) * 4;
        r += px[i]; g += px[i + 1]; b += px[i + 2];
      }
    }
    const o = row + 1 + x * 4;
    raw[o] = r / (S * S);
    raw[o + 1] = g / (S * S);
    raw[o + 2] = b / (S * S);
    raw[o + 3] = 255;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(outW, 0);
ihdr.writeUInt32BE(outH, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log("entry.png", png.length, "bytes");
