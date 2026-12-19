// Kinsburg Doomsday on the map: residents who picked a side fly over the town in costume, and every
// so often the Big Dim drifts in over a landmark and both sides fight it out. The heroes always get
// the lights back; nobody's home is touched. Nothing here changes the city underneath.
//
// Positions are pure functions of the frame time `t` (ms), so reels render the same every time.
import { COLORS, FONTS, alpha, type SkyState } from '../theme';
import type { TownDoomsday } from '../data/town';
import { BOSS, HEROES, VILLAINS, roleOf, type Side } from '../../shared/doomsday.mjs';
import { HH, HW, clamp, hash } from './iso';
import type { Model, Obj } from './model';
import { drawBigDim, drawDoomFigure } from './doomsday-cast';
import type { View } from './sim-overlay';

const TAU = Math.PI * 2;
/** One round of trouble, ms: the sides gather, fight, and the lights come back on. */
const CYCLE = 46_000, GATHER = 8_000, FIGHT = 13_000, WIN = 31_000, DONE = 37_000;
/** Most fighters per side in one fight; the rest keep flying (they take turns). */
const PER_SIDE = 6;
const STRIKE = 1100;
/** The town always has this many of each side up there; the first volunteers replace these extras. */
const MIN_SIDE = 4;
const WORDS = ['BONK!', 'CLANG!', 'FWOOSH!', 'SPLAT!', 'DING!', 'KERPLUNK!', 'ZIP!', 'POOF!'];

interface Flyer { side: Side; look: string; name: string; handle: string | null; seed: number; i: number }
interface Pos { x: number; y: number }
interface Site { x: number; y: number }

export interface DoomsdayOverlay {
  setModel(m: Model | null): void;
  setDoomsday(d: TownDoomsday | null): void;
  draw(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: View, o: { still: boolean }): void;
  /** Handle of the resident flying at this world point in the last frame, if any. */
  hit(wx: number, wy: number, S: number): string | null;
}

const ease = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const textSeed = (s: string) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 9973;
};

export function createDoomsdayOverlay(): DoomsdayOverlay {
  let model: Model | null = null;
  let doom: TownDoomsday | null = null;
  let flyers: Flyer[] = [];
  let sides: Record<Side, Flyer[]> = { hero: [], villain: [] };
  let sites: Site[] = [];
  let calls: Obj[] = []; // homes of drawn residents who haven't answered
  let home: Site = { x: 0, y: 0 };
  let spread = { x: 500, y: 260 };
  let last: { x: number; y: number; r: number; handle: string }[] = [];

  function rebuild() {
    flyers = [];
    sides = { hero: [], villain: [] };
    sites = [];
    calls = [];
    last = [];
    const m = model;
    if (!m || !doom) return;

    for (const side of ['hero', 'villain'] as const) {
      const played = doom.cast.filter((c) => c.side === side);
      for (const c of played) {
        const r = roleOf(side, c.role);
        sides[side].push({ side, look: r.look, name: r.name, handle: c.handle, seed: textSeed(c.handle), i: 0 });
      }
      // until enough people have picked this side, the town fills in with roles nobody plays yet
      const taken = new Set(sides[side].map((f) => f.look));
      for (const r of side === 'hero' ? HEROES : VILLAINS) {
        if (sides[side].length >= MIN_SIDE) break;
        if (!taken.has(r.look)) sides[side].push({ side, look: r.look, name: r.name, handle: null, seed: textSeed(r.look), i: 0 });
      }
      for (const f of sides[side]) { f.i = flyers.length; flyers.push(f); }
    }

    const centre = (o: Obj): Site => ({ x: (o.x + o.w / 2 - o.y - o.h / 2) * HW, y: (o.x + o.w / 2 + o.y + o.h / 2) * HH - Math.min(o.height, 130) * 0.15 });
    const th = m.objs.find((o) => o.landmark && o.landmark === m.townhall);
    if (th) { home = centre(th); sites.push(home); }
    // fights move round the places people know, starting at the town hall
    const spots: Site[] = [];
    for (const kind of ['icerink', 'stadium', 'mall', 'terminal', 'cricket', 'racetrack', 'base']) {
      const o = m.objs.find((x) => x.landmark?.kind === kind);
      if (o) spots.push(centre(o));
    }
    const wheel = m.objs.find((o) => o.build?.kind === 'ferris');
    if (wheel) spots.unshift(centre(wheel));
    // every other fight is back in the middle of town, where most people are looking
    for (const s of spots) { sites.push(s); if (th) sites.push(home); }
    if (!sites.length) sites.push(home);

    // patrols cover the lived-in part of town
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const waiting = new Set(doom.waiting.map((h) => h.toLowerCase()));
    for (const o of m.objs) {
      if (o.kind !== 'house' || !o.resident) continue;
      minX = Math.min(minX, o.minX); maxX = Math.max(maxX, o.maxX);
      minY = Math.min(minY, o.minY); maxY = Math.max(maxY, o.maxY);
      if (waiting.has(o.resident.handle.toLowerCase())) calls.push(o);
    }
    if (minX < maxX) spread = { x: clamp((maxX - minX) * 0.42, 260, 900), y: clamp((maxY - minY) * 0.42, 150, 480) };
  }

  /** The lazy loop a flyer makes over town between fights. Villains keep to the edges and lurk. */
  function patrol(f: Flyer, t: number): Pos {
    const h1 = hash(f.seed, f.i, 1), h2 = hash(f.seed, f.i, 2), h3 = hash(f.seed, f.i, 3);
    const w = (f.side === 'hero' ? 1 : -0.8) * (TAU / (34_000 + h1 * 16_000));
    const a = h2 * TAU + t * w;
    const r = f.side === 'hero' ? 0.3 + 0.5 * h3 : 0.65 + 0.4 * h3;
    return {
      x: home.x + Math.cos(a) * spread.x * r + Math.sin(a * 2 + h1 * 6) * 46,
      y: home.y + Math.sin(a) * spread.y * r - 70 - 50 * h1 + Math.sin(t / 900 + h2 * TAU) * 6,
    };
  }

  /** Who is in this round's fight (they take turns when a side is big). */
  function squad(side: Side, n: number): Flyer[] {
    const all = sides[side];
    if (all.length <= PER_SIDE) return all;
    return Array.from({ length: PER_SIDE }, (_, k) => all[(n * PER_SIDE + k) % all.length]);
  }

  /** The two who clash in strike `s`, and where. */
  function strike(n: number, s: number, heroes: Flyer[], villains: Flyer[], at: Site, m: number) {
    const h = heroes[Math.floor(hash(n, s, 11) * heroes.length)], v = villains[Math.floor(hash(n, s, 12) * villains.length)];
    return { h, v, x: at.x + (hash(n, s, 13) - 0.5) * 90 * m, y: at.y + (hash(n, s, 14) - 0.5) * 90 * m, word: WORDS[Math.floor(hash(n, s, 15) * WORDS.length)] };
  }

  function place(f: Flyer, slot: number, count: number, T: number, t: number, at: Site, hit: ReturnType<typeof strike> | null, u: number, m: number): Pos {
    const p = patrol(f, t);
    const near = ease(GATHER, FIGHT, T) * (1 - ease(WIN, DONE + 4000, T));
    if (slot < 0 || near <= 0) return p;
    // heroes hold the left of the fight, villains the right, under the cloud
    const s = f.side === 'hero' ? -1 : 1;
    // two staggered columns, so nobody's name covers the next one (m: figures grow when zoomed out)
    const row = slot - (count - 1) / 2;
    const beaten = s > 0 ? ease(WIN - 1500, DONE, T) : 0;
    const q = {
      x: at.x + s * (100 + 8 * Math.cos(t / 620 + slot * 1.9) + (slot % 2) * 98 + beaten * 300) * m,
      y: at.y + (row * 33 + 5 * Math.sin(t / 430 + slot * 2.3) - beaten * 60) * m,
    };
    if (hit && (hit.h === f || hit.v === f)) {
      const d = Math.sin(Math.PI * clamp(u * 1.15, 0, 1)) ** 2; // dash in, bounce back
      q.x += (hit.x + s * 15 * m - q.x) * d;
      q.y += (hit.y - q.y) * d;
    }
    return { x: p.x + (q.x - p.x) * near, y: p.y + (q.y - p.y) * near };
  }

  function draw(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: View, o: { still: boolean }) {
    last = [];
    if (!model || !doom || S < 0.12) return;
    const inView = (x: number, y: number, pad: number) => x > v.minX - pad && x < v.maxX + pad && y > v.minY - pad && y < v.maxY + pad;
    // readable from far away, never giant up close
    const k = clamp(0.95 / S, 0.95, 2.6);
    const m = Math.max(1, k * 0.95); // how far apart fighters stand
    const tt = o.still ? 0 : t; // reduced motion: everyone hovers in place and nobody fights

    for (const c of calls) {
      const x = (c.minX + c.maxX) / 2, y = c.minY - 8 * k;
      if (S >= 0.45 && inView(x, y, 40)) drawCall(ctx, x, y + (o.still ? 0 : Math.sin(t / 420 + c.x) * 2.5 * k), k);
    }

    const n = Math.floor(tt / CYCLE), T = tt - n * CYCLE;
    const at = sites[n % sites.length];
    const heroes = squad('hero', n), villains = squad('villain', n);
    const fighting = !o.still && T > FIGHT && T < WIN;
    const sn = Math.floor((T - FIGHT) / STRIKE), u = ((T - FIGHT) % STRIKE) / STRIKE;
    const hit = fighting ? strike(n, sn, heroes, villains, at, m) : null;

    // the Big Dim grows over the landmark, then bursts
    const boss = o.still ? 0 : ease(GATHER - 5000, FIGHT, T) * (1 - ease(WIN, WIN + 900, T));
    const bx = at.x, by = at.y - 165 * m;
    if (boss > 0 && inView(bx, by, 220 * k)) {
      const pulse = hit && u > 0.45 && u < 0.8 ? 1 - Math.abs(u - 0.6) / 0.2 : 0;
      drawBigDim(ctx, bx, by + Math.sin(t / 900) * 5, Math.max(1, k * 0.85), boss, t, clamp(pulse, 0, 1) * (sn % 3 === 0 ? 1 : 0));
      if (T > FIGHT - 1500 && T < WIN && S >= 0.35) tag(ctx, bx, by - 72 * Math.max(1, k * 0.85), BOSS.name, null, '#3d3861', k);
    }

    const placed = flyers.map((f) => {
      const list = f.side === 'hero' ? heroes : villains;
      const slot = list.indexOf(f);
      const p = place(f, slot, list.length, T, tt, at, hit, u, m);
      const before = place(f, slot, list.length, T - 60, tt - 60, at, hit, Math.max(0, u - 60 / STRIKE), m);
      return { f, p, vx: p.x - before.x, inFight: slot >= 0 && T > GATHER && T < DONE };
    }).sort((a, b) => a.p.y - b.p.y);

    for (const { f, p, vx, inFight } of placed) {
      if (!inView(p.x, p.y, 60 * k)) continue;
      const dir: 1 | -1 = inFight && T > FIGHT && T < WIN ? (f.side === 'hero' ? 1 : -1) : vx < 0 ? -1 : 1;
      drawDoomFigure(ctx, f.look, p.x, p.y, k, dir, clamp(Math.abs(vx) * 0.03, 0, 0.3), tt, f.seed, sky);
      if (f.handle) last.push({ x: p.x, y: p.y, r: 24 * k, handle: f.handle });
    }
    if (hit && u > 0.36 && u < 0.95 && inView(hit.x, hit.y, 80)) drawBurst(ctx, hit.x, hit.y, (u - 0.36) / 0.59, hit.word, k, sn + n * 31);
    if (!o.still && T > WIN && T < WIN + 2600 && inView(bx, by, 320)) drawLightsBack(ctx, bx, by, (T - WIN) / 2600, k);

    // names last, so no one flies in front of them
    if (S >= 0.5) for (const { f, p, inFight } of placed) if (inView(p.x, p.y, 60 * k)) tag(ctx, p.x, p.y + 25 * k, f.handle ? `@${f.handle}` : f.name, f.handle && !inFight ? f.name : null, f.side === 'hero' ? '#1f6f8b' : '#7a2f5c', k);
  }

  function tag(ctx: CanvasRenderingContext2D, x: number, y: number, main: string, sub: string | null, bg: string, k: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 8.5px ${FONTS.ui}`;
    let w = ctx.measureText(main).width;
    if (sub) {
      ctx.font = `600 6.8px ${FONTS.ui}`;
      w = Math.max(w, ctx.measureText(sub).width);
    }
    const h = sub ? 20 : 12.5;
    ctx.fillStyle = alpha(bg, 0.92);
    ctx.beginPath();
    ctx.roundRect(-w / 2 - 5, 0, w + 10, h, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 8.5px ${FONTS.ui}`;
    ctx.fillText(main, 0, 6.5);
    if (sub) {
      ctx.font = `600 6.8px ${FONTS.ui}`;
      ctx.fillText(sub, 0, 14.8);
    }
    ctx.restore();
  }

  /** An envelope over a drawn resident's home: the town is waiting for their answer. */
  function drawCall(ctx: CanvasRenderingContext2D, x: number, y: number, k: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.fillStyle = '#fff6e0';
    ctx.strokeStyle = alpha(COLORS.ink, 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-9, -12, 18, 12, 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-9, -11);
    ctx.lineTo(0, -4.5);
    ctx.lineTo(9, -11);
    ctx.stroke();
    ctx.fillStyle = '#c8453b';
    ctx.beginPath();
    ctx.arc(0, -4.5, 2.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBurst(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, word: string, k: number, seed: number) {
    const grow = u < 0.25 ? u / 0.25 : 1, fade = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1;
    ctx.save();
    ctx.translate(x, y - u * 10 * k);
    ctx.scale(k * (0.5 + 0.5 * grow), k * (0.5 + 0.5 * grow));
    ctx.rotate((hash(seed, 3) - 0.5) * 0.4);
    ctx.globalAlpha = fade;
    for (const [r, col] of [[1.22, '#ffffff'], [1, ['#ffd23f', '#ff9a5c', '#8df5df'][seed % 3]]] as const) {
      ctx.beginPath();
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU, rr = (i % 2 ? 0.7 : 1 + 0.14 * hash(seed, i)) * r;
        ctx.lineTo(Math.cos(a) * 31 * rr, Math.sin(a) * 18 * rr);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.font = `800 11px ${FONTS.display}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2a2433';
    ctx.fillText(word, 0, 0.5, 44);
    ctx.restore();
  }

  /** The cloud pops and every light it swallowed rains back over the town. */
  function drawLightsBack(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, k: number) {
    ctx.save();
    const g = ctx.createRadialGradient(x, y, 4, x, y, 240);
    g.addColorStop(0, alpha('#ffe9a8', 0.6 * (1 - u)));
    g.addColorStop(1, alpha('#ffe9a8', 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - 240, y - 240, 480, 480);
    for (let i = 0; i < 46; i++) {
      const a = hash(i, 1, 5) * TAU, r = (60 + 190 * hash(i, 2, 5)) * (1 - (1 - u) ** 2);
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.6 + 130 * u * u;
      ctx.globalAlpha = (1 - u) * 0.95;
      ctx.fillStyle = i % 3 ? '#ffd977' : '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, (1.6 + 2 * hash(i, 3, 5)) * k, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    setModel(m) { model = m; rebuild(); },
    setDoomsday(d) { doom = d; rebuild(); },
    draw,
    hit(wx, wy, S) {
      let best: string | null = null, bestD = Infinity;
      for (const p of last) {
        const d = Math.hypot(p.x - wx, p.y - wy);
        if (d < Math.max(p.r, 22 / S) && d < bestD) { bestD = d; best = p.handle; }
      }
      return best;
    },
  };
}
