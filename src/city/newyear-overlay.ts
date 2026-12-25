// The moving half of New Year (what stands still: newyear.ts; dates and clock: src/season.ts): the
// tower's hands, countdown board and falling ball, the band and the crowd, notes on the wish wall,
// lanterns carrying residents' names, the drone show, and the fireworks.
//
// Motion is a pure function of the frame time `t` (ms); which parts are on follows `now`, the
// viewer's own clock. No full-screen flashes anywhere: fireworks only light a soft patch of sky.
import { COLORS, FONTS, alpha, mix, type SkyState } from '../theme';
import type { TownNewYear } from '../data/town';
import type { Resident } from '../types';
import { countdownText, newYearAt, type NewYear } from '../season';
import { HH, HW, clamp, hash, projX, projY, type Proj } from './iso';
import { isVacant, type Model, type Obj } from './model';
import { NY, STAGE, TOWER, WALL, dots, onFace, signDot, wallProj, type NyPart } from './newyear';
import { projFor } from './objects';
import type { DrawOpts, View } from './sim-overlay';

const TAU = Math.PI * 2;
const LANTERN_MS = 27_000;
/** The drone show: 48 s in the air, then a break. */
const SHOW = 66_000, AIR = 48_000;
const SKIN = ['#f2c9a1', '#d9a273', '#a86f45', '#7a4a2d'], COAT = ['#c8453b', '#2f8f87', '#d9a52b', '#6a4fa3', '#3c7bb8', '#e07aa0'];
const NOTE = ['#fff1a8', '#ffc9d6', '#bfe8ff', '#cdf5c4', '#ffd9a8'];

export interface NewYearOverlay {
  setModel(m: Model | null): void;
  setNewYear(n: TownNewYear | null): void;
  /** On the map (world space). `now` = the viewer's clock, ms. */
  draw(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: View, o: DrawOpts & { still: boolean; now: number }): void;
  /** What flies above everything else on the map: lanterns and drones (world space). */
  air(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: View, o: { still: boolean; now: number }): void;
  /** Over the whole picture (device px): the fireworks. */
  sky(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, t: number, sky: SkyState, o: { still: boolean; now: number }): void;
  /** Handle on the lantern at this world point in the last frame, if any. */
  hit(wx: number, wy: number, S: number): string | null;
}

const ease = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

export function createNewYearOverlay(): NewYearOverlay {
  let model: Model | null = null;
  let info: TownNewYear | null = null;
  const at: Partial<Record<NyPart, Obj>> = {};
  let names: string[] = []; // who the lanterns are for: people with a resolution first
  let hall: Proj | null = null;
  let floaters: { x: number; y: number; handle: string }[] = [];

  function rebuild() {
    for (const k of Object.keys(at) as NyPart[]) delete at[k];
    names = [];
    hall = null;
    floaters = [];
    const m = model;
    if (!m) return;
    for (const o of m.objs) if (o.ny) at[o.ny.part] = o;
    const th = m.objs.find((o) => o.landmark && o.landmark === m.townhall);
    if (th) hall = projFor(th);
    const own = m.data.account.toLowerCase();
    const lives = new Map<string, Resident>();
    for (const r of m.data.residents) if (!isVacant(r) && r.handle.toLowerCase() !== own) lives.set(r.handle.toLowerCase(), r);
    const first = (info?.resolutions ?? []).map((x) => x.handle).filter((h) => lives.has(h));
    const seen = new Set(first);
    // then everyone else, in a mixed-up but fixed order
    const rest = [...lives.values()].filter((r) => !seen.has(r.handle.toLowerCase())).sort((a, b) => hash(a.number, 7, 27) - hash(b.number, 7, 27)).map((r) => r.handle);
    names = [...first, ...rest];
  }

  const seen = (v: View, x: number, y: number, r: number) => x + r > v.minX && x - r < v.maxX && y + r > v.minY && y - r < v.maxY;

  function draw(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: View, o: DrawOpts & { still: boolean; now: number }) {
    const ny = newYearAt(o.now);
    if (!ny || !model) return;
    const night = clamp((sky.darkness - 0.35) / 0.4, 0, 1);
    ctx.save();
    if (at.tower) {
      const p = projFor(at.tower);
      if (seen(v, p.cx, p.cy - 150, 180)) {
        // cars far behind it are painted before this layer and would show through the clock: put the tower
        // (it's one tile further on than y - 1) back over them, down to street level
        if (S >= 0.3) o.front(at.tower.x, at.tower.y - 1, p.cx, p.cy - 195, 32, 135);
        drawTower(ctx, p, sky, t, S, ny, o.now, night, o.still, o.reel);
        if (S >= 0.3) o.front(at.tower.x, at.tower.y, p.cx, p.cy - 150, 50, 170);
      }
    }
    if (at.stage && S >= 0.45) {
      const p = projFor(at.stage);
      if (seen(v, p.cx, p.cy - 30, 200)) drawStage(ctx, p, sky, t, S, ny, night);
      if (at.wall) o.front(at.stage.x + at.stage.w - 1, at.stage.y + at.stage.h - 1, p.cx, p.cy - 20, 110, 90);
    }
    if (at.wall && S >= 0.45) {
      const p = projFor(at.wall);
      if (seen(v, p.cx, p.cy - 40, 130)) drawWall(ctx, wallProj(p), sky, t, S, ny, night, o.reel);
    }
    if (S >= 0.55 && ny.party > 0) drawCrowd(ctx, t, S, v, ny);
    if (night > 0.05 && S >= 0.35) drawStrings(ctx, t, S, night);
    if (ny.eve && ny.left < 0 && ny.left > -20 * 60_000 && !o.still) drawConfetti(ctx, t, S, v);
    ctx.restore();
  }

  function air(ctx: CanvasRenderingContext2D, sky: SkyState, t: number, S: number, v: View, o: { still: boolean; now: number }) {
    floaters = [];
    const ny = newYearAt(o.now), night = clamp((sky.darkness - 0.35) / 0.4, 0, 1);
    if (!ny || !model || night <= 0.3) return;
    ctx.save();
    drawLanterns(ctx, t, S, v, ny, night, o.still);
    if (ny.eve && hall) drawDrones(ctx, t, S, v, ny, o.now, night, o.still);
    ctx.restore();
  }

  // ── the clock tower ───────────────────────────────────────────────────────────────────────────
  function drawTower(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, t: number, S: number, ny: NewYear, now: number, night: number, still: boolean, reel: boolean) {
    const mid = (TOWER.shaft + 0.07 + TOWER.room) / 2, r = TOWER.roomHalf, R = 0.29 * p.s;
    const d = new Date(now), min = d.getMinutes() + d.getSeconds() / 60, hr = (d.getHours() % 12) + min / 60;
    if (S >= 0.45)
      for (const side of ['l', 'r'] as const)
        onFace(ctx, p, side, side === 'l' ? 0 : r, side === 'l' ? r : 0, mid, () => {
          if (night > 0) {
            const g = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.9);
            g.addColorStop(0, alpha(COLORS.glow, 0.42 * night));
            g.addColorStop(1, alpha(COLORS.glow, 0));
            ctx.fillStyle = g;
            ctx.fillRect(-R * 2, -R * 2, R * 4, R * 4);
          }
          ctx.lineCap = 'round';
          ctx.strokeStyle = NY.dark;
          const hand = (a: number, len: number, w: number) => {
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.moveTo(-Math.sin(a) * R * 0.14, Math.cos(a) * R * 0.14);
            ctx.lineTo(Math.sin(a) * R * len, -Math.cos(a) * R * len);
            ctx.stroke();
          };
          hand((hr / 12) * TAU, 0.5, 2.6);
          hand((min / 60) * TAU, 0.76, 1.7);
          if (!still) {
            ctx.strokeStyle = COLORS.danger;
            hand((d.getSeconds() / 60) * TAU, 0.82, 0.8);
          }
        });

    // the ball comes down over the last minute, and glows at the bottom all New Year's Day
    const drop = ny.left > 0 ? clamp(1 - ny.left / 60_000, 0, 1) : 1;
    const x = projX(p, 0, 0), y = projY(p, 0, 0, TOWER.mast - 0.04 - drop * (TOWER.mast - TOWER.roof - 0.2)), br = 11;
    const live = ny.left < 60_000, beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(t / 420);
    const halo = (live ? 52 : 30) + 6 * beat, glow = Math.max(night, live ? 0.35 : 0) * (live ? 0.6 : 0.4);
    if (glow > 0) {
      const g = ctx.createRadialGradient(x, y, 3, x, y, halo);
      g.addColorStop(0, alpha('#fff2bf', glow));
      g.addColorStop(1, alpha('#ffd977', 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - halo, y - halo, halo * 2, halo * 2);
    }
    ctx.fillStyle = mix('#cfd8f5', sky.palette.skyTop, 0.35 * sky.darkness * (live ? 0 : 1));
    ctx.beginPath();
    ctx.arc(x, y, br, 0, TAU);
    ctx.fill();
    // cut-glass facets that take turns to shine
    for (let i = 0; i < 18; i++) {
      const lat = ((i / 6) | 0) - 1, a = (i % 6) / 6 * TAU + (still ? 0 : t / 2600) + lat * 0.5;
      const cx = Math.sin(a);
      if (Math.cos(a) < 0.05) continue;
      ctx.globalAlpha = 0.45 + 0.55 * (still ? 0.7 : Math.max(0, Math.sin(t / 300 + i * 2.1)));
      ctx.fillStyle = live ? NY.lights[i % NY.lights.length] : i % 2 ? '#ffffff' : '#ffe9a8';
      ctx.beginPath();
      ctx.arc(x + cx * br * 0.8 * Math.cos(lat * 0.8), y + lat * br * 0.55, 2.3, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // the countdown board, facing the viewer
    if (S < 0.45) return;
    // a reel is watched later than it's filmed, so it counts in days
    const days = Math.ceil(ny.left / 86_400_000);
    const text = ny.left > 0 ? (reel && days > 1 ? `${days} DAYS` : countdownText(ny.left)) : String(ny.year), small = ny.left > 0 ? `UNTIL ${ny.year}` : 'HAPPY NEW YEAR';
    const by = projY(p, 0, 0, 2.12), w = 84, h = 33;
    ctx.fillStyle = '#12162e';
    ctx.strokeStyle = NY.trim;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, by - h / 2, w, h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ny.left > 0 && ny.left < 11_000 ? '#ff8a7a' : '#ffd977';
    ctx.font = `800 ${text.length > 9 ? 13 : 16}px ${FONTS.ui}`;
    ctx.fillText(text, x, by + 4, w - 8);
    ctx.font = `700 7px ${FONTS.ui}`;
    ctx.fillStyle = '#c9cfec';
    ctx.fillText(small, x, by + 13, w - 8);
  }

  // ── the stage ─────────────────────────────────────────────────────────────────────────────────
  function drawStage(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, t: number, S: number, ny: NewYear, night: number) {
    const on = ny.party > 0;
    const { deck, wall, back } = STAGE;
    // a row of lamps along the truss
    for (let i = 0; i < 7; i++) {
      const u = -1.2 + i * 0.4, x = projX(p, u, back + 0.06), y = projY(p, u, back + 0.06, wall + 0.1), col = NY.lights[i % NY.lights.length];
      if (on && night > 0) {
        const a = Math.sin(t / 1300 + i * 0.9) * 0.35, len = 62;
        const g = ctx.createLinearGradient(x, y, x + Math.sin(a) * len, y + len);
        g.addColorStop(0, alpha(col, 0.34 * night));
        g.addColorStop(1, alpha(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.sin(a - 0.2) * len, y + Math.cos(a - 0.2) * len);
        ctx.lineTo(x + Math.sin(a + 0.2) * len, y + Math.cos(a + 0.2) * len);
        ctx.fill();
      }
      ctx.fillStyle = on ? col : mix(col, sky.palette.wallShade, 0.6);
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, TAU);
      ctx.fill();
    }
    if (!on) return;
    // the band: keys, a singer and a guitarist
    const beat = t / 260;
    [[-0.55, -0.1], [0.05, 0.25], [0.6, -0.15]].forEach(([u, v], i) => {
      const x = projX(p, u, v), y = projY(p, u, v, deck);
      person(ctx, x, y, 1.25, 40 + i, beat + i, 1, i === 1 ? 'sing' : i === 2 ? 'guitar' : 'keys');
    });
    // notes float off while they play
    if (S >= 0.8) {
      ctx.font = `700 11px ${FONTS.ui}`;
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const u = (t / 3200 + i / 3) % 1, x = projX(p, -0.2 + i * 0.5, 0) + Math.sin(u * 7 + i) * 5, y = projY(p, 0, 0, deck) - 34 - u * 34;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.9;
        ctx.fillStyle = sky.darkness > 0.5 ? '#ffe9a8' : NY.drape;
        ctx.fillText(i % 2 ? '♪' : '♫', x, y);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** A small partygoer. `beat` moves them, `joy` 0..1 how much. */
  function person(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, seed: number, beat: number, joy: number, act: 'dance' | 'sing' | 'guitar' | 'keys' | 'cheer' = 'dance') {
    const h1 = hash(seed, 1, 88), h2 = hash(seed, 2, 88), hop = Math.abs(Math.sin(beat + h1 * 6)) * 2.2 * joy, sway = Math.sin(beat + h1 * 6) * 0.9 * joy;
    ctx.fillStyle = 'rgba(20,24,48,.22)';
    ctx.beginPath();
    ctx.ellipse(x, y, 4 * k, 2 * k, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(x + sway, y - hop);
    ctx.scale(k, k);
    ctx.fillStyle = '#2a2f4a';
    ctx.fillRect(-2.1, -4.2, 1.7, 4.2);
    ctx.fillRect(0.4, -4.2, 1.7, 4.2);
    const skin = SKIN[(h2 * 4) | 0], coat = COAT[(hash(seed, 3, 88) * COAT.length) | 0];
    ctx.strokeStyle = coat;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const up = act === 'cheer' ? 1 : act === 'dance' ? 0.5 + 0.5 * Math.sin(beat * 0.5 + h2 * 9) : 0;
    ctx.moveTo(-2.4, -9.2); ctx.lineTo(-5 - up * 0.4, -6.4 - up * 7);
    ctx.moveTo(2.4, -9.2);
    if (act === 'sing') ctx.lineTo(2.2, -12); else ctx.lineTo(5 + up * 0.4, -6.4 - up * 7);
    ctx.stroke();
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.roundRect(-2.9, -10.4, 5.8, 6.8, 1.8);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -13, 2.7, 0, TAU);
    ctx.fill();
    // a party hat, or hair
    if (h1 < 0.55) {
      ctx.fillStyle = NY.lights[(h2 * 97 | 0) % NY.lights.length];
      ctx.beginPath();
      ctx.moveTo(-2.3, -14.6); ctx.lineTo(2.3, -14.6); ctx.lineTo(0.3, -20);
      ctx.fill();
    } else {
      ctx.fillStyle = ['#3b2a20', '#6b4426', '#1d1b22', '#c79a4a'][(h2 * 41 | 0) % 4];
      ctx.beginPath();
      ctx.arc(0, -13.7, 2.8, Math.PI, 0);
      ctx.fill();
    }
    if (act === 'sing') { ctx.fillStyle = '#20243c'; ctx.beginPath(); ctx.arc(1.6, -12.2, 1.2, 0, TAU); ctx.fill(); }
    if (act === 'guitar') {
      ctx.strokeStyle = '#7a4a24'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-1, -6.4); ctx.lineTo(6, -10); ctx.stroke();
      ctx.fillStyle = '#c8653b'; ctx.beginPath(); ctx.ellipse(-1.2, -6.2, 3, 2.3, -0.4, 0, TAU); ctx.fill();
    }
    if (act === 'keys') { ctx.fillStyle = '#20243c'; ctx.fillRect(-6, -7.4, 12, 2); ctx.fillStyle = '#ffffff'; ctx.fillRect(-5.4, -7.4, 10.8, 0.9); }
    ctx.restore();
  }

  // ── the crowd ─────────────────────────────────────────────────────────────────────────────────
  // spots in tiles from the stage's corner: in front of the stage, and round the fountain and carts
  const PATCHES = [{ u0: 0.15, u1: 2.75, v0: 2.15, v1: 2.85, n: 15 }, { u0: 5.1, u1: 6.9, v0: -1.7, v1: -0.35, n: 9 }, { u0: 7.2, u1: 8.6, v0: -0.6, v1: -0.1, n: 3 }];
  function drawCrowd(ctx: CanvasRenderingContext2D, t: number, S: number, v: View, ny: NewYear) {
    const s = at.stage;
    if (!s) return;
    const cheer = ny.left < 11_000 && ny.left > -5 * 60_000;
    const list: { x: number; y: number; seed: number }[] = [];
    PATCHES.forEach((q, k) => {
      const n = Math.round(q.n * ny.party);
      for (let i = 0; i < n; i++) {
        // spread evenly, then nudged, so nobody stands inside anybody
        const cols = Math.ceil(q.n / 2);
        const gx = s.x + q.u0 + (((i % cols) + 0.2 + 0.6 * hash(i, k, 61)) / cols) * (q.u1 - q.u0), gy = s.y + q.v0 + ((((i / cols) | 0) + 0.2 + 0.6 * hash(i, k, 62)) / 2) * (q.v1 - q.v0);
        const x = (gx - gy) * HW, y = (gx + gy) * HH;
        if (seen(v, x, y, 20)) list.push({ x, y, seed: k * 100 + i });
      }
    });
    list.sort((a, b) => a.y - b.y);
    const sayAt = cheer ? -1 : Math.floor(t / 5200) % Math.max(1, list.length);
    list.forEach((c) => person(ctx, c.x, c.y, 1.15, c.seed, t / 280, ny.eve ? 1 : 0.6, cheer ? 'cheer' : 'dance'));
    const c = list[sayAt];
    if (c && S >= 1) {
      const u = (t % 5200) / 5200, a = Math.min(1, Math.sin(u * Math.PI) * 3), word = ['10, 9, 8…', '2027!', 'My feet hurt', 'Encore!', 'Is it time?', 'Best town'][Math.floor(t / 5200) % 6].replace('2027', String(ny.year));
      ctx.globalAlpha = a;
      ctx.font = `700 7.5px ${FONTS.ui}`;
      const w = ctx.measureText(word).width + 10;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(c.x - w / 2, c.y - 39, w, 13, 6);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(c.x - 2.5, c.y - 26.5); ctx.lineTo(c.x + 2.5, c.y - 26.5); ctx.lineTo(c.x, c.y - 23.5);
      ctx.fill();
      ctx.fillStyle = COLORS.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(word, c.x, c.y - 32.2);
      ctx.globalAlpha = 1;
    }
  }

  /** Festoon lights from the tower across the square. */
  function drawStrings(ctx: CanvasRenderingContext2D, t: number, S: number, night: number) {
    if (!at.tower || !at.cocoa || !hall) return;
    const tw = projFor(at.tower), co = projFor(at.cocoa), sn = at.snacks ? projFor(at.snacks) : null;
    const from = { x: tw.cx + 8, y: projY(tw, 0, 0, 1.72) };
    const runs = [
      [from, { x: hall.cx - 78, y: hall.cy - 40 }],
      [from, { x: co.cx - 8, y: co.cy - 54 }],
      ...(sn ? [[{ x: co.cx + 10, y: co.cy - 54 }, { x: sn.cx - 4, y: sn.cy - 54 }]] : []),
    ];
    runs.forEach(([a, b], k) => {
      const sag = 26 + 0.06 * Math.abs(b.x - a.x), q = (u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u + sag * 4 * u * (1 - u) * 0.6 });
      ctx.strokeStyle = alpha('#10142c', 0.55);
      ctx.lineWidth = Math.max(0.8, 0.8 / S);
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) { const c = q(i / 14); if (i) ctx.lineTo(c.x, c.y); else ctx.moveTo(c.x, c.y); }
      ctx.stroke();
      const n = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 13);
      for (let i = 1; i < n; i++) {
        const c = q(i / n), tw2 = 0.7 + 0.3 * Math.sin(t / 700 + i * 1.7 + k), col = NY.lights[(i + k) % NY.lights.length];
        ctx.fillStyle = alpha(col, 0.22 * night * tw2);
        ctx.beginPath(); ctx.arc(c.x, c.y + 2.5, 5.5, 0, TAU); ctx.fill();
        ctx.fillStyle = mix(col, '#ffffff', 0.4 * tw2);
        ctx.beginPath(); ctx.arc(c.x, c.y + 2.5, 1.9, 0, TAU); ctx.fill();
      }
    });
  }

  // ── the wish wall ─────────────────────────────────────────────────────────────────────────────
  function drawWall(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, t: number, S: number, ny: NewYear, night: number, reel: boolean) {
    const list = info?.resolutions ?? [];
    // one note per resolution, up to a full board
    const cols = 9, rows = 3, u0 = -WALL.half + 0.13, uw = (WALL.half * 2 - 0.26) / cols, z0 = WALL.z0 + 0.08, zh = (WALL.z1 - WALL.z0 - 0.16) / rows;
    for (let i = 0; i < Math.min(cols * rows, Math.max(3, list.length)); i++) {
      const spot = (i * 11 + 4) % (cols * rows), c = spot % cols, r = (spot / cols) | 0; // scattered, always the same
      onFace(ctx, p, 'l', u0 + (c + 0.5) * uw, WALL.v, z0 + (r + 0.5) * zh, () => {
        ctx.rotate((hash(spot, 4, 9) - 0.5) * 0.3);
        ctx.fillStyle = mix(NOTE[spot % NOTE.length], sky.palette.skyTop, 0.38 * sky.darkness);
        ctx.fillRect(-5.6, -4.6, 11.2, 9.2);
        ctx.strokeStyle = alpha(COLORS.ink, 0.45);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let l = 0; l < 3; l++) { ctx.moveTo(-3.8, -1.8 + l * 2.1); ctx.lineTo(3.8 - (l === 2 ? 3 : 0), -1.8 + l * 2.1); }
        ctx.stroke();
      });
    }
    // the bulbs in the year chase each other
    const { pts, w } = dots(String(ny.year));
    if (night > 0 || ny.left < 0) {
      const hot = Math.max(night, 0.5);
      for (const [dx, dy] of pts) {
        const q = signDot(p, dx, dy, w), a = 0.65 + 0.35 * Math.sin(t / 380 - dx * 0.55 + dy * 0.3);
        ctx.fillStyle = alpha('#ffc95c', 0.24 * a * hot);
        ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = mix('#ffc95c', '#fffbe8', a);
        ctx.beginPath(); ctx.ellipse(q.x, q.y, 1.8, 2.5, 0, 0, TAU); ctx.fill();
      }
    }
    // read one out at a time (reels bring their own captions)
    if (reel || S < 0.8) return;
    const every = 6500, n = Math.floor(t / every), u = (t % every) / every, one = list.length ? list[n % list.length] : null;
    const a = t === 0 ? 1 : ease(0, 0.06, u) * (1 - ease(0.94, 1, u));
    if (a <= 0) return;
    const text = one ? one.text : 'Comment RESOLUTION and write yours', who = one ? `@${one.handle}` : 'Wish wall';
    const k = clamp(1.25 / S, 0.55, 1.25), x = p.cx, y = p.cy + 40 * k;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.font = `700 10.5px ${FONTS.ui}`;
    const lines = wrap(ctx, text, 146, 3);
    const h = 21 + lines.length * 13, wd = Math.max(70, ...lines.map((l) => ctx.measureText(l).width), who.length * 5) + 18;
    ctx.fillStyle = '#fff6d8';
    ctx.strokeStyle = alpha(COLORS.ink, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-wd / 2, 0, wd, h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLORS.danger;
    ctx.beginPath(); ctx.arc(0, 1, 3, 0, TAU); ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.ink;
    lines.forEach((l, i) => ctx.fillText(l, 0, 15 + i * 13));
    ctx.font = `600 8px ${FONTS.ui}`;
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(who, 0, 15 + lines.length * 13 - 2, wd - 10);
    ctx.restore();
  }

  function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, most: number): string[] {
    const out: string[] = [];
    let cur = '';
    for (let word of text.split(' ')) {
      while (ctx.measureText(word).width > max && word.length > 4) word = [...word].slice(0, -2).join('') + '…';
      const next = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(next).width > max && cur) { out.push(cur); cur = word; } else cur = next;
    }
    if (cur) out.push(cur);
    if (out.length > most) { out.length = most; out[most - 1] = out[most - 1].replace(/[\s,.…]*$/, '…'); }
    return out;
  }

  // ── in the air ────────────────────────────────────────────────────────────────────────────────
  function drawLanterns(ctx: CanvasRenderingContext2D, t: number, S: number, v: View, ny: NewYear, night: number, still: boolean) {
    const s = at.stage;
    if (!s || !names.length) return;
    const n = ny.eve ? 14 : 4, base = { x: (s.x - s.y + 5) * HW, y: (s.x + s.y + 5) * HH };
    for (let i = 0; i < n; i++) {
      const clock = (still ? LANTERN_MS * 0.45 : t) + (i / n) * LANTERN_MS + (still ? i * 1700 : 0), trip = Math.floor(clock / LANTERN_MS), u = (clock % LANTERN_MS) / LANTERN_MS;
      const h1 = hash(i, trip, 31), h2 = hash(i, trip, 32);
      const x = base.x + (((i * 5) % n) / n - 0.5) * 470 + (h1 - 0.5) * 40 + Math.sin(u * 5 + h2 * TAU) * 13, y = base.y - 20 + (h2 - 0.5) * 90 - u * 430;
      if (!seen(v, x, y, 50)) continue;
      const a = Math.min(1, u * 9, (1 - u) * 6) * night, k = 1 + 0.15 * h1;
      const flick = still ? 1 : 0.88 + 0.12 * Math.sin(t / 130 + i * 3);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y);
      ctx.scale(k, k);
      const g = ctx.createRadialGradient(0, -8, 2, 0, -8, 27);
      g.addColorStop(0, alpha('#ffb04d', 0.5 * flick));
      g.addColorStop(1, alpha('#ff9a3d', 0));
      ctx.fillStyle = g;
      ctx.fillRect(-27, -35, 54, 54);
      const b = ctx.createLinearGradient(0, -20, 0, 0);
      b.addColorStop(0, '#f08a4b');
      b.addColorStop(1, mix('#ffcf70', '#fff4c9', flick));
      ctx.fillStyle = b;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.bezierCurveTo(-9.5, -8, -9, -19, 0, -19.5);
      ctx.bezierCurveTo(9, -19, 9.500, -8, 5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff7da';
      ctx.beginPath();
      ctx.ellipse(0, -1, 2.4, 1.6, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      const handle = names[(trip * n + i) % names.length];
      if (a > 0.5) floaters.push({ x, y: y - 9, handle });
      if (S >= 0.8 && a > 0.05) {
        ctx.globalAlpha = a * 0.95;
        ctx.font = `700 ${clamp(9 / S, 6, 9)}px ${FONTS.ui}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(15,20,46,.75)';
        ctx.strokeText(`@${handle}`, x, y + 5);
        ctx.fillStyle = '#ffeec2';
        ctx.fillText(`@${handle}`, x, y + 5);
        ctx.globalAlpha = 1;
      }
    }
  }

  // What the drones draw. Each picture is a list of dots centred on 0,0; the fleet is as big as the
  // biggest one, and drones a picture doesn't need go dark behind the others.
  interface Pic { pts: [number, number][]; cols: string[] }
  const pics = new Map<string, Pic>();
  function pic(key: string): Pic {
    let q = pics.get(key);
    if (q) return q;
    const pts: [number, number][] = [];
    if (key === '#house') {
      for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push([-50 + 100 * u, -4 - 40 * (1 - Math.abs(u * 2 - 1))], [-38 + 76 * u, 46]); }
      for (let i = 1; i < 7; i++) pts.push([-38, -4 + i * 7.1], [38, -4 + i * 7.1]);
      for (let i = 0; i < 5; i++) pts.push([-9, 46 - i * 6.5], [9, 46 - i * 6.5]);
      pts.push([-3, 18], [3, 18], [24, -34], [24, -40], [24, -46]);
      // a heart over the door
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; pts.push([0.75 * 16 * Math.sin(a) ** 3, -2 - 0.75 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]); }
    } else {
      const lines = key.split('|'), gap = lines.length > 1 || key.length > 5 ? 5.4 : key.length > 2 ? 10.5 : 15;
      lines.forEach((line, i) => {
        const d = dots(line);
        for (const [x, y] of d.pts) pts.push([(x - (d.w - 1) / 2) * gap, (y - 3 + (i - (lines.length - 1) / 2) * 9.5) * gap]);
      });
    }
    // left to right, so drones slide across instead of crossing over
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cols = pts.map(([x, y]) => (key === '#house' ? (y < -14 || Math.abs(x) > 30 || y > 40 ? '#8fd8ff' : Math.abs(x) < 15 && y < 15 ? '#ff7d95' : '#ffd977') : x < 0 ? mix('#ffd23f', '#ff8fc0', clamp(1 + x / 150, 0, 1)) : mix('#ff8fc0', '#6fe3ff', clamp(x / 150, 0, 1))));
    q = { pts, cols };
    pics.set(key, q);
    return q;
  }

  function drawDrones(ctx: CanvasRenderingContext2D, t: number, S: number, v: View, ny: NewYear, now: number, night: number, still: boolean) {
    const hour = new Date(now).getHours();
    if (ny.left > 0 ? hour < 18 : hour >= 2 && hour < 18) return;
    const tw = at.tower ? projFor(at.tower) : null;
    // right beside the clock, so a phone fits both
    const x0 = tw ? tw.cx + 128 : hall!.cx - 60, y0 = hall!.cy - 216;
    if (!seen(v, x0, y0 + 80, 260)) return;
    const y = String(ny.year);
    let from: string, to: string, k: number, up = 1;
    const secs = Math.ceil(ny.left / 1000);
    if (ny.left > 0 && ny.left <= 61_000) {
      // the last minute: they count with you
      to = secs > 60 ? y : String(secs);
      from = secs >= 60 ? y : String(secs + 1);
      k = still ? 1 : ease(0, 0.35, 1 - ((ny.left / 1000) % 1 || 1));
    } else {
      const show = ny.left <= 0 ? ['HAPPY|NEW YEAR', y, '#house', 'KINSBURG'] : ['KINSBURG', y, '#house', 'HAPPY|NEW YEAR'];
      // midnight starts the show from the top, straight out of the count
      const clock = ny.left <= 0 ? -ny.left : t, u = still ? 9000 : clock % SHOW;
      if (u > AIR) return;
      const each = AIR / show.length, i = Math.floor(u / each);
      to = show[i];
      from = i ? show[i - 1] : ny.left <= 0 && clock < SHOW ? '1' : '';
      k = ease(0, 0.24, (u % each) / each);
      up = Math.min(from ? 1 : ease(0, 0.24, u / each), 1 - ease(AIR - 2600, AIR, u));
    }
    const B = pic(to), A = from ? pic(from) : null, n = Math.max(B.pts.length, A?.pts.length ?? 0);
    const r = clamp(1.9 / Math.sqrt(S), 1.6, 2.6);
    const put = (P: Pic | null, i: number): [number, number, string, number] => {
      if (!P) return [((i * 37) % 60) - 30, 210 + ((i * 13) % 20), '#ffffff', 0]; // parked on the square
      const j = Math.floor((i / n) * P.pts.length), first = i === Math.ceil((j * n) / P.pts.length);
      return [P.pts[j][0], P.pts[j][1], P.cols[j], first ? 1 : 0];
    };
    ctx.save();
    ctx.translate(x0, y0);
    // a patch of darker sky behind them, so the letters read over lit windows
    ctx.save();
    ctx.scale(2.6, 1);
    const shade = ctx.createRadialGradient(0, 0, 10, 0, 0, 84);
    shade.addColorStop(0, `rgba(14,18,46,${0.62 * up * night})`);
    shade.addColorStop(0.6, `rgba(14,18,46,${0.42 * up * night})`);
    shade.addColorStop(1, 'rgba(14,18,46,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-84, -84, 168, 168);
    ctx.restore();
    for (let i = 0; i < n; i++) {
      const a = put(A, i), b = put(B, i);
      const wob = still ? 0 : Math.sin(t / 700 + i * 1.3) * 0.7, m = k * k * (3 - 2 * k);
      const x = a[0] + (b[0] - a[0]) * m, yy = a[1] + (b[1] - a[1]) * m + wob - Math.sin(m * Math.PI) * 8 * hash(i, 5);
      const al = (a[3] + (b[3] - a[3]) * m) * up * night;
      if (al < 0.03) continue;
      const col = m < 0.5 ? a[2] : b[2];
      ctx.globalAlpha = al * 0.28;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(x, yy, r * 2.7, 0, TAU); ctx.fill();
      ctx.globalAlpha = al;
      ctx.fillStyle = mix(col, '#ffffff', 0.35);
      ctx.beginPath(); ctx.arc(x, yy, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /** Paper over the square after midnight. */
  function drawConfetti(ctx: CanvasRenderingContext2D, t: number, S: number, v: View) {
    const s = at.stage;
    if (!s || S < 0.4) return;
    const bx = (s.x - s.y + 5) * HW, by = (s.x + s.y + 5) * HH;
    for (let i = 0; i < 130; i++) {
      const u = (t / (5200 + 2600 * hash(i, 1, 3)) + hash(i, 2, 3)) % 1;
      const x = bx + (hash(i, 3, 3) - 0.5) * 520 + Math.sin(u * 9 + i) * 12, y = by + (hash(i, 4, 3) - 0.5) * 170 - 230 * (1 - u);
      if (!seen(v, x, y, 6)) continue;
      ctx.globalAlpha = Math.min(1, u * 8, (1 - u) * 6);
      ctx.fillStyle = NY.lights[i % NY.lights.length];
      const w = 3.4 * Math.abs(Math.cos(t / 240 + i));
      ctx.fillRect(x - w / 2, y, Math.max(0.7, w), 2.5);
    }
    ctx.globalAlpha = 1;
  }

  // ── fireworks (device px, over everything) ────────────────────────────────────────────────────
  const COLS = [['#ffd977', '#fff6d8'], ['#ff6f8d', '#ffd0da'], ['#6fdcff', '#e3f8ff'], ['#c58bff', '#f0e0ff'], ['#7dffb0', '#e2ffee'], ['#ff9f5a', '#ffe3c9']];
  function fireworks(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, t: number, sky: SkyState, o: { still: boolean; now: number }) {
    const ny = newYearAt(o.now);
    if (!ny || !ny.fireworks || sky.darkness < 0.55) return;
    const power = ny.fireworks, lanes = Math.max(1, Math.round(power * (W / dpr < 600 ? 7 : 10)));
    const R0 = Math.min(W, H) * 0.17;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter'; // light adds up, so bursts read against lit windows
    for (let l = 0; l < lanes; l++) {
      const period = 2700 + 900 * hash(l, 1, 71) + (1 - power) * 2600, clock = (o.still ? 0.55 * period : t + hash(l, 2, 71) * period);
      const n = Math.floor(clock / period), u = (clock % period) / period, h = (k: number) => hash(l * 131 + n, k, 72);
      if (o.still && l > 2) break;
      const x = (0.08 + 0.84 * ((l * 0.382 + h(1) * 0.6) % 1)) * W, y = (0.09 + 0.3 * h(2)) * H, R = R0 * (0.62 + 0.6 * h(3)) * (0.8 + 0.35 * power);
      const [c0, c1] = COLS[Math.floor(h(4) * COLS.length)], kind = Math.floor(h(5) * 4); // round, ring, willow, palm
      const RISE = 0.24;
      if (u < RISE) {
        // the climb: a thin spark trail
        const q = u / RISE, e = 1 - (1 - q) ** 2, y1 = H * 0.8 + (y - H * 0.8) * e, y2 = H * 0.8 + (y - H * 0.8) * Math.max(0, e - 0.14);
        const g = ctx.createLinearGradient(0, y1, 0, y2 + 1);
        g.addColorStop(0, alpha('#fff3cf', 0.85));
        g.addColorStop(1, alpha('#ffc95c', 0));
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.8 * dpr;
        ctx.beginPath();
        ctx.moveTo(x + Math.sin(q * 5 + l) * 2 * dpr, y1);
        ctx.lineTo(x, y2);
        ctx.stroke();
        continue;
      }
      const q = (u - RISE) / (1 - RISE), open = 1 - (1 - q) ** 3.2, fade = q < 0.5 ? 1 : 1 - ((q - 0.5) / 0.5) ** 1.4;
      const fall = (kind === 2 ? 0.75 : 0.34) * R * q * q;
      // a soft patch of light, growing and dying gently
      const ga = 0.17 * Math.sin(Math.min(1, q * 2.4) * Math.PI * 0.5) * (1 - q);
      const g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.7);
      g.addColorStop(0, alpha(c0, ga));
      g.addColorStop(1, alpha(c0, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - R * 1.7, y - R * 1.7, R * 3.4, R * 3.4);
      const count = kind === 3 ? 16 : kind === 1 ? 34 : 46, tail = kind === 3 ? 0.42 : kind === 2 ? 0.3 : 0.15;
      const lines = new Path2D(), tips = new Path2D();
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + h(6) * 3 + (hash(i, n, 73) - 0.5) * 0.12;
        const m = kind === 1 ? 1 : kind === 3 ? 0.8 + 0.3 * hash(i, n, 74) : Math.sqrt(0.12 + 0.88 * hash(i, n, 74));
        const sx = Math.cos(a) * m * R, sy = Math.sin(a) * m * R * (kind === 1 ? 0.55 + 0.45 * h(7) : 1);
        const o1 = open, o0 = Math.max(0, open - tail * (1 - q * 0.7));
        const px = x + sx * o1, py = y + sy * o1 + fall;
        lines.moveTo(x + sx * o0, y + sy * o0 + fall * 0.82);
        lines.lineTo(px, py);
        // the tips crackle as they go out
        if (q < 0.55 || hash(i, Math.floor(t / 90), 75) > 0.45) { const r = (kind === 3 ? 2.3 : 1.5) * dpr; tips.moveTo(px + r, py); tips.arc(px, py, r, 0, TAU); }
      }
      ctx.globalAlpha = 0.62 * fade;
      ctx.strokeStyle = c0;
      ctx.lineWidth = (kind === 3 ? 2.5 : 1.4) * dpr;
      ctx.stroke(lines);
      ctx.globalAlpha = 0.95 * fade;
      ctx.fillStyle = c1;
      ctx.fill(tips);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  return {
    setModel(m) { model = m; rebuild(); },
    setNewYear(n) { info = n; rebuild(); },
    draw,
    air,
    sky: fireworks,
    hit(wx, wy, S) {
      let best: string | null = null, bestD = Infinity;
      for (const f of floaters) {
        const d = Math.hypot(f.x - wx, f.y - wy);
        if (d < Math.max(14, 20 / S) && d < bestD) { bestD = d; best = f.handle; }
      }
      return best;
    },
  };
}
