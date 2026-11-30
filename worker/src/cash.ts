// City cash (shared/economy.mjs): the city's budget in dollars, kept as a ledger (migration 0011).
// Income: $1,500 per move-in (moveInStmt, from every join path) and per new follower
// (recordFollowers, from the poller). Spending happens in the daily build run (builds.ts).
import { CASH_PER_FOLLOWER, CASH_PER_MOVE_IN, HOME_PRICE, HOUSE_VALUE, PRICE_TIERS, buildPrice } from '../../shared/economy.mjs';
import { cityDayAt } from '../../shared/residents-format.mjs';
import { eventStmt } from './city';
import { type Env, intVar, json, log } from './env';
import type { IgClient } from './instagram';

type LedgerKind = 'seed' | 'move_in' | 'follows' | 'build' | 'home' | 'adjust';

/** One ledger row; a non-null `ref` happens at most once (unique index), so retries never double-count. */
export function ledgerStmt(env: Env, kind: LedgerKind, amount: number, opts: { handle?: string | null; ref?: string | null; note?: string | null } = {}) {
  return env.DB.prepare('INSERT INTO city_ledger (kind, amount, handle, ref, note) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING')
    .bind(kind, Math.round(amount), opts.handle ?? null, opts.ref ?? null, opts.note ?? null);
}

/** $1,500 for a new resident (never for the city's own account or placeholder lots). */
export function moveInStmt(env: Env, handle: string): D1PreparedStatement | null {
  if (!handle || handle === env.CITY_ACCOUNT.toLowerCase() || handle.startsWith('vacant.lot.')) return null;
  return ledgerStmt(env, 'move_in', CASH_PER_MOVE_IN, { handle, ref: `join:${handle}` });
}

export async function cityCash(env: Env): Promise<number> {
  const r = await env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS cash FROM city_ledger').first<{ cash: number }>();
  return Math.floor(r?.cash ?? 0);
}

async function getMetaNum(env: Env, key: string): Promise<number | null> {
  const r = await env.DB.prepare('SELECT value FROM meta WHERE key = ?1').bind(key).first<{ value: string }>();
  return r ? Number(r.value) : null;
}
const setMetaStmt = (env: Env, key: string, value: string | number) =>
  env.DB.prepare('INSERT INTO meta (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, String(value));

/**
 * New followers pay $1,500 each, counted above the highest follower count seen so far (so an
 * unfollow and refollow never pays twice). The first reading only sets the mark. At most every
 * FOLLOWERS_CHECK_MINUTES (default 60).
 */
export async function recordFollowers(env: Env, ig: IgClient, now = Date.now()) {
  if (!env.IG_USER_ID) return { skipped: 'no account' };
  const last = await getMetaNum(env, 'followers_checked_at');
  // intVar treats 0 as unset, but 0 here means "every poll" (tests)
  const mins = env.FOLLOWERS_CHECK_MINUTES === '0' ? 0 : intVar(env.FOLLOWERS_CHECK_MINUTES, 60);
  const every = mins * 60_000;
  if (last && now - last < every) return { skipped: 'checked recently' };
  let count: number;
  try {
    const me = await ig.get(env.IG_USER_ID, { fields: 'followers_count' });
    count = Number(me?.followers_count);
  } catch (err) {
    log('followers_failed', { error: String(err) });
    return { error: String(err) };
  }
  if (!Number.isFinite(count) || count < 0) return { error: 'no followers_count' };
  const peak = await getMetaNum(env, 'followers_peak');
  const stmts = [setMetaStmt(env, 'followers_checked_at', now), setMetaStmt(env, 'followers_count', count)];
  let paid = 0;
  if (peak === null) stmts.push(setMetaStmt(env, 'followers_peak', count));
  else if (count > peak) {
    paid = (count - peak) * CASH_PER_FOLLOWER;
    stmts.push(
      ledgerStmt(env, 'follows', paid, { ref: `follows:${peak}-${count}`, note: `${count - peak} new followers (${peak} → ${count})` }),
      setMetaStmt(env, 'followers_peak', count),
      eventStmt(env, 'cash_follows', null, { from: peak, to: count, paid }),
    );
  }
  await env.DB.batch(stmts);
  const goal = await checkFollowGoal(env, count, now).catch((err) => (log('goal_failed', { error: String(err) }), null));
  return { count, peak, paid, ...(goal ? { goal } : {}) };
}

// ── The follower goal ───────────────────────────────────────────────────────
// A public promise made in a Reel: "get us to 247 followers and the city builds a ferris wheel".
// Kept in meta 'follow_goal'. When the follower count reaches the target, the city builds it the
// same hour (paid from the bank, like any build) and the goal is marked done: once, however many
// polls race, because the goal row is claimed with a conditional update first.
export interface FollowGoal { kind: string; target: number; from: number; setAt: string; done?: { at: string; buildId: number; followers: number } }

export async function getFollowGoal(env: Env): Promise<FollowGoal | null> {
  const r = await env.DB.prepare(`SELECT value FROM meta WHERE key = 'follow_goal'`).first<{ value: string }>();
  try { return r ? (JSON.parse(r.value) as FollowGoal) : null; } catch { return null; }
}

export async function checkFollowGoal(env: Env, followers: number, now = Date.now()) {
  const db = env.DB;
  const row = await db.prepare(`SELECT value FROM meta WHERE key = 'follow_goal'`).first<{ value: string }>();
  if (!row) return null;
  const g = JSON.parse(row.value) as FollowGoal;
  if (g.done || followers < g.target) return null;
  const at = new Date(now).toISOString().replace(/\.\d+Z$/, 'Z');
  const claimed = JSON.stringify({ ...g, done: { at, buildId: 0, followers } });
  const won = await db.prepare(`UPDATE meta SET value = ?1 WHERE key = 'follow_goal' AND value = ?2`).bind(claimed, row.value).run();
  if (!won.meta.changes) return null; // another poll got there first
  const price = buildPrice(g.kind), day = cityDayAt(env.CITY_FOUNDED_ISO, now), account = env.CITY_ACCOUNT.toLowerCase();
  const b = await db.prepare(
    `INSERT INTO builds (kind, by_handle, day, likes, requests, pop) VALUES (?1, ?2, ?3, 0, 0, (SELECT COALESCE(MAX(number), 0) FROM residents)) RETURNING id`,
  ).bind(g.kind, account, day).first<{ id: number }>();
  const done: FollowGoal = { ...g, done: { at, buildId: b!.id, followers } };
  await db.batch([
    ledgerStmt(env, 'build', -price, { handle: account, ref: `goal:${g.kind}:${g.target}`, note: `${g.kind} for reaching ${g.target} followers` }),
    setMetaStmt(env, 'follow_goal', JSON.stringify(done)),
    eventStmt(env, 'goal_reached', null, { kind: g.kind, target: g.target, followers, buildId: b!.id, price }),
  ]);
  log('goal_reached', { kind: g.kind, target: g.target, followers, buildId: b!.id });
  return done;
}

/** GET /admin/goal · POST /admin/goal { kind, target } sets a new goal (from today's count) · { clear: true } */
export async function goalAdmin(env: Env, req: Request, body: any): Promise<Response> {
  if (req.method === 'GET') return json({ goal: await getFollowGoal(env), followers: await getMetaNum(env, 'followers_count') });
  if (body?.clear) {
    await env.DB.prepare(`DELETE FROM meta WHERE key = 'follow_goal'`).run();
    return json({ goal: null });
  }
  const kind = String(body?.kind ?? ''), target = Math.round(Number(body?.target));
  if (!kind || !Number.isFinite(target) || target < 1) return json({ error: 'kind (a build kind, e.g. ferris) and target (followers) required' }, 400);
  const from = (await getMetaNum(env, 'followers_count')) ?? 0;
  const goal: FollowGoal = { kind, target, from, setAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
  await env.DB.batch([setMetaStmt(env, 'follow_goal', JSON.stringify(goal))]);
  return json({ goal, followers: from });
}

/** What town.json shows: the balance, prices, recent money in and out, and the waitlist. */
export async function getCashPublic(env: Env) {
  const db = env.DB;
  const [cash, recent, builds, homes, followers, goal] = await Promise.all([
    cityCash(env),
    db.prepare('SELECT at, kind, amount, handle, note FROM city_ledger ORDER BY id DESC LIMIT 12').all<{ at: string; kind: string; amount: number; handle: string | null; note: string | null }>(),
    db.prepare(
      `SELECT kind, SUM(likes) AS likes, COUNT(*) AS count FROM build_requests WHERE status = 'open'
       GROUP BY kind ORDER BY likes DESC, count DESC, MIN(created_at) ASC LIMIT 10`,
    ).all<{ kind: string; likes: number; count: number }>(),
    db.prepare(`SELECT handle, kind, at FROM home_queue WHERE status = 'waiting' ORDER BY at, comment_id LIMIT 50`).all<{ handle: string; kind: 'villa' | 'skyscraper'; at: string }>(),
    getMetaNum(env, 'followers_count'),
    getFollowGoal(env),
  ]);
  return {
    cash,
    followers,
    income: { follower: CASH_PER_FOLLOWER, moveIn: CASH_PER_MOVE_IN },
    // the public follower goal ("247 followers = a ferris wheel"), with its price
    goal: goal ? { ...goal, price: buildPrice(goal.kind) } : null,
    prices: { house: HOUSE_VALUE, tiers: PRICE_TIERS, villa: HOME_PRICE.villa, skyscraper: HOME_PRICE.skyscraper },
    recent: recent.results,
    waitlist: {
      builds: builds.results.map((b) => ({ ...b, price: buildPrice(b.kind) })),
      homes: homes.results.map((h) => ({ ...h, price: HOME_PRICE[h.kind] })),
    },
  };
}

/** GET /admin/cash (balance + last 50 ledger rows) · POST /admin/cash { amount, note } adds or removes money. */
export async function cashAdmin(env: Env, req: Request, body: any): Promise<Response> {
  if (req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM city_ledger ORDER BY id DESC LIMIT 50').all();
    return json({ cash: await cityCash(env), ledger: rows.results });
  }
  const amount = Math.round(Number(body?.amount));
  if (!Number.isFinite(amount) || amount === 0) return json({ error: 'amount (a non-zero number of dollars) required' }, 400);
  await env.DB.batch([ledgerStmt(env, 'adjust', amount, { note: String(body?.note ?? 'admin adjustment').slice(0, 200) })]);
  return json({ cash: await cityCash(env) });
}
