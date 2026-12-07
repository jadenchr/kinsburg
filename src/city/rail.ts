// The elevated railway: a viaduct on the ring-1 arterial roads with four stations, and two trains.
//
// • The viaduct and the stations are ordinary depth-sorted draw-list objects (ObjKind 'rail', one per
//   tile, added by addRail() from model.ts), so houses in front cover them and they cover whatever is
//   behind, with no special cases. They are painted into the chunk canvases like everything else.
// • A station tile is two objects: its base (deck, platform, stairs) and its top (posts, canopy, sign).
//   The split lets a train that stops under the canopy be repainted by the top without the flat
//   platform painting over its body.
// • The trains are drawn fresh every frame (createTrains), above the chunks, with the same `front`
//   repaint trick the sim overlay uses: whatever stands in front of a car is painted over it again.
// • Everything is a pure function of the clock: seconds since the reel started, or Date.now() live, so
//   every visitor sees the same trains in the same place.
import { COLORS, alpha, mix, type SkyState } from '../theme';
import type { CityData } from '../types';
import { HH, HW, fillPoly, glassColor, hash, projX, projY, wallMat, material, box, type Proj } from './iso';
import type { Look } from './ground';
import type { Obj } from './model';
import { snowMat, snowTop, xmasOn } from './xmas';

// ── geometry ─────────────────────────────────────────────────────────────────────────────────────
/** viaduct heights above the ground, in tiles (0.4 tile = 26 px, clear of roads and cars) */
const Z0 = 0.33;
const Z1 = 0.4;
/** half the deck width, tiles */
const WD = 0.42;
/** distance of each track from the road's centre line, tiles */
const LANE = 0.24;
/** the tile's neighbours on the loop: bits */
const E = 1, W = 2, N = 4, S = 8;
const STATION_COLORS = ['#d8423a', '#2f9e5b', '#2f78d1', '#e2a52c'];

type Pt = [number, number];

export interface RailStation {
  id: string;
  name: string;
  x: number;
  y: number;
  /** the line runs along x ('u') or along y ('v') here */
  axis: 'u' | 'v';
  color: string;
  index: number;
}

interface Walker {
  pts: Pt[];
  cum: number[];
  len: number;
}

export interface RailGeom {
  /** every tile of the loop in order, with the sides it joins */
  tiles: { x: number; y: number; m: number }[];
  stations: RailStation[];
  /** the two tracks, as closed polygons in tile units (tile centres are at x + .5) */
  fwd: Walker;
  rev: Walker;
  /** rails and ballast strips of each track, for the per-tile clipping */
  rings: { pts: Pt[]; kind: 'rail' | 'strip' }[];
  /** the train schedule for each track, arclengths of the stations */
  stopsFwd: number[];
  stopsRev: number[];
}

/** Which part of the railway a draw-list object is. */
export interface RailPart {
  geom: RailGeom;
  part: 'deck' | 'base' | 'top';
  m: number;
  /** a station tile: which station, and where along the platform (-2..2) */
  station?: RailStation;
  k?: number;
}

function walker(pts: Pt[]): Walker {
  const cum = [0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    cum.push(cum[i] + Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]));
  }
  return { pts, cum, len: cum[pts.length] };
}

/** The loop's four corners pushed `o` tiles toward (+) or away from (-) its centre. */
function ring(corners: Pt[], o: number): Pt[] {
  const cx = corners.reduce((s, c) => s + c[0], 0) / corners.length + 0.5;
  const cy = corners.reduce((s, c) => s + c[1], 0) / corners.length + 0.5;
  return corners.map(([x, y]) => [x + 0.5 + Math.sign(cx - x - 0.5) * o, y + 0.5 + Math.sign(cy - y - 0.5) * o] as Pt);
}

/** Arclength along a track of the point nearest (x, y). */
function arcOf(w: Walker, x: number, y: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < w.pts.length; i++) {
    const a = w.pts[i], b = w.pts[(i + 1) % w.pts.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    const d = (a[0] + dx * t - x) ** 2 + (a[1] + dy * t - y) ** 2;
    if (d < bd) {
      bd = d;
      best = w.cum[i] + t * Math.sqrt(l2);
    }
  }
  return best;
}

const geomCache = new WeakMap<object, RailGeom | null>();

/** Everything about the railway that depends only on the data (null when the city has none). */
export function railGeomOf(data: CityData): RailGeom | null {
  const rail = data.rail;
  if (!rail || rail.loop.length < 3) return null;
  if (geomCache.has(rail)) return geomCache.get(rail)!;
  const corners = rail.loop.map(([x, y]) => [x, y] as Pt);
  const tiles: RailGeom['tiles'] = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
    if ((dx && dy) || (!dx && !dy)) {
      geomCache.set(rail, null);
      return null; // not a rectilinear loop
    }
    for (let x = a[0], y = a[1]; x !== b[0] || y !== b[1]; x += dx, y += dy) tiles.push({ x, y, m: 0 });
  }
  const bit = (dx: number, dy: number) => (dx > 0 ? E : dx < 0 ? W : dy < 0 ? N : S);
  tiles.forEach((t, i) => {
    const p = tiles[(i + tiles.length - 1) % tiles.length], n = tiles[(i + 1) % tiles.length];
    t.m = bit(p.x - t.x, p.y - t.y) | bit(n.x - t.x, n.y - t.y);
  });
  const stations: RailStation[] = rail.stations.map((s, index) => {
    const t = tiles.find((q) => q.x === s.x && q.y === s.y);
    return { id: s.id, name: s.name, x: s.x, y: s.y, axis: t && t.m & (N | S) && !(t.m & (E | W)) ? 'v' : 'u', color: STATION_COLORS[index % STATION_COLORS.length], index };
  });
  const fwd = walker(ring(corners, LANE));
  const revPts = ring(corners, -LANE).reverse();
  const rev = walker(revPts);
  const rings: RailGeom['rings'] = [];
  for (const o of [LANE, -LANE]) {
    rings.push({ pts: ring(corners, o + 0.05), kind: 'rail' }, { pts: ring(corners, o - 0.05), kind: 'rail' }, { pts: ring(corners, o), kind: 'strip' });
  }
  const stops = (w: Walker) => stations.map((s) => arcOf(w, s.x + 0.5, s.y + 0.5)).sort((a, b) => a - b);
  const g: RailGeom = { tiles, stations, fwd, rev, rings, stopsFwd: stops(fwd), stopsRev: stops(rev) };
  geomCache.set(rail, g);
  return g;
}

// ── draw-list objects ────────────────────────────────────────────────────────────────────────────
type AddObj = (o: Omit<Obj, 'minX' | 'maxX' | 'minY' | 'maxY' | 'depth'>, solid: boolean) => number;

/**
 * Add the viaduct and the stations to the model's draw list, one object per tile. Returns the tiles it
 * covers, so the model keeps trees and street lamps off them. Tiles already taken by a building are left alone.
 */
export function addRail(data: CityData, W_: number, H_: number, occ: Int32Array, add: AddObj): Set<number> {
  const out = new Set<number>();
  const g = railGeomOf(data);
  if (!g) return out;
  for (const t of g.tiles) {
    if (t.x < 0 || t.y < 0 || t.x >= W_ || t.y >= H_) continue;
    const i = t.y * W_ + t.x;
    if (occ[i] >= 0) continue;
    out.add(i);
    const seed = (hash(t.x, t.y, 31) * 1e6) | 0;
    let station: RailStation | undefined;
    let k = 0;
    for (const s of g.stations) {
      const d = s.axis === 'u' ? t.x - s.x : t.y - s.y;
      if (Math.abs(d) <= 2 && (s.axis === 'u' ? t.y === s.y : t.x === s.x)) {
        station = s;
        k = d;
      }
    }
    const part = (p: RailPart['part']): RailPart => ({ geom: g, part: p, m: t.m, station, k });
    add({ kind: 'rail', x: t.x, y: t.y, w: 1, h: 1, seed, height: station ? 40 : 31, reach: station && k === 0 ? 14 : 8, rail: part(station ? 'base' : 'deck') }, false);
    if (station && Math.abs(k) <= 1) add({ kind: 'rail', x: t.x, y: t.y, w: 1, h: 1, seed, height: 80, reach: 10, rail: part('top') }, false);
  }
  return out;
}

const tileProj = (x: number, y: number): Proj => ({ cx: (x + 0.5 - (y + 0.5)) * HW, cy: (x + 0.5 + y + 0.5) * HH, s: 64 });

/** Maps (along, across, z) of a straight piece of line to (u, v, z) tile coordinates. */
const mapAx = (ax: 'u' | 'v', c: readonly number[]): number[] => {
  const o: number[] = [];
  for (let i = 0; i < c.length; i += 3) ax === 'u' ? o.push(c[i], c[i + 1], c[i + 2]) : o.push(c[i + 1], c[i], c[i + 2]);
  return o;
};

/** Pieces of a wall side [lo, hi] that an arm leaving that side at right angles does not interrupt. */
const spans = (lo: number, hi: number, blocked: boolean): [number, number][] => {
  if (!blocked) return [[lo, hi]];
  const r: [number, number][] = [];
  if (lo < -WD - 1e-6) r.push([lo, -WD]);
  if (hi > WD + 1e-6) r.push([WD, hi]);
  return r;
};

/** Paint one railway object into a chunk canvas (called in the model's depth order). */
export function drawRailPart(ctx: CanvasRenderingContext2D, o: Obj, look: Look, detail: number): void {
  const rp = o.rail;
  if (!rp) return;
  const sky = look.sky;
  const p = tileProj(o.x, o.y);
  if (rp.part === 'top') return drawStationTop(ctx, p, sky, detail, rp);
  const pal = sky.palette;
  const xm = xmasOn();
  const conc = wallMat(sky, '#d2ccc0');
  const snow = xm ? snowMat(sky) : null;
  const deckTop = snow ? mix(conc.top, snow.top, 0.38) : conc.top;
  const m = rp.m;
  const hasE = !!(m & E), hasW = !!(m & W), hasN = !!(m & N), hasS = !!(m & S);
  const horiz = hasE || hasW, vert = hasN || hasS;
  const uL = hasW ? -0.5 : -WD, uR = hasE ? 0.5 : WD, vT = hasN ? -0.5 : -WD, vB = hasS ? 0.5 : WD;
  const st = rp.station, k = rp.k ?? 0;
  const ax = st?.axis ?? 'u';

  // shadow on the ground
  ctx.fillStyle = alpha(pal.edge, 0.2 * (1 - 0.5 * sky.darkness));
  if (horiz) fillPoly(ctx, p, [uL, -WD + 0.04, 0, uR, -WD + 0.04, 0, uR, WD + 0.1, 0, uL, WD + 0.1, 0], ctx.fillStyle);
  if (vert) fillPoly(ctx, p, [-WD + 0.04, vT, 0, WD + 0.1, vT, 0, WD + 0.1, vB, 0, -WD + 0.04, vB, 0], ctx.fillStyle);

  // stairs down from the deck to the road side, at the middle of a station
  if (st && k === 0 && rp.part === 'base') drawStairs(ctx, p, sky, ax);

  // a pillar under every other tile and under every corner and station tile
  if (detail >= 1 && ((o.x + o.y) % 2 === 0 || (horiz && vert) || st)) {
    const pm = wallMat(sky, '#a9a396');
    if (horiz && !vert) box(ctx, p, -0.09, 0.09, -0.07, 0.07, 0, Z0 - 0.05, pm.top, pm.l, pm.r);
    else box(ctx, p, -0.09, 0.09, -0.09, 0.09, 0, Z0 - 0.05, pm.top, pm.l, pm.r);
    if (horiz && !vert) box(ctx, p, -0.1, 0.1, -0.32, 0.32, Z0 - 0.06, Z0, pm.top, pm.l, pm.r);
    else box(ctx, p, -0.32, 0.32, -0.1, 0.1, Z0 - 0.06, Z0, pm.top, pm.l, pm.r);
  }

  // the slab's visible sides, then its top
  const frontV = horiz ? spans(uL, uR, hasS) : []; // wall facing +v
  const backV = horiz ? spans(uL, uR, hasN) : [];
  const frontU = vert ? spans(vT, vB, hasE) : []; // wall facing +u
  const backU = vert ? spans(vT, vB, hasW) : [];
  for (const [a, b] of frontV) fillPoly(ctx, p, [a, WD, Z0, b, WD, Z0, b, WD, Z1, a, WD, Z1], conc.l);
  for (const [a, b] of frontU) fillPoly(ctx, p, [WD, a, Z0, WD, b, Z0, WD, b, Z1, WD, a, Z1], conc.r);
  if (horiz) fillPoly(ctx, p, [uL, -WD, Z1, uR, -WD, Z1, uR, WD, Z1, uL, WD, Z1], deckTop);
  if (vert) fillPoly(ctx, p, [-WD, vT, Z1, WD, vT, Z1, WD, vB, Z1, -WD, vB, Z1], deckTop);

  // the low back wall of the deck, whose inside face shows
  const kerb = snow ? mix(conc.top, snow.top, 0.7) : mix(conc.top, '#ffffff', 0.25);
  if (detail >= 1) {
    for (const [a, b] of backV) {
      fillPoly(ctx, p, [a, -WD + 0.04, Z1, b, -WD + 0.04, Z1, b, -WD + 0.04, Z1 + 0.07, a, -WD + 0.04, Z1 + 0.07], conc.l);
      fillPoly(ctx, p, [a, -WD, Z1 + 0.07, b, -WD, Z1 + 0.07, b, -WD + 0.04, Z1 + 0.07, a, -WD + 0.04, Z1 + 0.07], kerb);
    }
    for (const [a, b] of backU) {
      fillPoly(ctx, p, [-WD + 0.04, a, Z1, -WD + 0.04, b, Z1, -WD + 0.04, b, Z1 + 0.07, -WD + 0.04, a, Z1 + 0.07], conc.r);
      fillPoly(ctx, p, [-WD, a, Z1 + 0.07, -WD, b, Z1 + 0.07, -WD + 0.04, b, Z1 + 0.07, -WD + 0.04, a, Z1 + 0.07], kerb);
    }
  }

  // tracks: ballast strips, two rails each, sleepers
  if (detail >= 1) drawTracks(ctx, p, sky, rp.geom, o.x, o.y, detail, deckTop);

  // the island platform between the two tracks
  if (st && rp.part === 'base') drawPlatform(ctx, p, sky, st, k);

  // the near parapet, last, in front of everything on the deck
  if (detail >= 1) {
    for (const [a, b] of frontV) {
      fillPoly(ctx, p, [a, WD, Z1, b, WD, Z1, b, WD, Z1 + 0.07, a, WD, Z1 + 0.07], conc.l);
      fillPoly(ctx, p, [a, WD - 0.04, Z1 + 0.07, b, WD - 0.04, Z1 + 0.07, b, WD, Z1 + 0.07, a, WD, Z1 + 0.07], kerb);
    }
    for (const [a, b] of frontU) {
      fillPoly(ctx, p, [WD, a, Z1, WD, b, Z1, WD, b, Z1 + 0.07, WD, a, Z1 + 0.07], conc.r);
      fillPoly(ctx, p, [WD - 0.04, a, Z1 + 0.07, WD - 0.04, b, Z1 + 0.07, WD, b, Z1 + 0.07, WD, a, Z1 + 0.07], kerb);
    }
  }

  // a lamp on the far edge every few tiles, lit at night
  if (detail >= 2 && !st && !(horiz && vert) && (o.x + o.y) % 4 === 1) {
    const ix = horiz ? 0 : -WD + 0.02, iy = horiz ? -WD + 0.02 : 0;
    const x = projX(p, ix, iy), y0 = projY(p, ix, iy, Z1 + 0.07), y1 = projY(p, ix, iy, Z1 + 0.34);
    ctx.strokeStyle = mix(pal.edge, '#8d95a6', 0.5);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    glowDot(ctx, x, y1, sky, 1.8, 7);
  }
}

/** A small lamp: a bright dot and, when it's dark, a soft halo. */
function glowDot(ctx: CanvasRenderingContext2D, x: number, y: number, sky: SkyState, r: number, halo: number): void {
  if (sky.glow > 0.05) {
    ctx.fillStyle = alpha(COLORS.glow, 0.2 * sky.glow);
    ctx.beginPath();
    ctx.arc(x, y, halo, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = sky.glow > 0.05 ? mix('#cfd3df', COLORS.glow, Math.min(1, sky.glow * 1.2)) : '#cfd3df';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Segments of the track polygons inside tile (x, y), in the tile's own (u, v) coordinates. */
function segmentsIn(geom: RailGeom, x: number, y: number, kind: 'rail' | 'strip'): { ax: 'u' | 'v'; c: number; a0: number; a1: number }[] {
  const out: { ax: 'u' | 'v'; c: number; a0: number; a1: number }[] = [];
  const cx = x + 0.5, cy = y + 0.5;
  for (const r of geom.rings) {
    if (r.kind !== kind) continue;
    for (let i = 0; i < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length];
      if (Math.abs(a[1] - b[1]) < 1e-9) {
        const v = a[1] - cy;
        const lo = Math.max(-0.5, Math.min(a[0], b[0]) - cx), hi = Math.min(0.5, Math.max(a[0], b[0]) - cx);
        if (Math.abs(v) <= 0.5 && hi > lo) out.push({ ax: 'u', c: v, a0: lo, a1: hi });
      } else {
        const u = a[0] - cx;
        const lo = Math.max(-0.5, Math.min(a[1], b[1]) - cy), hi = Math.min(0.5, Math.max(a[1], b[1]) - cy);
        if (Math.abs(u) <= 0.5 && hi > lo) out.push({ ax: 'v', c: u, a0: lo, a1: hi });
      }
    }
  }
  return out;
}

function drawTracks(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, geom: RailGeom, x: number, y: number, detail: number, deckTop: string): void {
  const pal = sky.palette;
  const z = Z1 + 0.004;
  // ballast: a darker strip under each track
  const ballast = mix(deckTop, pal.edge, 0.3);
  const hw = 0.085;
  for (const s of segmentsIn(geom, x, y, 'strip')) {
    const a0 = Math.max(-0.5, s.a0 - hw), a1 = Math.min(0.5, s.a1 + hw);
    const c0 = s.c - hw, c1 = s.c + hw;
    fillPoly(ctx, p, mapAx(s.ax, [a0, c0, z, a1, c0, z, a1, c1, z, a0, c1, z]), ballast);
  }
  // sleepers
  if (detail >= 2) {
    ctx.strokeStyle = mix(ballast, '#5a4a3a', 0.45);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const s of segmentsIn(geom, x, y, 'strip')) {
      for (let a = -0.4; a <= 0.41; a += 0.2) {
        if (a < s.a0 - 1e-6 || a > s.a1 + 1e-6) continue;
        const [u0, v0, u1, v1] = s.ax === 'u' ? [a, s.c - 0.075, a, s.c + 0.075] : [s.c - 0.075, a, s.c + 0.075, a];
        ctx.moveTo(projX(p, u0, v0), projY(p, u0, v0, z));
        ctx.lineTo(projX(p, u1, v1), projY(p, u1, v1, z));
      }
    }
    ctx.stroke();
  }
  // the rails
  ctx.strokeStyle = mix('#a3a9b8', pal.skyTop, 0.5 * sky.darkness);
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (const s of segmentsIn(geom, x, y, 'rail')) {
    const [u0, v0, u1, v1] = s.ax === 'u' ? [s.a0, s.c, s.a1, s.c] : [s.c, s.a0, s.c, s.a1];
    ctx.moveTo(projX(p, u0, v0), projY(p, u0, v0, z));
    ctx.lineTo(projX(p, u1, v1), projY(p, u1, v1, z));
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** A solid stair block stepping down from the deck's near edge to the ground. */
function drawStairs(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, ax: 'u' | 'v'): void {
  const m = wallMat(sky, '#c9c2b4');
  const snow = xmasOn() ? snowMat(sky) : null;
  const top = snow ? mix(m.top, snow.top, 0.4) : m.top;
  const n = 6, run = 0.085;
  // nearest steps last: depth grows with the across coordinate
  for (let i = n - 1; i >= 0; i--) {
    const c0 = WD + i * run - (i === 0 ? 0.04 : 0), c1 = WD + (i + 1) * run;
    const z = Z1 - ((i + 1) / (n + 0.5)) * Z1;
    const [u0, u1, v0, v1] = ax === 'u' ? [-0.14, 0.14, c0, c1] : [c0, c1, -0.14, 0.14];
    box(ctx, p, u0, u1, v0, v1, 0, z, top, m.l, m.r);
  }
  // a hand rail along the steps
  ctx.strokeStyle = mix(sky.palette.edge, '#9aa1b2', 0.6);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (const side of [-0.14, 0.14]) {
    const [ua, va, ub, vb] = ax === 'u' ? [side, WD, side, WD + n * run] : [WD, side, WD + n * run, side];
    ctx.moveTo(projX(p, ua, va), projY(p, ua, va, Z1 + 0.1));
    ctx.lineTo(projX(p, ub, vb), projY(p, ub, vb, 0.1));
  }
  ctx.stroke();
}

function drawPlatform(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, st: RailStation, k: number): void {
  const pm = wallMat(sky, '#e4dfd3');
  const snow = xmasOn() ? snowMat(sky) : null;
  const top = snow ? mix(pm.top, snow.top, 0.45) : pm.top;
  const z0 = Z1, z1 = Z1 + 0.07, w = 0.13;
  const ax = st.axis;
  // the faces: the side facing +across, the end facing +along at the last tile
  const side = ax === 'u' ? pm.l : pm.r, end = ax === 'u' ? pm.r : pm.l;
  fillPoly(ctx, p, mapAx(ax, [-0.5, w, z0, 0.5, w, z0, 0.5, w, z1, -0.5, w, z1]), side);
  if (k === 2) fillPoly(ctx, p, mapAx(ax, [0.5, -w, z0, 0.5, w, z0, 0.5, w, z1, 0.5, -w, z1]), end);
  fillPoly(ctx, p, mapAx(ax, [-0.5, -w, z1, 0.5, -w, z1, 0.5, w, z1, -0.5, w, z1]), top);
  // yellow safety lines on both edges
  const line = mix('#e8b630', sky.palette.skyTop, 0.4 * sky.darkness);
  for (const c of [-w + 0.015, w - 0.035]) fillPoly(ctx, p, mapAx(ax, [-0.5, c, z1 + 0.002, 0.5, c, z1 + 0.002, 0.5, c + 0.02, z1 + 0.002, -0.5, c + 0.02, z1 + 0.002]), line);
}

/** Posts, canopy and sign of a station, drawn after its base and repainted over trains that stop under it. */
function drawStationTop(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, detail: number, rp: RailPart): void {
  const st = rp.station!;
  const k = rp.k ?? 0;
  const ax = st.axis;
  const col = material(sky, st.color);
  const post = wallMat(sky, '#b9b3a6');
  const zr = Z1 + 0.07 + 0.55;
  // posts on the platform's centre line
  const pb = (a0: number, a1: number, b0: number, b1: number, z0: number, z1: number) => {
    const [u0, u1, v0, v1] = ax === 'u' ? [a0, a1, b0, b1] : [b0, b1, a0, a1];
    box(ctx, p, u0, u1, v0, v1, z0, z1, post.top, post.l, post.r);
  };
  pb(-0.03, 0.03, -0.03, 0.03, Z1 + 0.07, zr);
  // the canopy slab: coloured fascia on the side facing +across, snow on top at Christmas
  const roofTop = mix(col.top, '#ffffff', 0.3 - 0.2 * sky.darkness);
  const side = ax === 'u' ? col.l : col.r, end = ax === 'u' ? col.r : col.l;
  const zt = zr + 0.06;
  fillPoly(ctx, p, mapAx(ax, [-0.5, 0.28, zr, 0.5, 0.28, zr, 0.5, 0.28, zt, -0.5, 0.28, zt]), side);
  if (k === 1) fillPoly(ctx, p, mapAx(ax, [0.5, -0.28, zr, 0.5, 0.28, zr, 0.5, 0.28, zt, 0.5, -0.28, zt]), end);
  fillPoly(ctx, p, mapAx(ax, [-0.5, -0.28, zt, 0.5, -0.28, zt, 0.5, 0.28, zt, -0.5, 0.28, zt]), roofTop);
  if (xmasOn()) {
    const [u0, u1, v0, v1] = ax === 'u' ? [-0.5, 0.5, -0.28, 0.28] : [-0.28, 0.28, -0.5, 0.5];
    snowTop(ctx, p, sky, u0, u1, v0, v1, zt, 0.025);
  }
  // under-canopy lamps and Christmas bulbs along the fascia
  if (detail >= 1) {
    for (const a of [-0.25, 0.25]) {
      const [u, v] = ax === 'u' ? [a, 0] : [0, a];
      if (sky.glow > 0.05) {
        ctx.fillStyle = alpha(COLORS.glow, 0.5 * sky.glow);
        ctx.beginPath();
        ctx.arc(projX(p, u, v), projY(p, u, v, zr - 0.03), 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (detail >= 2 && xmasOn()) {
    const cols = ['#e5483c', '#f3c63c', '#3fb15c', '#4f8ee8'];
    for (let i = 0; i < 6; i++) {
      const a = -0.5 + (i + 0.5) / 6;
      const [u, v] = ax === 'u' ? [a, 0.285] : [0.285, a];
      const x = projX(p, u, v), y = projY(p, u, v, zr + 0.015);
      if (sky.glow > 0.05) {
        ctx.fillStyle = alpha(cols[(i + k + 8) % 4], 0.3 * sky.glow);
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = cols[(i + k + 8) % 4];
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // the sign board over the middle of the station
  if (k === 0) {
    const lit = sky.glow > 0.05;
    const face = lit ? mix(st.color, COLORS.glow, 0.25 * sky.glow) : col.base;
    const zb = zt + 0.24;
    const bR = ax === 'u' ? col.r : col.l;
    pb(-0.03, 0.03, -0.03, 0.03, zt, zt + 0.03);
    // board: thin box along the line, facing +across
    fillPoly(ctx, p, mapAx(ax, [-0.27, 0.02, zt + 0.03, 0.27, 0.02, zt + 0.03, 0.27, 0.02, zb, -0.27, 0.02, zb]), face);
    fillPoly(ctx, p, mapAx(ax, [-0.27, -0.02, zb, 0.27, -0.02, zb, 0.27, 0.02, zb, -0.27, 0.02, zb]), mix(face, '#ffffff', 0.35));
    fillPoly(ctx, p, mapAx(ax, [0.27, -0.02, zt + 0.03, 0.27, 0.02, zt + 0.03, 0.27, 0.02, zb, 0.27, -0.02, zb]), bR);
    if (detail >= 2) {
      // the name, white on the colour, slanted onto the board's face
      const name = st.name.replace(/ Station$/, '').toUpperCase();
      const [u0, v0] = ax === 'u' ? [-0.25, 0.02] : [0.02, 0.25];
      const x0 = projX(p, u0, v0), y0 = projY(p, u0, v0, zb - 0.045);
      ctx.save();
      ctx.translate(x0, y0);
      ctx.transform(0.894, ax === 'u' ? 0.447 : -0.447, 0, 1, 0, 0);
      ctx.font = '700 5.6px system-ui, sans-serif';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = lit ? '#fff7e0' : '#ffffff';
      ctx.fillText(name, 0, 0, 30);
      ctx.restore();
    }
  }
}

// ── trains ───────────────────────────────────────────────────────────────────────────────────────
/** seconds a train waits at each station */
const DWELL = 7;
/** average speed between stations, tiles per second: a lap takes about 2.5 minutes */
const SPEED = 2;
const PITCH = 0.9;
/** half-length and half-width of a car, tiles */
const CL = 0.42, CW = 0.1;
const CZ0 = Z1 + 0.035, CZ1 = CZ0 + 0.3;

interface Train {
  w: Walker;
  stops: number[];
  /** seconds into the schedule at t = 0 */
  phase: number;
  cars: number;
  body: string;
  accent: string;
}

const ease = (u: number) => u * u * (3 - 2 * u);
const wrap = (x: number, m: number) => ((x % m) + m) % m;

/** Where a train is on its track `tt` seconds into its schedule: arclength, and whether it is standing. */
function schedule(tr: Train, tt: number): { d: number; stopped: boolean } {
  const n = tr.stops.length;
  const legs: { d0: number; len: number; move: number }[] = [];
  let period = 0;
  for (let i = 0; i < n; i++) {
    const d0 = tr.stops[i], d1 = i + 1 < n ? tr.stops[i + 1] : tr.stops[0] + tr.w.len;
    const len = d1 - d0;
    legs.push({ d0, len, move: len / SPEED });
    period += DWELL + len / SPEED;
  }
  let t = wrap(tt, period);
  for (const l of legs) {
    if (t < DWELL) return { d: l.d0, stopped: true };
    t -= DWELL;
    if (t < l.move) return { d: l.d0 + l.len * ease(t / l.move), stopped: false };
    t -= l.move;
  }
  return { d: tr.stops[0], stopped: true };
}

/** The point, heading and tile of a track at arclength d. */
function pointAt(w: Walker, d: number): { x: number; y: number; dx: number; dy: number } {
  d = wrap(d, w.len);
  let i = 0;
  while (i < w.pts.length - 1 && d >= w.cum[i + 1]) i++;
  const a = w.pts[i], b = w.pts[(i + 1) % w.pts.length];
  const l = w.cum[i + 1] - w.cum[i] || 1;
  const f = (d - w.cum[i]) / l;
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, dx: Math.sign(b[0] - a[0]), dy: Math.sign(b[1] - a[1]) };
}

export interface TrainView {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}
export type TrainFront = (tx: number, ty: number, cx: number, cy: number, hw: number, hh: number) => void;

export interface Trains {
  setData(data: CityData | null): void;
  draw(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: TrainView, o: { reel: boolean; still: boolean; front: TrainFront }): void;
}

/** Seconds that fix the trains' positions: the reel's own clock, or the wall clock so all visitors agree. */
const clockSeconds = (t: number, reel: boolean, still: boolean) => (still ? 30 : reel ? t / 1000 : Date.now() / 1000);

export function createTrains(): Trains {
  let geom: RailGeom | null = null;
  let trains: Train[] = [];
  return {
    setData(data) {
      geom = data ? railGeomOf(data) : null;
      trains = [];
      if (!geom) return;
      const g = geom;
      const lap = (w: Walker, stops: number[]) => stops.reduce((s, d, i) => s + DWELL + ((i + 1 < stops.length ? stops[i + 1] : stops[0] + w.len) - d) / SPEED, 0);
      trains = [
        { w: g.fwd, stops: g.stopsFwd, phase: 2, cars: 4, body: '#d8423a', accent: '#f6f1e4' },
        { w: g.rev, stops: g.stopsRev, phase: lap(g.rev, g.stopsRev) / 4 + 2, cars: 3, body: '#2f8f55', accent: '#f6f1e4' },
      ];
    },
    draw(ctx, sky, t, S, v, o) {
      if (!geom || !trains.length || S < 0.18) return;
      const sec = clockSeconds(t, o.reel, o.still);
      const cars: { x: number; y: number; dx: number; dy: number; tr: Train; i: number; head: boolean; stopped: boolean }[] = [];
      for (const tr of trains) {
        const { d, stopped } = schedule(tr, sec + tr.phase);
        for (let i = 0; i < tr.cars; i++) {
          const pt = pointAt(tr.w, d + ((tr.cars - 1) / 2 - i) * PITCH);
          const wx = (pt.x - pt.y) * HW, wy = (pt.x + pt.y) * HH;
          if (wx < v.minX - 60 || wx > v.maxX + 60 || wy < v.minY - 40 || wy > v.maxY + 100) continue;
          cars.push({ ...pt, tr, i, head: i === 0, stopped });
        }
      }
      cars.sort((a, b) => a.x + a.y - (b.x + b.y));
      // headlight beams first, so the cars cover their own origin
      if (sky.glow > 0.05 && S >= 0.35) for (const c of cars) if (c.head) drawBeam(ctx, sky, c);
      const detail = S >= 0.9 ? 2 : S >= 0.4 ? 1 : 0;
      for (const c of cars) {
        drawCar(ctx, sky, c, detail);
        if (S >= 0.4) {
          const px = (c.x - c.y) * HW, py = (c.x + c.y) * HH;
          o.front(Math.floor(c.x), Math.floor(c.y), px, py - 22, 22, 30);
        }
      }
    },
  };
}

function drawBeam(ctx: CanvasRenderingContext2D, sky: SkyState, c: { x: number; y: number; dx: number; dy: number }): void {
  const ax = c.dx ? 'u' : 'v';
  const dir = ax === 'u' ? c.dx : c.dy;
  const p: Proj = { cx: (c.x - c.y) * HW, cy: (c.x + c.y) * HH, s: 64 };
  const a0 = (CL + 0.05) * dir, a1 = (CL + 1.5) * dir;
  const [u0, v0] = ax === 'u' ? [a0, 0] : [0, a0];
  const [u1, v1] = ax === 'u' ? [a1, 0] : [0, a1];
  const x0 = projX(p, u0, v0), y0 = projY(p, u0, v0, Z1 + 0.04);
  const x1 = projX(p, u1, v1), y1 = projY(p, u1, v1, Z1 + 0.04);
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, alpha(COLORS.glow, 0.5 * sky.glow));
  g.addColorStop(1, alpha(COLORS.glow, 0));
  ctx.fillStyle = g;
  const wdt = 5;
  ctx.beginPath();
  ctx.moveTo(x0, y0 - 1);
  ctx.lineTo(x1, y1 - 3 - wdt);
  ctx.lineTo(x1, y1 + 3 + wdt);
  ctx.lineTo(x0, y0 + 1);
  ctx.closePath();
  ctx.fill();
}

/** One car: a box with a lit window band, a stripe, a roof, headlights at the nose and red lights at the tail. */
function drawCar(ctx: CanvasRenderingContext2D, sky: SkyState, c: { x: number; y: number; dx: number; dy: number; tr: Train; i: number; head: boolean }, detail: number): void {
  const ax: 'u' | 'v' = c.dx ? 'u' : 'v';
  const dir = ax === 'u' ? c.dx : c.dy;
  const p: Proj = { cx: (c.x - c.y) * HW, cy: (c.x + c.y) * HH, s: 64 };
  const mat = material(sky, c.tr.body);
  const side = ax === 'u' ? mat.l : mat.r, endC = ax === 'u' ? mat.r : mat.l;
  const poly = (pts: number[], color: string) => fillPoly(ctx, p, mapAx(ax, pts), color);
  const window = glassColor(sky, true, 1);
  const lit = sky.glow > 0.05;
  const L = CL, W_ = CW;
  // the long side facing +across
  poly([-L, W_, CZ0, L, W_, CZ0, L, W_, CZ1, -L, W_, CZ1], side);
  // the end facing +along: the nose when the train heads that way, else the tail
  poly([L, -W_, CZ0, L, W_, CZ0, L, W_, CZ1, L, -W_, CZ1], endC);
  poly([-L, -W_, CZ1, L, -W_, CZ1, L, W_, CZ1, -L, W_, CZ1], mix(mat.top, '#ffffff', 0.18));
  if (detail >= 1) {
    // stripe along the skirt, and the window band
    poly([-L, W_ + 0.001, CZ0 + 0.03, L, W_ + 0.001, CZ0 + 0.03, L, W_ + 0.001, CZ0 + 0.075, -L, W_ + 0.001, CZ0 + 0.075], c.tr.accent);
    for (let k = 0; k < 4; k++) {
      const a = -0.33 + k * 0.22;
      poly([a, W_ + 0.001, CZ0 + 0.13, a + 0.15, W_ + 0.001, CZ0 + 0.13, a + 0.15, W_ + 0.001, CZ0 + 0.25, a, W_ + 0.001, CZ0 + 0.25], window);
    }
    // roof unit
    poly([-0.14, -0.04, CZ1 + 0.001, 0.14, -0.04, CZ1 + 0.001, 0.14, 0.04, CZ1 + 0.001, -0.14, 0.04, CZ1 + 0.001], mix(mat.top, mat.dark, 0.5));
    // windscreen on the nose, when the nose is the end we can see
    if (dir > 0 && c.head) poly([L + 0.001, -0.07, CZ0 + 0.13, L + 0.001, 0.07, CZ0 + 0.13, L + 0.001, 0.07, CZ0 + 0.25, L + 0.001, -0.07, CZ0 + 0.25], window);
    // lights: the leading end of the head car, the trailing end of the last car
    const leadsPlus = dir > 0;
    const headEnd = c.head ? (leadsPlus ? L : -L) : null;
    const tailEnd = c.i === c.tr.cars - 1 ? (leadsPlus ? -L : L) : null;
    const dot = (a: number, b: number, color: string, r: number, halo: number) => {
      const [u, v] = ax === 'u' ? [a, b] : [b, a];
      const x = projX(p, u, v), y = projY(p, u, v, CZ0 + 0.075);
      if (lit) {
        ctx.fillStyle = alpha(color, 0.3 * sky.glow);
        ctx.beginPath();
        ctx.arc(x, y, halo, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = lit ? color : mix(color, '#9aa0ae', 0.55);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    // only the +along end can be seen, so only draw lights there
    if (headEnd === L) for (const b of [-0.06, 0.06]) dot(L + 0.002, b, '#fff1b8', 1.3, 6);
    if (tailEnd === L) for (const b of [-0.06, 0.06]) dot(L + 0.002, b, '#ff4b3e', 1, 4);
  }
}

// ── taps ─────────────────────────────────────────────────────────────────────────────────────────
function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (const q of p.slice().reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

const hullCache = new WeakMap<RailStation, Pt[]>();
function stationHull(st: RailStation): Pt[] {
  let h = hullCache.get(st);
  if (!h) {
    const pts: Pt[] = [];
    for (const a of [-2.5, 2.5]) for (const b of [-0.5, 1.0]) for (const z of [0, 1.15]) {
      const u = st.x + 0.5 + (st.axis === 'u' ? a : b), v = st.y + 0.5 + (st.axis === 'u' ? b : a);
      pts.push([(u - v) * HW, (u + v) * HH - z * 64]);
    }
    h = hull(pts);
    hullCache.set(st, h);
  }
  return h;
}

/** The station under a world-space point, if any, with its draw depth (x + y of its middle tile). */
export function stationAt(data: CityData, wx: number, wy: number): { id: string; name: string; depth: number } | null {
  const g = railGeomOf(data);
  if (!g) return null;
  for (const st of g.stations) {
    const h = stationHull(st);
    let inside = true;
    for (let i = 0; i < h.length && inside; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      if ((b[0] - a[0]) * (wy - a[1]) - (b[1] - a[1]) * (wx - a[0]) < 0) inside = false;
    }
    if (inside) return { id: st.id, name: st.name, depth: st.x + st.y + 1 };
  }
  return null;
}

/** World point and size to aim the camera at: a station by id, or the whole railway ('railway'). */
export function railTarget(data: CityData, id: string): { x: number; y: number; height: number; size: number } | null {
  const g = railGeomOf(data);
  if (!g) return null;
  const st = id === 'railway' ? g.stations[0] : g.stations.find((s) => s.id === id);
  if (!st) return null;
  const gx = st.x + 0.5, gy = st.y + 0.5;
  return { x: (gx - gy) * HW, y: (gx + gy) * HH, height: 60, size: 5 };
}
