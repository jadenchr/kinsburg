// Kinsburg Doomsday: the Big Dim, a giant grumpy cloud, has come to put out the city's lights.
// Random residents are drawn; each one comments HERO or VILLAIN and is given a role to play.
// Rules and the cast, shared by the Worker (worker/src/doomsday.ts) and the browser
// (src/city/doomsday-overlay.ts draws each role by its `look`). Types: doomsday.d.mts.
//
// Every character here is Kinsburg's own. Keep it that way: no names, costumes, emblems or powers
// borrowed from comics, films or games.

/** Residents drawn when nobody says how many, the most in one round, and how long a round lasts. */
export const DRAW_DEFAULT = 16;
export const DRAW_MAX = 60;
export const HOURS_DEFAULT = 72;

/** Append-only: a resident's stored role is an index into their side's list. */
export const HEROES = [
  { look: 'porchlight', name: 'Porchlight', emoji: '💡', power: 'Turns every dark window back on' },
  { look: 'paperwing', name: 'Paperwing', emoji: '🪁', power: 'Delivers rescue by air on folded paper wings' },
  { look: 'kiln', name: 'Old Kiln', emoji: '🧱', power: 'Built of Kinsburg brick, holds up anything' },
  { look: 'tramline', name: 'Tramline', emoji: '🚋', power: 'Lays glowing rails across the sky and rides them' },
  { look: 'snowglobe', name: 'Snowglobe', emoji: '🔮', power: 'Keeps whole streets safe under glass' },
  { look: 'belltower', name: 'Belltower', emoji: '🔔', power: 'One ring and the whole town wakes up' },
  { look: 'windowbox', name: 'Window Box', emoji: '🪴', power: 'Grows vines faster than trouble can run' },
  { look: 'nightbaker', name: 'The Night Baker', emoji: '🥖', power: 'Flies by rolling pin, armed with warm bread' },
];
export const VILLAINS = [
  { look: 'rust', name: 'Madame Rust', emoji: '⚙️', power: 'Wants the ferris wheel for parts' },
  { look: 'fog', name: 'The Fogmother', emoji: '🌫️', power: 'Loses whole streets in the mist' },
  { look: 'pothole', name: 'Count Pothole', emoji: '🕳️', power: 'Opens holes where you were about to step' },
  { look: 'drizzle', name: 'Sir Drizzle', emoji: '🌧️', power: 'Rains on every picnic' },
  { look: 'unplugger', name: 'The Unplugger', emoji: '🔌', power: 'Pulls the plug at the worst moment' },
  { look: 'sockthief', name: 'The Sock Thief', emoji: '🧦', power: 'Takes exactly one of each pair' },
  { look: 'mothball', name: 'Professor Mothball', emoji: '🦋', power: 'Commands ten thousand hungry moths' },
  { look: 'dust', name: 'The Dust Duchess', emoji: '🪶', power: 'Makes the whole town sneeze' },
];
export const BOSS = { look: 'dim', name: 'The Big Dim', emoji: '☁️', power: "Eats the city's lights" };

export const castOf = (side) => (side === 'hero' ? HEROES : VILLAINS);
/** The role a resident plays. Roles repeat once a side has more players than roles. */
export const roleOf = (side, i) => castOf(side)[i % castOf(side).length];

const HERO = /^(super ?)?hero(es|s)?$/;
const VILLAIN = /^(super ?)?vil+(ai|ia|a|i)n+(s|e)?$/;
const FILLER = new Set(['i', 'im', 'm', 'am', 'a', 'an', 'the', 'me', 'be', 'is', 'team', 'side', 'join', 'choose', 'chose', 'pick', 'want', 'wanna', 'to', 'for', 'as', 'ill', 'll', 'id', 'd', 'like', 'make', 'give', 'put', 'down', 'please', 'pls', 'plz', 'super', 'go', 'going', 'with', 'gonna', 'my', 'role', 'all', 'day', 'obviously', 'definitely', 'of', 'course', 'yes', 'ok', 'okay', 'bro', 'fr', 'kinsburg', 'doomsday', 'in']);

/**
 * The side a comment picks: 'hero', 'villain' or null. "HERO", "villan 😈", "I wanna be the villain!!".
 * Everything else in the comment has to be filler, so "you're my hero", "hero tower please" and
 * "hero or villain?" pick nothing.
 */
export function parseSide(text) {
  const t = String(text ?? '').normalize('NFKC').toLowerCase().replace(/@[a-z0-9._]+/g, ' ').replace(/['’]/g, '')
    .replace(/[^a-z]+/g, ' ').trim().replace(/([a-z])\1{2,}/g, '$1');
  if (!t) return null;
  let side = null;
  for (const w of t.split(' ')) {
    const s = HERO.test(w) ? 'hero' : VILLAIN.test(w) ? 'villain' : null;
    if (!s) {
      if (!FILLER.has(w)) return null;
      continue;
    }
    if (side && side !== s) return null;
    side = s;
  }
  return side;
}
