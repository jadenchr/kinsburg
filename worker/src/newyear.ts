// New Year resolutions (rules and filter: shared/newyear.mjs). A resident comments "RESOLUTION ..." on
// any post; the latest one goes on the wish wall in the town square and on their house card. What the
// filter isn't sure about is held until the owner shows it. Nothing here posts to Instagram.
import { RESOLUTIONS, checkResolution, parseResolution } from '../../shared/newyear.mjs';
import { checkHandle, eventStmt } from './city';
import { type Env, json } from './env';
import type { IgComment } from './instagram';

const MAX_PARAMS = 90;
/** Most resolutions sent to the map (the newest). */
const PUBLIC_MAX = 150;
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

/** Comments that are a resolution aren't also a build request, a job or a vote ("RESOLUTION build a castle"). */
export const notResolutions = (comments: IgComment[]) => comments.filter((c) => !parseResolution(c.text));

/** Safe to run on the same comments again: only a newer comment replaces what someone already has. */
export async function processResolutions(env: Env, comments: IgComment[], now = Date.now()) {
  const report = { shown: [] as string[], held: [] as string[] };
  if (now < RESOLUTIONS.from || now >= RESOLUTIONS.to) return report;
  const latest = new Map<string, { id: string; text: string; at: string }>();
  for (const c of comments) {
    if (!c.id || !c.username) continue;
    const text = parseResolution(c.text);
    if (!text) continue;
    const at = c.at ? Date.parse(c.at) : now; // the webhook sends no time: those are new
    if (!Number.isFinite(at) || at < RESOLUTIONS.from) continue;
    const { handle, bad } = checkHandle(c.username);
    if (bad || handle === env.CITY_ACCOUNT.toLowerCase()) continue;
    const had = latest.get(handle);
    if (!had || iso(at) > had.at) latest.set(handle, { id: c.id, text, at: iso(at) });
  }
  if (!latest.size) return report;

  const db = env.DB, handles = [...latest.keys()];
  const lives = new Set<string>(), has = new Map<string, { comment_id: string; at: string }>();
  for (let i = 0; i < handles.length; i += MAX_PARAMS) {
    const part = handles.slice(i, i + MAX_PARAMS), q = part.map(() => '?').join(',');
    const [r, h] = await db.batch([
      db.prepare(`SELECT handle FROM residents WHERE handle IN (${q})`).bind(...part),
      db.prepare(`SELECT handle, comment_id, at FROM resolutions WHERE year = ? AND handle IN (${q})`).bind(RESOLUTIONS.year, ...part),
    ]);
    for (const x of r.results as { handle: string }[]) lives.add(x.handle);
    for (const x of h.results as { handle: string; comment_id: string; at: string }[]) has.set(x.handle, x);
  }
  const stmts: D1PreparedStatement[] = [];
  for (const [handle, l] of latest) {
    const old = has.get(handle);
    // someone who moves in later is picked up by a later scan
    if (!lives.has(handle) || (old && (old.comment_id === l.id || old.at >= l.at))) continue;
    const c = checkResolution(l.text);
    stmts.push(
      db.prepare(
        `INSERT INTO resolutions (year, handle, text, status, why, comment_id, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(year, handle) DO UPDATE SET text = excluded.text, status = excluded.status, why = excluded.why, comment_id = excluded.comment_id, at = excluded.at
         WHERE excluded.at > resolutions.at`,
      ).bind(RESOLUTIONS.year, handle, c.ok ? c.text : l.text.slice(0, 300), c.ok ? 'shown' : 'held', c.ok ? null : c.why, l.id, l.at),
      eventStmt(env, 'resolution', handle, { year: RESOLUTIONS.year, held: c.ok ? null : c.why }),
    );
    (c.ok ? report.shown : report.held).push(handle);
  }
  for (let i = 0; i < stmts.length; i += 80) await db.batch(stmts.slice(i, i + 80));
  return report;
}

/** Whose resolution is on the wall, for the replies. */
export async function resolutionStatus(env: Env, handles: string[]) {
  const out = new Map<string, 'shown' | 'held' | 'hidden'>();
  for (let i = 0; i < handles.length; i += MAX_PARAMS) {
    const part = handles.slice(i, i + MAX_PARAMS);
    const r = await env.DB.prepare(`SELECT handle, status FROM resolutions WHERE year = ? AND handle IN (${part.map(() => '?').join(',')})`)
      .bind(RESOLUTIONS.year, ...part).all<{ handle: string; status: 'shown' | 'held' | 'hidden' }>();
    for (const x of r.results) out.set(x.handle, x.status);
  }
  return out;
}

/** The New Year part of town.json: resolutions on the wall, newest first. Null outside the season. */
export async function getNewYear(env: Env, now = Date.now()) {
  if (now < RESOLUTIONS.from || now >= RESOLUTIONS.to) return null;
  const r = await env.DB.prepare(
    `SELECT x.handle, x.text FROM resolutions x JOIN residents r ON r.handle = x.handle
     WHERE x.year = ?1 AND x.status = 'shown' ORDER BY x.at DESC, x.handle LIMIT ?2`,
  ).bind(RESOLUTIONS.year, PUBLIC_MAX).all<{ handle: string; text: string }>();
  return { year: RESOLUTIONS.year, resolutions: r.results };
}

/**
 * GET  /admin/newyear                       every resolution, the held ones first
 * POST /admin/newyear { handle, show }      show: true puts a held one on the wall, false takes it down
 */
export async function newYearAdmin(env: Env, req: Request, body: any): Promise<Response> {
  if (req.method === 'POST') {
    const { handle, bad } = checkHandle(String(body?.handle ?? ''));
    if (bad || typeof body?.show !== 'boolean') return json({ error: 'need handle and show (true or false)' }, 400);
    const row = await env.DB.prepare(`UPDATE resolutions SET status = ?3 WHERE year = ?1 AND handle = ?2 RETURNING handle, text, status`)
      .bind(RESOLUTIONS.year, handle, body.show ? 'shown' : 'hidden').first();
    return row ? json(row) : json({ error: 'no resolution from them' }, 404);
  }
  const r = await env.DB.prepare(`SELECT handle, text, status, why, at FROM resolutions WHERE year = ?1 ORDER BY status = 'held' DESC, at DESC LIMIT 500`).bind(RESOLUTIONS.year).all();
  return json({ year: RESOLUTIONS.year, resolutions: r.results });
}
