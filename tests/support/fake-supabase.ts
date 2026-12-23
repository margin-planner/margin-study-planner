import { createHash, randomInt, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { as, database, type Claims } from './database.ts'

/**
 * A small stand-in for Supabase on this computer: the sign-in and data requests Margin makes,
 * answered by a real (in-memory) Postgres with the real migrations and security rules.
 * It is still a stand-in: it can't prove that the live project is set up correctly.
 */
const db = await database()
const codes = new Map<string, { code: string; until: number }>(), links = new Map<string, { email: string; challenge: string }>(), refresh = new Map<string, string>()
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const claims = (q: IncomingMessage): Claims | null => { try { const c = JSON.parse(Buffer.from((q.headers.authorization ?? '').split('.')[1], 'base64url').toString()); return c.sub && c.exp > Date.now() / 1000 ? c : null } catch { return null } }
class Refused extends Error { status: number; body: object; constructor(status: number, body: object) { super(); this.status = status; this.body = body } }
const ident = (s: string) => { if (!/^[a-z_]+$/.test(s)) throw new Refused(400, { message: 'bad name' }); return `"${s}"` }

async function user(email: string) {
  const found = (await db.query<{ id: string }>('select id from auth.users where email = $1', [email])).rows[0]
  return found?.id ?? (await db.query<{ id: string }>('insert into auth.users(id, email) values ($1, $2) returning id', [randomUUID(), email])).rows[0].id
}
async function session(email: string, method = 'otp') {
  const id = await user(email), now = Math.floor(Date.now() / 1000), token = randomUUID()
  refresh.set(token, email)
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, email, role: 'authenticated', exp: now + 3600, amr: [{ method, timestamp: now }] })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: token, user: { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }
}

async function auth(path: string, url: URL, body: Record<string, string>, who: Claims | null) {
  if (path === 'otp') {
    if (body.email.startsWith('limited')) throw new Refused(429, { code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' })
    await user(body.email); codes.set(body.email, { code: String(randomInt(100_000, 1_000_000)), until: Date.now() + 3_600_000 })
    if (body.code_challenge) links.set(randomUUID(), { email: body.email, challenge: body.code_challenge })
    return {}
  }
  if (path === 'verify') {
    const c = codes.get(body.email)
    if (!c || c.code !== body.token || c.until < Date.now()) throw new Refused(403, { code: 'otp_expired', msg: 'Token has expired or is invalid' })
    codes.delete(body.email); return session(body.email)
  }
  if (path === 'token' && url.searchParams.get('grant_type') === 'refresh_token') { const e = refresh.get(body.refresh_token); if (!e) throw new Refused(400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }); return session(e) }
  if (path === 'token') {
    const l = links.get(body.auth_code); links.delete(body.auth_code)
    if (!l || createHash('sha256').update(body.code_verifier ?? '').digest('base64url') !== l.challenge) throw new Refused(400, { code: 'bad_code_verifier', msg: 'code challenge does not match' })
    return session(l.email)
  }
  if (path === 'user') { if (!who) throw new Refused(401, { msg: 'no session' }); return { id: who.sub } }
  return {}
}

const SKIP = new Set(['select', 'order', 'limit', 'on_conflict', 'columns', 'offset'])
/** Pretend that migration 0004 isn't applied (as on the live project today). */
let offline0004 = false
async function rest(q: IncomingMessage, table: string, url: URL, body: unknown, who: Claims | null): Promise<{ rows: Record<string, unknown>[] | null; count: number | null; value?: unknown }> {
  const run = async (sql: string, params: unknown[]) => { const r = await as(db, who, sql, params); if (r.error) throw new Refused(r.error.code === '42501' ? (who ? 403 : 401) : r.error.code.startsWith('23') ? (r.error.code === '23514' ? 400 : 409) : 400, r.error); return r.rows }
  if (table.startsWith('rpc/')) { if (offline0004 && table === 'rpc/sync_state') throw new Refused(404, { code: 'PGRST202', message: 'no function' }); const r = await run(`select to_jsonb(public.${ident(table.slice(4))}()) v`, []); return { rows: null, value: r[0]?.v ?? null, count: 0 } }
  const params: unknown[] = [], where: string[] = [], p = (v: unknown) => `$${params.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v)}`
  for (const [k, v] of url.searchParams) if (!SKIP.has(k)) { const several = /^in\.\((.*)\)$/s.exec(v); if (several) { where.push(`${ident(k)}::text = any (${p(`{${several[1]}}`)}::text[])`); continue }
    const m = /^(eq|gte?|lte)\.(.*)$/s.exec(v); if (!m) throw new Refused(400, { message: `filter ${v}` }); where.push(k === 'updated_at' ? `updated_at ${{ eq: '=', gte: '>=', gt: '>', lte: '<=' }[m[1]]} ${p(m[2])}::timestamptz` : `${ident(k)}::text ${m[1] === 'eq' ? '=' : '>'} ${p(m[2])}`) }
  const cond = where.length ? ` where ${where.join(' and ')}` : '', t = `public.${ident(table)}`, prefer = String(q.headers.prefer ?? ''), cap = 1000   // Supabase's default limit per answer
  const known = new Set((await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [table])).rows.map(r => r.column_name))
  const cols = (rows: object[]) => { const cs = [...new Set(rows.flatMap(r => Object.keys(r)))], bad = cs.find(c => !known.has(c)); if (bad) throw new Refused(400, { code: 'PGRST204', message: `Could not find the '${bad}' column` }); return cs }
  const text = (rows: Record<string, unknown>[]) => rows   // (to_jsonb below already gives the API's text formats)
  if (q.method === 'GET') {
    const n = prefer.includes('count=exact') ? Number((await run(`select count(*) n from ${t}${cond}`, params))[0].n) : null, limit = Math.min(cap, Number(url.searchParams.get('limit') ?? cap)), order = url.searchParams.get('order')?.split('.')[0]
    return { rows: text((await run(`select to_jsonb(x) j from (select * from ${t}${cond}${order ? ` order by ${ident(order)}::text` : ''} limit ${limit}) x`, params)).map(r => r.j as Record<string, unknown>)), count: n }
  }
  if (q.method === 'POST') {
    const rows = [body].flat() as Record<string, unknown>[], cs = cols(rows), key = url.searchParams.get('on_conflict')
    const missing = (r: Record<string, unknown>, c: string) => c in r ? p(r[c]) : prefer.includes('missing=default') ? 'default' : 'null'
    const values = rows.map(r => `(${cs.map(c => missing(r, c)).join(', ')})`).join(', ')
    const conflict = !key ? '' : prefer.includes('merge-duplicates') ? ` on conflict (${ident(key)}) do update set ${cs.map(c => `${ident(c)} = excluded.${ident(c)}`).join(', ')}` : ` on conflict (${ident(key)}) do nothing`
    return { rows: (await run(`insert into ${t} (${cs.map(ident).join(', ')}) values ${values}${conflict} returning to_jsonb(${ident(table)}) j`, params)).map(r => r.j as Record<string, unknown>), count: null }
  }
  if (q.method === 'PATCH') { const set = cols([body as object]).map(c => `${ident(c)} = ${p((body as Record<string, unknown>)[c])}`).join(', '); return { rows: (await run(`update ${t} set ${set}${cond} returning to_jsonb(${ident(table)}) j`, params)).map(r => r.j as Record<string, unknown>), count: null } }
  return { rows: (await run(`delete from ${t}${cond} returning to_jsonb(${ident(table)}) j`, params)).map(r => r.j as Record<string, unknown>), count: null }
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
createServer((q, r) => {
  let raw = ''
  q.on('data', d => { raw += d }).on('end', async () => {
    const url = new URL(q.url!, 'http://x'), send = (status: number, body: unknown, more = {}) => { r.writeHead(status, { ...CORS, 'content-type': 'application/json', ...more }); r.end(status === 204 ? '' : JSON.stringify(body)) }
    if (q.method === 'OPTIONS') return send(204, null)
    try {
      const body = raw ? JSON.parse(raw) : {}, who = claims(q)
      if (url.pathname === '/health') return send(200, { ok: true })
      // For the tests only: the code and link an email would hold, and a look inside the database.
      if (url.pathname === '/test/code') return send(200, codes.get(url.searchParams.get('email')!) ?? {})
      if (url.pathname === '/test/link') return send(200, { code: [...links].filter(([, l]) => l.email === url.searchParams.get('email')).pop()?.[0] })
      if (url.pathname === '/test/without-0004') { offline0004 = url.searchParams.get('on') === '1'; return send(200, {}) }
      if (url.pathname === '/test/revoke') { for (const [t, e] of refresh) if (e === url.searchParams.get('email')) refresh.delete(t); return send(200, {}) }
      if (url.pathname === '/test/session') return send(200, await session(url.searchParams.get('email')!))
      if (url.pathname === '/test/sql') return send(200, (await db.query(body.sql, body.params)).rows)
      if (url.pathname.startsWith('/auth/v1/')) { const path = url.pathname.slice(9); return send(path === 'logout' ? 204 : 200, await auth(path, url, body, who)) }
      if (url.pathname.startsWith('/rest/v1/')) {
        const { rows, count, value } = await rest(q, url.pathname.slice(9), url, body, who), one = String(q.headers.accept).includes('vnd.pgrst.object')
        if (value !== undefined && value !== null) return send(200, value)
        if (one && rows?.length !== 1) return send(406, { code: 'PGRST116', message: 'not one row', details: `The result contains ${rows?.length ?? 0} rows` })
        return send(rows ? 200 : 204, one ? rows![0] : rows, { 'content-range': `*/${count ?? '*'}` })
      }
      send(404, {})
    } catch (e) { if (e instanceof Refused) send(e.status, e.body); else { console.error(e); send(500, { message: String(e) }) } }
  })
}).listen(54399, '127.0.0.1', () => console.log('fake Supabase on http://127.0.0.1:54399'))
