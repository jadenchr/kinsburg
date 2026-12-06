// Christmas present, promised in the "Santa's list" Reel: everyone who lives in Kinsburg on 25
// December 2026 gets 150 town coins (exactly a rare pet). Paid from the 15-minute cron.
//
// The window opens at 00:30 UTC on the 25th (6 am in India) and closes at 12:00 UTC on the 26th, when
// the 25th is over everywhere on Earth, so anyone who moves in during Christmas Day, wherever they
// are, gets one too. One transaction marks who's owed, pays them and closes the marks, so a retry or
// two overlapping runs can never pay anyone twice.
import { eventStmt } from './city';
import { type Env, json, log } from './env';
import { snapshot } from './sim';
import { IgClient, getToken } from './instagram';

export const CHRISTMAS = { gift: 'christmas-2026', coins: 150, from: Date.parse('2026-12-25T00:30:00Z'), to: Date.parse('2026-12-26T12:00:00Z') };
const BATCH = 80;

export async function christmasGifts(env: Env, now = Date.now()) {
  const { gift, coins, from, to } = CHRISTMAS;
  if (now < from || now >= to) return { open: false, paid: [] as string[] };
  const db = env.DB, account = env.CITY_ACCOUNT.toLowerCase();
  const paid: string[] = [];
  for (let round = 0; round < 50; round++) {
    const res = await db.batch<{ handle: string }>([
      db.prepare(
        `INSERT INTO gifts (gift, handle) SELECT ?1, r.handle FROM residents r
         WHERE r.handle <> ?2 AND r.handle NOT LIKE 'vacant.lot.%' AND NOT EXISTS (SELECT 1 FROM gifts g WHERE g.gift = ?1 AND g.handle = r.handle)
         ORDER BY r.number LIMIT ?3`,
      ).bind(gift, account, BATCH),
      db.prepare(`UPDATE residents SET coins = coins + ?2 WHERE handle IN (SELECT handle FROM gifts WHERE gift = ?1 AND paid = 0)`).bind(gift, coins),
      db.prepare(`UPDATE gifts SET paid = 1 WHERE gift = ?1 AND paid = 0 RETURNING handle`).bind(gift),
    ]);
    const handles = res[2].results.map((r) => r.handle);
    if (!handles.length) break;
    paid.push(...handles);
    // their coins show on the map and on their cards
    await snapshot(env, handles, [eventStmt(env, 'gift', null, { gift, coins, n: handles.length })]);
  }
  if (paid.length) log('gift_paid', { gift, coins, n: paid.length });
  return { open: true, paid };
}

/** GET /admin/gifts: how many got the present. POST { at } runs it at a given time (tests only). */
export async function giftsAdmin(env: Env, req: Request, body: any): Promise<Response> {
  if (req.method === 'POST') {
    if (env.TEST_CLOCK !== '1') return json({ error: 'only in tests: the present pays itself on 25 December' }, 400);
    return json(await christmasGifts(env, Date.parse(body?.at)));
  }
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM gifts WHERE gift = ?1 AND paid = 1').bind(CHRISTMAS.gift).first<{ n: number }>();
  return json({ gift: CHRISTMAS.gift, coins: CHRISTMAS.coins, from: new Date(CHRISTMAS.from).toISOString(), to: new Date(CHRISTMAS.to).toISOString(), paid: r?.n ?? 0 });
}

// ── "Who stole the tree?": coins for the right guesses ──────────────────────
// At the reveal, POST /admin/whodunit { media, answer?, coins?, until?, pay? } reads every comment on the
// mystery Reel (its media id, or its link / shortcode) made before `until` (default: now), and gives
// `coins` (default 50) once to each resident whose comment names the answer (default: Santa). Without
// `pay: true` it only reports who'd get them. Non-residents are listed: coins need a house to live in.
const ANSWERS: Record<string, RegExp> = { santa: /\bsanta\b|\bclaus\b|\bst\.? ?nick\b|\bkris kringle\b|🎅/i };

export async function whodunitAdmin(env: Env, body: any): Promise<Response> {
  const token = await getToken(env);
  if (!token || !env.IG_USER_ID) return json({ error: 'Instagram not connected' }, 503);
  const ig = new IgClient(env.IG_API_BASE, token);
  const answer = String(body?.answer ?? 'santa').toLowerCase(), match = ANSWERS[answer] ?? new RegExp(`\\b${answer.replace(/[^a-z0-9 ]/g, '')}\\b`, 'i');
  const coins = Math.max(1, Math.min(500, Math.round(Number(body?.coins ?? 50))));
  const until = body?.until ? Date.parse(body.until) : Date.now();
  // the Reel: a media id, or a link like instagram.com/reel/<shortcode>/
  let media = String(body?.media ?? '').trim();
  const code = /\/(?:reel|p)\/([A-Za-z0-9_-]+)/.exec(media)?.[1] ?? (/^[A-Za-z0-9_-]{8,14}$/.test(media) && !/^\d+$/.test(media) ? media : null);
  if (code) {
    const list = await ig.get(`${env.IG_USER_ID}/media`, { fields: 'id,permalink', limit: '50' });
    media = (list?.data ?? []).find((m: any) => String(m.permalink ?? '').includes(`/${code}/`))?.id ?? '';
    if (!media) return json({ error: `no recent post with shortcode ${code}` }, 404);
  }
  if (!media) return json({ error: 'media (the mystery Reel\'s id or link) required' }, 400);
  const account = env.CITY_ACCOUNT.toLowerCase(), right = new Set<string>();
  let after: string | undefined, seen = 0;
  for (let page = 0; page < 20; page++) {
    const res = await ig.get(`${media}/comments`, { fields: 'id,text,username,timestamp', limit: '50', ...(after ? { after } : {}) });
    for (const c of res?.data ?? []) {
      seen++;
      const who = String(c.username ?? '').toLowerCase();
      if (!who || who === account || (c.timestamp && Date.parse(c.timestamp) > until)) continue;
      if (match.test(String(c.text ?? ''))) right.add(who);
    }
    after = res?.paging?.next ? res?.paging?.cursors?.after : undefined;
    if (!after) break;
  }
  const handles = [...right];
  const residents = new Set<string>();
  for (let i = 0; i < handles.length; i += 80) {
    const c = handles.slice(i, i + 80);
    const r = await env.DB.prepare(`SELECT handle FROM residents WHERE handle IN (${c.map(() => '?').join(',')})`).bind(...c).all<{ handle: string }>();
    for (const x of r.results) residents.add(x.handle);
  }
  const gift = `whodunit:${media}`, winners = handles.filter((h) => residents.has(h)), notResidents = handles.filter((h) => !residents.has(h));
  if (!body?.pay) return json({ media, answer, coins, comments: seen, right: handles.length, winners, notResidents, paid: [] });
  const paid: string[] = [];
  for (let i = 0; i < winners.length; i += 80) {
    const c = winners.slice(i, i + 80), q = c.map((_, k) => `?${k + 3}`).join(',');
    const res = await env.DB.batch<{ handle: string }>([
      env.DB.prepare(`INSERT INTO gifts (gift, handle) SELECT ?1, handle FROM residents WHERE handle IN (${q}) ON CONFLICT DO NOTHING`).bind(gift, coins, ...c),
      env.DB.prepare(`UPDATE residents SET coins = coins + ?2 WHERE handle IN (SELECT handle FROM gifts WHERE gift = ?1 AND paid = 0)`).bind(gift, coins),
      env.DB.prepare(`UPDATE gifts SET paid = 1 WHERE gift = ?1 AND paid = 0 RETURNING handle`).bind(gift),
    ]);
    const h = res[2].results.map((r) => r.handle);
    paid.push(...h);
    if (h.length) await snapshot(env, h, [eventStmt(env, 'gift', null, { gift, coins, n: h.length })]);
  }
  log('whodunit_paid', { media, answer, coins, n: paid.length });
  return json({ media, answer, coins, comments: seen, right: handles.length, winners, notResidents, paid });
}
