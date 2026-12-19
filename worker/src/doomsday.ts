// Kinsburg Doomsday (cast and comment rules: shared/doomsday.mjs). The admin starts a round, which
// draws residents at random; a drawn resident who comments HERO or VILLAIN gets a role on that side.
// The first answer counts. Nothing is posted on Instagram from here: the draw returns a post to copy.
import { DRAW_DEFAULT, DRAW_MAX, HOURS_DEFAULT, castOf, parseSide, roleOf, type Side } from '../../shared/doomsday.mjs';
import { checkHandle, eventStmt } from './city';
import { type Env, json, log } from './env';
import type { IgComment } from './instagram';

interface Round { id: string; startedAt: string; endsAt: string }
interface CastRow { handle: string; side: Side | null; role: number | null }

const MAX_PARAMS = 90;
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

/** The running round, or null when there is none or its time is up. */
async function getRound(env: Env, now = Date.now()): Promise<Round | null> {
  const row = await env.DB.prepare(`SELECT value FROM meta WHERE key = 'doomsday'`).first<{ value: string }>();
  if (!row) return null;
  try {
    const r = JSON.parse(row.value) as Round;
    return Date.parse(r.endsAt) > now ? r : null;
  } catch {
    return null;
  }
}
const putRound = (env: Env, r: Round) =>
  env.DB.prepare(`INSERT INTO meta (key, value) VALUES ('doomsday', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(r));

/** Everyone drawn this round who still lives here, in the order they answered. */
const castRows = async (env: Env, round: string) =>
  (await env.DB.prepare(
    `SELECT c.handle, c.side, c.role FROM doomsday_cast c JOIN residents r ON r.handle = c.handle
     WHERE c.round = ?1 ORDER BY c.chosen_at IS NULL, c.chosen_at, c.drawn_at, c.handle`,
  ).bind(round).all<CastRow>()).results;

// ---------------------------------------------------------------- comments

/** HERO / VILLAIN from drawn residents. Safe to run on the same comments again: only a first answer is stored. */
export async function processDoomsdayComments(env: Env, comments: IgComment[], now = Date.now()) {
  const report = { heroes: [] as string[], villains: [] as string[] };
  const round = await getRound(env, now);
  if (!round) return report;
  const picks = new Map<string, { id: string; side: Side; at: string }>();
  for (const c of comments) {
    if (!c.id || !c.username) continue;
    const side = parseSide(c.text);
    if (!side) continue;
    // comments from before the round don't count (the webhook sends no time: those are new)
    const at = c.at ? Date.parse(c.at) : now;
    if (!Number.isFinite(at) || at < Date.parse(round.startedAt)) continue;
    const { handle, bad } = checkHandle(c.username);
    if (bad) continue;
    const had = picks.get(handle);
    if (!had || iso(at) < had.at) picks.set(handle, { id: c.id, side, at: iso(at) });
  }
  if (!picks.size) return report;

  const cast = await castRows(env, round.id);
  const waiting = new Set(cast.filter((c) => !c.side).map((c) => c.handle));
  const used: Record<Side, number[]> = { hero: castOf('hero').map(() => 0), villain: castOf('villain').map(() => 0) };
  for (const c of cast) if (c.side && c.role !== null) used[c.side][c.role % used[c.side].length]++;

  const stmts: D1PreparedStatement[] = [];
  for (const [handle, p] of [...picks].sort((a, b) => (a[1].at < b[1].at ? -1 : 1))) {
    if (!waiting.has(handle)) continue;
    // a random role among the ones fewest people play, so nobody repeats until a side is full
    const n = used[p.side], least = Math.min(...n);
    const free = n.map((x, i) => (x === least ? i : -1)).filter((i) => i >= 0);
    const role = free[Math.floor(Math.random() * free.length)];
    n[role]++;
    stmts.push(
      env.DB.prepare(`UPDATE doomsday_cast SET side = ?3, role = ?4, comment_id = ?5, chosen_at = ?6 WHERE round = ?1 AND handle = ?2 AND side IS NULL`)
        .bind(round.id, handle, p.side, role, p.id, p.at),
      eventStmt(env, 'doomsday_role', handle, { round: round.id, side: p.side, role: roleOf(p.side, role).name }),
    );
    (p.side === 'hero' ? report.heroes : report.villains).push(handle);
  }
  if (stmts.length) await env.DB.batch(stmts);
  return report;
}

/** What these people are in the running round, for the replies: a role, 'drawn' (no answer yet) or absent. */
export async function doomsdayRoles(env: Env, handles: string[]) {
  const round = await getRound(env);
  if (!round) return null;
  const out = new Map<string, { side: Side; role: string; emoji: string }>();
  for (let i = 0; i < handles.length; i += MAX_PARAMS) {
    const part = handles.slice(i, i + MAX_PARAMS);
    const r = await env.DB.prepare(`SELECT handle, side, role FROM doomsday_cast WHERE round = ? AND side IS NOT NULL AND handle IN (${part.map(() => '?').join(',')})`)
      .bind(round.id, ...part).all<CastRow>();
    for (const c of r.results) {
      const role = roleOf(c.side!, c.role ?? 0);
      out.set(c.handle, { side: c.side!, role: role.name, emoji: role.emoji });
    }
  }
  return out;
}

// ---------------------------------------------------------------- public view

/** The Doomsday part of town.json, or null when no round is running. */
export async function getDoomsday(env: Env) {
  const round = await getRound(env);
  if (!round) return null;
  const cast = await castRows(env, round.id);
  return {
    ...round,
    cast: cast.filter((c) => c.side).map((c) => ({ handle: c.handle, side: c.side!, role: c.role ?? 0 })),
    waiting: cast.filter((c) => !c.side).map((c) => c.handle),
  };
}

// ---------------------------------------------------------------- admin

/** Draw `count` more residents at random (never the city account, held plots or anyone already drawn). */
async function draw(env: Env, round: Round, count: number): Promise<string[]> {
  const r = await env.DB.prepare(
    `INSERT INTO doomsday_cast (round, handle)
     SELECT ?1, handle FROM residents WHERE handle <> ?2 AND handle NOT LIKE 'vacant.lot.%'
       AND handle NOT IN (SELECT handle FROM doomsday_cast WHERE round = ?1)
     ORDER BY random() LIMIT ?3 RETURNING handle`,
  ).bind(round.id, env.CITY_ACCOUNT.toLowerCase(), count).all<{ handle: string }>();
  return r.results.map((x) => x.handle);
}

/** A caption to copy. Instagram takes at most 20 @mentions in one, so bigger draws come as several. */
function posts(handles: string[], endsAt: string): string[] {
  const out: string[] = [];
  const until = new Date(endsAt).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < handles.length; i += 20) {
    out.push(`KINSBURG DOOMSDAY ☁️ The Big Dim is coming for our lights.\n\nThe town has drawn these residents:\n${handles.slice(i, i + 20).map((h) => `@${h}`).join(' ')}\n\nPick a side. Comment HERO or VILLAIN and you get your role. You have until ${until}.`);
  }
  return out;
}

const wholeNumber = (v: unknown, def: number, max: number) => {
  const n = v === undefined ? def : Number(v);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

/**
 * GET  /admin/doomsday                         the running round: who has a role, who hasn't answered
 * POST /admin/doomsday/start { count?, hours? }  start a round and draw residents
 * POST /admin/doomsday/draw  { count }           draw more (when people don't answer)
 * POST /admin/doomsday/end                       end it now
 */
export async function doomsdayAdmin(env: Env, req: Request, path: string, body: any): Promise<Response | null> {
  if (!path.startsWith('/admin/doomsday')) return null;
  if (req.method === 'GET') return path === '/admin/doomsday' ? json({ doomsday: await getDoomsday(env) }) : null;
  const round = await getRound(env);

  if (path === '/admin/doomsday/start') {
    if (round) return json({ error: 'a round is already running (end it first)' }, 409);
    const count = wholeNumber(body?.count, DRAW_DEFAULT, DRAW_MAX), hours = wholeNumber(body?.hours, HOURS_DEFAULT, 24 * 14);
    if (!count || !hours) return json({ error: `count must be 1 to ${DRAW_MAX} and hours 1 to ${24 * 14}` }, 400);
    const now = Date.now();
    const next: Round = { id: `doomsday-${iso(now).replace(/\D/g, '')}`, startedAt: iso(now), endsAt: iso(now + hours * 3600_000) };
    const drawn = await draw(env, next, count);
    if (!drawn.length) return json({ error: 'nobody to draw' }, 409);
    await env.DB.batch([putRound(env, next), eventStmt(env, 'doomsday_start', null, { round: next.id, drawn })]);
    log('doomsday_start', { round: next.id, drawn: drawn.length });
    return json({ ...next, drawn, posts: posts(drawn, next.endsAt) });
  }
  if (!round) return json({ error: 'no round running' }, 409);
  if (path === '/admin/doomsday/draw') {
    const count = wholeNumber(body?.count, 1, DRAW_MAX);
    if (!count) return json({ error: `count must be 1 to ${DRAW_MAX}` }, 400);
    const drawn = await draw(env, round, count);
    await env.DB.batch([eventStmt(env, 'doomsday_draw', null, { round: round.id, drawn })]);
    return json({ drawn, posts: posts(drawn, round.endsAt) });
  }
  if (path === '/admin/doomsday/end') {
    await env.DB.batch([putRound(env, { ...round, endsAt: iso(Date.now()) }), eventStmt(env, 'doomsday_end', null, { round: round.id })]);
    return json({ ended: round.id });
  }
  return null;
}
