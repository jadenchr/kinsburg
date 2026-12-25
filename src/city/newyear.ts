// New Year on the town square (dates and clock: src/season.ts): the clock tower, the stage, the 2027
// wish wall and two food carts. This file is what stands still and is painted into the map; everything
// that moves (hands, the ball, lights, the crowd, lanterns, drones, fireworks) is newyear-overlay.ts.
import { COLORS, alpha, mix, type SkyState } from '../theme';
import type { Landmark } from '../types';
import { box, fillPoly, glassColor, groundEllipse, material, projX, projY, type Proj } from './iso';
import type { Obj } from './model';
import { snowTop, xmasOn } from './xmas';

export type NyPart = 'tower' | 'stage' | 'wall' | 'cocoa' | 'snacks';

/**
 * Where each part stands, in tiles from the town hall's corner. The square is the same in every city
 * (the centre block never changes) and these tiles are clear of its three build sites.
 */
export const NY_SPOTS: { part: NyPart; dx: number; dy: number; w: number; h: number; height: number; reach: number; name: string }[] = [
  { part: 'tower', dx: -3, dy: 4, w: 1, h: 1, height: 312, reach: 24, name: 'New Year Clock Tower' },
  { part: 'stage', dx: -3, dy: 6, w: 3, h: 2, height: 104, reach: 8, name: 'New Year Stage' },
  { part: 'wall', dx: 0, dy: 8, w: 3, h: 1, height: 124, reach: 8, name: 'Wish Wall' },
  { part: 'cocoa', dx: 3, dy: 4, w: 1, h: 1, height: 52, reach: 4, name: 'Hot Chocolate' },
  { part: 'snacks', dx: 5, dy: 5, w: 1, h: 1, height: 52, reach: 4, name: 'Midnight Snacks' },
];

/** The spots that fit this city: every tile has to be free paving. */
export function newYearSpots(th: Landmark | undefined, free: (x: number, y: number) => boolean) {
  if (!th) return [];
  return NY_SPOTS.map((s) => ({ ...s, x: th.x + s.dx, y: th.y + s.dy })).filter((s) => {
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (!free(x, y)) return false;
    return true;
  });
}

export const NY = {
  navy: '#33437a', trim: '#e8b84b', stone: '#ece2d0', deck: '#7a5238', drape: '#6a2f62', dark: '#262b4d',
  lights: ['#ff5d73', '#ffd23f', '#5ce1e6', '#c78bff', '#7dff9b'],
} as const;

/** Tower measurements in tiles, shared with the moving parts. */
export const TOWER = { shaft: 2.55, room: 3.3, roof: 3.72, mast: 4.75, half: 0.3, roomHalf: 0.4 };
/** Stage: deck height, back wall height. */
export const STAGE = { deck: 0.26, wall: 1.22, back: -0.86 };
/** Wish wall: board bottom and top, and the bulb sign above it. */
export const WALL = { z0: 0.16, z1: 0.82, sign0: 0.94, sign1: 1.62, half: 1.2, v: 0.1 };
/** The wall stands a little right of the middle of its tiles, so it leaves the stage in view. */
export const wallProj = (p: Proj): Proj => ({ ...p, cx: p.cx + 9, cy: p.cy + 4.5 });

// 5 x 7 dot letters: the bulb sign on the wish wall and the drones
const FONT: Record<string, string> = {
  '0': '01110100011000110001100011000101110', '1': '00100011000010000100001000010001110', '2': '01110100010000100010001000100011111',
  '3': '11110000010000101110000010000111110', '4': '00010001100101010010111110001000010', '5': '11111100001111000001000011000101110',
  '6': '01110100001000011110100011000101110', '7': '11111000010001000100010000100001000', '8': '01110100011000101110100011000101110',
  '9': '01110100011000101111000010000101110', A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110',
  E: '11111100001000011110100001000011111', G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '01110001000010000100001000010001110', K: '10001100101010011000101001001010001', N: '10001110011010110011100011000110001',
  P: '11110100011000111110100001000010000', R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110',
  U: '10001100011000110001100011000101110', W: '10001100011000110101101011101110001', Y: '10001100010101000100001000010000100',
};
/** Dots of a line of text: x from 0, y 0..6, and the width in dots. */
export function dots(text: string): { pts: [number, number][]; w: number } {
  const pts: [number, number][] = [];
  let x = 0;
  for (const ch of text) {
    const g = FONT[ch];
    if (g) for (let i = 0; i < 35; i++) if (g[i] === '1') pts.push([x + (i % 5), (i / 5) | 0]);
    x += g ? 6 : 3;
  }
  return { pts, w: Math.max(0, x - 1) };
}

/** World position of dot (dx, dy) of the wall's sign, which is `w` dots wide. */
export function signDot(p: Proj, dx: number, dy: number, w: number): { x: number; y: number } {
  const u = ((dx + 0.5) / w - 0.5) * 2 * (WALL.half - 0.14), z = WALL.sign1 - ((dy + 0.5) / 7) * (WALL.sign1 - WALL.sign0);
  return { x: projX(p, u, WALL.v), y: projY(p, u, WALL.v, z) };
}

export function drawNewYear(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number, p: Proj): void {
  ctx.fillStyle = alpha(COLORS.ink, 0.16);
  switch (o.ny!.part) {
    case 'tower': return tower(ctx, sky, detail, p);
    case 'stage': return stage(ctx, sky, detail, p);
    case 'wall': return wall(ctx, sky, detail, wallProj(p), o.ny!.year);
    case 'cocoa': return cart(ctx, sky, detail, p, '#c8453b', '#fff3e0', 0);
    case 'snacks': return cart(ctx, sky, detail, p, '#2f8f87', '#fff3e0', 1);
  }
}

/** Run `f` in the plane of a wall: x along it (px, to the viewer's right), y down. `side` l = +v face, r = +u face. */
export function onFace(ctx: CanvasRenderingContext2D, p: Proj, side: 'l' | 'r', u: number, v: number, z: number, f: () => void): void {
  ctx.save();
  ctx.translate(projX(p, u, v), projY(p, u, v, z));
  ctx.transform(0.5, side === 'l' ? 0.25 : -0.25, 0, 1, 0, 0);
  f();
  ctx.restore();
}

function tower(ctx: CanvasRenderingContext2D, sky: SkyState, detail: number, p: Proj): void {
  const body = material(sky, NY.navy), stone = material(sky, NY.stone), gold = material(sky, NY.trim), s = p.s;
  const T = TOWER;
  groundEllipse(ctx, p, 0.12, 0.12, 0, 0.62);
  ctx.fill();
  const slab = (h: number, z0: number, z1: number, m = stone) => box(ctx, p, -h, h, -h, h, z0, z1, m.top, m.l, m.r);
  slab(0.48, 0, 0.1);
  slab(0.42, 0.1, 0.34);
  slab(T.half, 0.34, T.shaft, body);
  // gold corners and tall windows up the shaft
  const e = T.half;
  for (const z of [0.95, 1.75]) box(ctx, p, -e, e + 0.02, -e, e + 0.02, z, z + 0.06, null, gold.l, gold.r);
  if (detail >= 1) {
    const lit = glassColor(sky, true, 1);
    for (const [z0, z1] of [[0.45, 0.86], [1.08, 1.66], [1.88, 2.42]] as const)
      for (const c of [-0.13, 0.13]) {
        fillPoly(ctx, p, [c - 0.05, e, z0, c + 0.05, e, z0, c + 0.05, e, z1, c - 0.05, e, z1], lit);
        fillPoly(ctx, p, [e, c - 0.05, z0, e, c + 0.05, z0, e, c + 0.05, z1, e, c - 0.05, z1], mix(lit, body.r, 0.25));
      }
  }
  // the clock room, wider than the shaft
  const r = T.roomHalf;
  slab(r + 0.05, T.shaft, T.shaft + 0.07, gold);
  slab(r, T.shaft + 0.07, T.room, stone);
  slab(r + 0.05, T.room, T.room + 0.06, gold);
  if (xmasOn()) snowTop(ctx, p, sky, -r - 0.05, r + 0.05, -r - 0.05, r + 0.05, T.room + 0.06);
  const mid = (T.shaft + 0.07 + T.room) / 2, face = mix('#fff6df', sky.palette.skyTop, 0.35 * sky.darkness * (1 - sky.glow * 0.8));
  for (const side of ['l', 'r'] as const)
    onFace(ctx, p, side, side === 'l' ? 0 : r, side === 'l' ? r : 0, mid, () => {
      const R = 0.29 * s;
      ctx.beginPath();
      ctx.arc(0, 0, R + 0.035 * s, 0, Math.PI * 2);
      ctx.fillStyle = side === 'l' ? gold.l : gold.r;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fillStyle = side === 'l' ? face : mix(face, NY.dark, 0.1);
      ctx.fill();
      if (detail < 1) return;
      ctx.strokeStyle = NY.dark;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, k = i % 3 ? 0.86 : 0.76;
        ctx.moveTo(Math.sin(a) * R * k, -Math.cos(a) * R * k);
        ctx.lineTo(Math.sin(a) * R * 0.95, -Math.cos(a) * R * 0.95);
      }
      ctx.stroke();
    });
  // roof and mast
  const z0 = T.room + 0.06, q = r - 0.04;
  fillPoly(ctx, p, [-q, q, z0, q, q, z0, 0, 0, T.roof], body.l);
  fillPoly(ctx, p, [q, q, z0, q, -q, z0, 0, 0, T.roof], body.r);
  const x = projX(p, 0, 0), yb = projY(p, 0, 0, T.roof - 0.03), yt = projY(p, 0, 0, T.mast);
  ctx.fillStyle = gold.r;
  ctx.fillRect(x - 1.6, yt, 3.2, yb - yt);
  ctx.fillStyle = gold.top;
  ctx.fillRect(x - 1.6, yt, 1.4, yb - yt);
}

function stage(ctx: CanvasRenderingContext2D, sky: SkyState, detail: number, p: Proj): void {
  const deck = material(sky, NY.deck), skirt = material(sky, NY.dark), drape = material(sky, NY.drape), metal = material(sky, '#8a90a8'), gold = material(sky, NY.trim);
  const { deck: d, wall: w, back: b } = STAGE;
  box(ctx, p, -1.42, 1.42, -0.94, 0.72, 0, d, deck.top, skirt.l, skirt.r);
  if (detail >= 1) {
    ctx.strokeStyle = alpha(deck.dark, 0.5);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let v = -0.7; v < 0.7; v += 0.24) {
      ctx.moveTo(projX(p, -1.42, v), projY(p, -1.42, v, d));
      ctx.lineTo(projX(p, 1.42, v), projY(p, 1.42, v, d));
    }
    ctx.stroke();
  }
  // the backdrop, in folds, under a truss
  box(ctx, p, -1.36, 1.36, b - 0.05, b, d, w, drape.top, drape.l, drape.r);
  if (detail >= 1)
    for (let i = 0; i < 11; i++) {
      const u = -1.3 + i * 0.245;
      fillPoly(ctx, p, [u, b, d, u + 0.1, b, d, u + 0.1, b, w, u, b, w], alpha(drape.dark, 0.35));
    }
  for (const u of [-1.4, 1.34]) box(ctx, p, u, u + 0.06, b - 0.06, b + 0.02, d, w + 0.2, metal.top, metal.l, metal.r);
  box(ctx, p, -1.4, 1.4, b - 0.04, b + 0.03, w + 0.12, w + 0.2, gold.top, gold.l, gold.r);
  // speakers either side, then the booth
  for (const u of [-1.3, 0.98]) {
    box(ctx, p, u, u + 0.32, b + 0.1, b + 0.4, d, d + 0.56, skirt.top, skirt.l, skirt.r);
    if (detail >= 1)
      onFace(ctx, p, 'l', u + 0.16, b + 0.4, d + 0.28, () => {
        ctx.fillStyle = metal.dark;
        for (const [y, r] of [[8, 6.5], [-9, 4]] as const) { ctx.beginPath(); ctx.arc(0, y, r, 0, Math.PI * 2); ctx.fill(); }
      });
  }
}

function wall(ctx: CanvasRenderingContext2D, sky: SkyState, detail: number, p: Proj, year: number): void {
  const wood = material(sky, '#8a5f3d'), cork = material(sky, '#d9b07c'), frame = material(sky, NY.navy), gold = material(sky, NY.trim);
  const { z0, z1, sign0, sign1, half: H, v } = WALL;
  box(ctx, p, -H, H, v - 0.1, v + 0.12, 0, 0.05, alpha(COLORS.ink, 0.14), alpha(COLORS.ink, 0), alpha(COLORS.ink, 0));
  for (const u of [-H, H - 0.08]) box(ctx, p, u, u + 0.08, v - 0.06, v + 0.02, 0, sign1 + 0.06, wood.top, wood.l, wood.r);
  box(ctx, p, -H, H, v - 0.04, v, z0, z1, frame.top, frame.l, frame.r);
  fillPoly(ctx, p, [-H + 0.06, v, z0 + 0.05, H - 0.06, v, z0 + 0.05, H - 0.06, v, z1 - 0.05, -H + 0.06, v, z1 - 0.05], cork.l);
  // the bulb sign: a dark board so the year reads by day too
  box(ctx, p, -H, H, v - 0.04, v, sign0 - 0.04, sign1 + 0.04, frame.top, frame.l, frame.r);
  const { pts, w } = dots(String(year));
  ctx.fillStyle = mix(gold.top, '#fff6d8', 0.45);
  for (const [dx, dy] of pts) {
    const q = signDot(p, dx, dy, w);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, detail >= 1 ? 1.75 : 2.1, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cart(ctx: CanvasRenderingContext2D, sky: SkyState, detail: number, p: Proj, stripe: string, pale: string, kind: number): void {
  const wood = material(sky, '#a8754a'), a = material(sky, stripe), b = material(sky, pale), dark = material(sky, NY.dark);
  groundEllipse(ctx, p, 0.06, 0.06, 0, 0.42);
  ctx.fill();
  box(ctx, p, -0.32, 0.3, -0.2, 0.2, 0.12, 0.36, wood.top, wood.l, wood.r);
  if (detail >= 1) {
    ctx.fillStyle = dark.base;
    for (const u of [-0.18, 0.18]) {
      ctx.beginPath();
      ctx.ellipse(projX(p, u, 0.22), projY(p, u, 0.22, 0.09), 4, 5.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // what's on the counter: mugs, or dumplings on a tray
    for (let i = 0; i < 4; i++) {
      const u = -0.2 + i * 0.13;
      ctx.fillStyle = kind ? mix('#f3d9a0', sky.palette.skyTop, 0.3 * sky.darkness) : b.top;
      ctx.beginPath();
      ctx.arc(projX(p, u, 0.08), projY(p, u, 0.08, 0.4), kind ? 2.6 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = wood.dark;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const [u, v] of [[-0.3, 0.18], [0.28, 0.18], [0.28, -0.18]] as const) {
    ctx.moveTo(projX(p, u, v), projY(p, u, v, 0.34));
    ctx.lineTo(projX(p, u, v), projY(p, u, v, 0.74));
  }
  ctx.stroke();
  // striped awning
  const n = 6;
  for (let i = 0; i < n; i++) {
    const u0 = -0.4 + (i * 0.78) / n, u1 = u0 + 0.78 / n, m = i % 2 ? b : a;
    fillPoly(ctx, p, [u0, -0.28, 0.84, u1, -0.28, 0.84, u1, 0.3, 0.7, u0, 0.3, 0.7], m.top);
    fillPoly(ctx, p, [u0, 0.3, 0.7, u1, 0.3, 0.7, u1, 0.3, 0.62, u0, 0.3, 0.62], m.l);
  }
}
