// Seasons: the Christmas look (snow, fairy lights, the town-square tree, Santa's sleigh) is on from
// 26 November through 6 January by the viewer's own calendar, then switches itself off.
//
//   ?season=christmas   force it on (testing, reels)
//   ?season=off         force it off

/** 26 Nov – 6 Jan, inclusive, by the date's local calendar day. */
export function isChristmas(date: Date): boolean {
  const m = date.getMonth(); // 0 = Jan
  const d = date.getDate();
  return (m === 10 && d >= 26) || m === 11 || (m === 0 && d <= 6);
}

let cached: boolean | null = null;

/** Is the Christmas look on for this page load? The URL override wins over the date. */
export function christmasOn(): boolean {
  if (cached !== null) return cached;
  let on = isChristmas(new Date());
  try {
    const v = new URLSearchParams(location.search).get('season');
    if (v === 'christmas' || v === 'xmas') on = true;
    else if (v === 'off' || v === 'none') on = false;
  } catch {
    /* no location (tests): the date decides */
  }
  cached = on;
  return on;
}

// ── New Year ────────────────────────────────────────────────────────────────────────────────────
// Everything runs on the viewer's own clock, so everybody gets their own midnight.
//
//   25 Dec – 6 Jan   the clock tower, the stage and the wish wall stand on the town square
//   31 Dec, 1 Jan    fireworks, lanterns, the drone show and the full street party
//
//   ?nye=60                     preview: the page opens 60 seconds before midnight (-60: a minute after)
//   ?nye=2026-12-31T19:30       preview: any local time
//   ?season=off                 no New Year either

const DAY = 86_400_000;
const nextMidnight = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear() + 1, 0, 1).getTime();
};

const loadedAt = Date.now();
let shiftMs = 0;
let seasonOff = false;
let reelStart = new Date(loadedAt).setMinutes(0, 0, 0);
/** true while ?nye= is setting the clock */
export let nyePreview = false;
try {
  const q = new URLSearchParams(location.search);
  seasonOff = q.get('season') === 'off' || q.get('season') === 'none';
  const v = q.get('nye'), hour = parseFloat(q.get('hour') ?? ''); // reels give a range, 17-20
  if (hour >= 0 && hour < 24) reelStart = new Date(loadedAt).setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
  if (v !== null) {
    const at = /^-?\d+(\.\d+)?$/.test(v) ? nextMidnight(loadedAt) - Number(v) * 1000 : Date.parse(v);
    if (Number.isFinite(at)) {
      shiftMs = at - loadedAt;
      reelStart = at;
      nyePreview = true;
    }
  }
} catch {
  /* no location (tests) */
}

/** The time, ms: the viewer's clock, or the ?nye= preview running from page load. */
export const cityNow = () => Date.now() + shiftMs;
/**
 * The same for a reel, whose frames run on their own clock (`t` ms since it started). Without ?nye= it
 * starts on the hour being filmed (?hour=), so every page that renders frames agrees to the second.
 */
export const reelNow = (t: number) => reelStart + t;

export interface NewYear {
  /** the year being welcomed */
  year: number;
  /** ms until local midnight; negative afterwards */
  left: number;
  /** 0..1: how full the street party is */
  party: number;
  /** 0..1: how many fireworks are up (they also need a dark sky) */
  fireworks: number;
  /** 31 December and 1 January: lanterns with names and the drone show after dark */
  eve: boolean;
}

/** What New Year looks like at this moment, or null when it's not that time of year. */
export function newYearAt(ms: number): NewYear | null {
  if (seasonOff) return null;
  const d = new Date(ms), m = d.getMonth(), day = d.getDate();
  if (!((m === 11 && day >= 25) || (m === 0 && day <= 6))) return null;
  const year = m === 11 ? d.getFullYear() + 1 : d.getFullYear();
  const left = new Date(year, 0, 1).getTime() - ms;
  const hour = d.getHours() + d.getMinutes() / 60;
  const eve = left > 0 ? left <= DAY : left > -DAY;
  const after = -left / 60_000; // minutes since midnight
  let fireworks = 0;
  if (left > 0) fireworks = !eve || hour < 18 ? 0 : left < 60_000 ? 0.12 : 0.3; // a hush before the big one
  else if (after < 12) fireworks = 1;
  else if (after < 120) fireworks = 0.5;
  else if (eve && hour >= 18) fireworks = 0.4;
  const party = eve ? (left > 0 ? (hour >= 16 ? 1 : 0.5) : 1) : hour >= 17 ? 0.4 : 0;
  return { year, left, party, fireworks, eve };
}

/** "6 days", "07:12:33", "00:09": what's left, for the clock tower and the header. */
export function countdownText(left: number): string {
  const s = Math.max(0, Math.ceil(left / 1000)), two = (n: number) => String(n).padStart(2, '0');
  const clock = `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return s >= 86_400 ? `${Math.floor(s / 86_400)}d ${clock}` : clock;
}
