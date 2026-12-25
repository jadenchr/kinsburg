// Template replies to comments that aren't MOVE IN (shared/chat-replies.mjs picks the kind and the
// wording). They go into the reply queue, so they share the reply pace and pause with everything
// else; the reply queue row also marks the comment as handled (a 'skipped' row for no reply).
import { CHAT, chatKind, fillChat } from '../../shared/chat-replies.mjs';
import { JOBS, HOMES, PETS } from '../../shared/residents-format.mjs';
import { checkHandle } from './city';
import { doomsdayRoles } from './doomsday';
import { resolutionStatus } from './newyear';
import { nextCard, type IgComment } from './instagram';
import { type Env, intVar, log } from './env';

const MAX_PARAMS = 90;
/** One template reply per person per this many hours; their other comments are marked skipped. */
const PER_PERSON_HOURS = 6;

type Resident = { number: number; job: number; home: number; home_no: number | null; pet: number };

export async function queueChatReplies(env: Env, comments: IgComment[]) {
  const out = { queued: 0, skipped: 0 };
  if (env.IG_CHAT_REPLIES !== 'true' || env.IG_REPLY_ENABLED !== 'true') return out;
  const db = env.DB;
  const own = env.CITY_ACCOUNT.toLowerCase();
  const fresh = comments.filter((c) => c.id && c.username && c.username.toLowerCase() !== own && !c.repliedByUs);
  if (!fresh.length) return out;

  // already queued, sent, failed or skipped (follow-ups are stored as "<id>~<n>")
  const done = new Set<string>();
  const ids = fresh.map((c) => c.id);
  for (let i = 0; i < ids.length; i += MAX_PARAMS) {
    const part = ids.slice(i, i + MAX_PARAMS);
    const r = await db.prepare(`SELECT comment_id FROM reply_queue WHERE comment_id IN (${part.map(() => '?').join(',')})`).bind(...part).all<{ comment_id: string }>();
    for (const x of r.results) done.add(x.comment_id);
  }
  // fill in when each already-queued comment was posted (rows queued before comment_at existed)
  const dated = fresh.filter((c) => done.has(c.id) && c.at);
  if (dated.length) await db.batch(dated.map((c) => db.prepare(`UPDATE reply_queue SET comment_at = ?2 WHERE comment_id = ?1 AND comment_at IS NULL`).bind(c.id, c.at!)));
  const todo = fresh.filter((c) => !done.has(c.id)).map((c) => ({ c, k: chatKind(c.text, env.CITY_ACCOUNT), handle: checkHandle(c.username) }));
  if (!todo.length) return out;

  const handles = [...new Set(todo.map((t) => t.handle.handle))];
  const residents = new Map<string, Resident>();
  const recent = new Set<string>();
  const since = new Date(Date.now() - PER_PERSON_HOURS * 3600_000).toISOString().slice(0, 19) + 'Z';
  for (let i = 0; i < handles.length; i += MAX_PARAMS) {
    const part = handles.slice(i, i + MAX_PARAMS);
    const q = part.map(() => '?').join(',');
    const [rs, rq] = await db.batch([
      db.prepare(`SELECT handle, number, job, home, home_no, pet FROM residents WHERE handle IN (${q})`).bind(...part),
      db.prepare(`SELECT DISTINCT handle FROM reply_queue WHERE status != 'skipped' AND created_at >= ?1 AND handle IN (${part.map((_, j) => `?${j + 2}`).join(',')})`)
        .bind(since, ...part),
    ]);
    for (const r of rs.results as Array<Resident & { handle: string }>) residents.set(r.handle, r);
    for (const r of rq.results as Array<{ handle: string }>) recent.add(r.handle);
  }

  const doom = todo.some((t) => 'kind' in t.k && t.k.kind === 'doomsday') ? await doomsdayRoles(env, handles) : null;
  const wall = todo.some((t) => 'kind' in t.k && t.k.kind === 'resolution') ? await resolutionStatus(env, handles) : null;
  const max = intVar(env.IG_CHAT_MAX_PER_SCAN, 60);
  const stmts: D1PreparedStatement[] = [];
  const row = (id: string, handle: string, message: string, status: string, detail: string | null, at?: string) =>
    db.prepare(`INSERT INTO reply_queue (comment_id, handle, message, status, detail, comment_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(comment_id) DO NOTHING`)
      .bind(id, handle, message, status, detail, at ?? null);
  for (const { c, k, handle: { handle, bad } } of todo) {
    let skip: string | null = 'skip' in k ? k.skip : bad ? 'bad handle' : recent.has(handle) ? `already answered @${handle} in the last ${PER_PERSON_HOURS} h` : null;
    if (!skip && out.queued >= max) break; // the rest wait for the next scan
    const text = skip ? null : await chatText(env, k as Exclude<typeof k, { skip: string }>, handle, residents.get(handle), doom, wall?.get(handle));
    if (!skip && !text) skip = 'no template fits';
    if (skip) {
      if (skip === 'move in') continue; // welcomes handle these (processed_comments)
      stmts.push(row(c.id, handle, c.text.slice(0, 200), 'skipped', skip, c.at));
      out.skipped++;
      continue;
    }
    stmts.push(row(c.id, handle, text!, 'queued', 'auto', c.at));
    recent.add(handle);
    out.queued++;
  }
  if (stmts.length) await db.batch(stmts);
  if (out.queued) log('chat_replies_queued', out);
  return out;
}

/** The kind of reply for this person, then the next template in that kind's deck that fits. */
async function chatText(env: Env, k: { kind: string; [x: string]: unknown }, handle: string, r: Resident | undefined, doom: Awaited<ReturnType<typeof doomsdayRoles>>, wall?: 'shown' | 'held' | 'hidden'): Promise<string | null> {
  let kind = k.kind;
  const v: Record<string, string | number | null | undefined> = { h: handle, n: r?.number, thing: k.thing as string, emoji: k.emoji as string, stat: k.stat as string, friend: k.friend as string };
  if (kind === 'doomsday') {
    // no round running: it's just a friendly comment
    const d = doom?.get(handle);
    kind = d ? `doom_${d.side}` : doom ? 'doom_missed' : r ? 'hello_resident' : 'hello_new';
    Object.assign(v, { role: d?.role, emoji: d?.emoji });
  } else if (kind === 'resolution') {
    // held by the filter or taken down: say nothing
    if (r && wall !== 'shown') return null;
    kind = r ? 'resolution_ok' : 'resolution_new';
  } else if (kind === 'home') {
    const want = (HOMES as readonly string[]).indexOf(k.home as string);
    const label = String(k.home).charAt(0).toUpperCase() + String(k.home).slice(1);
    kind = r && r.home === want && r.home_no ? 'home_has' : 'home_wait';
    Object.assign(v, { home: kind === 'home_has' ? label : String(k.home), no: r?.home_no });
  } else if (kind === 'job') {
    v.job = JOBS[k.job as number];
    kind = r && r.job === k.job ? 'job_ok' : 'job_wait';
  } else if (kind === 'job_hint') {
    v.job = JOBS[k.job as number];
    v.JOB = JOBS[k.job as number].toUpperCase();
  } else if (kind === 'pet') {
    v.pet = k.pet as string;
    if (r && PETS[r.pet] !== k.pet) kind = 'hello_resident'; // rare pets need unlocking: just say hi
  } else if (kind === 'where') kind = r ? 'where_resident' : 'where_new';
  else if (kind === 'seen_me') kind = r ? 'seen_me' : 'where_new';
  else if (kind === 'praise' || kind === 'hello') kind = `${kind}_${r ? 'resident' : 'new'}`;
  const list: string[] = (CHAT as Record<string, string[]>)[kind] ?? [];
  if (!list.length) return null;
  const card = await nextCard(env, `chat_${kind}`, list.length);
  for (let i = 0; i < list.length; i++) {
    const text = fillChat(list[(card + i) % list.length], v);
    if (text) return text;
  }
  return null;
}
