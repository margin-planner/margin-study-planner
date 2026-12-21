// Independent, encrypted backups of Margin's database, and a restore that proves itself.
// How to use it, and where to keep the files: docs/BACKUP_AND_RECOVERY.md
//
//   node scripts/backup.mjs create  <folder> [--keep 30]   needs BACKUP_DATABASE_URL and BACKUP_PASSPHRASE
//   node scripts/backup.mjs status  <folder>               is the newest backup from the last 26 hours, and intact?
//   node scripts/backup.mjs verify  <file>                 needs BACKUP_PASSPHRASE
//   node scripts/backup.mjs drill   <file>                 restores into a temporary database in memory and compares
//   node scripts/backup.mjs restore <file>                 needs RESTORE_DATABASE_URL: an EMPTY project with all migrations
// Databases on the internet also need BACKUP_CA_FILE (their certificate).
//
// Reads everything in one read-only snapshot, so records always fit together. Sign-in secrets
// (password hashes, tokens) are never copied: after a restore people simply ask for a new code.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { createGunzip, createGzip } from 'node:zlib'

const MAGIC = Buffer.from('MARGINB2')
/** In the order they must be restored: owners first, then what points to them. */
export const TABLES = ['auth.users', 'auth.identities', 'public.profiles', 'public.user_settings', 'public.subjects', 'public.tasks', 'public.timetable_slots', 'public.calendar_events', 'public.study_sessions', 'public.goals', 'public.active_timers']
const SECRET = /password|token|confirmation_token|recovery/i
const PAGE = 2000
const sha = lines => { const h = createHash('sha256'); for (const l of lines) h.update(l).update('\n'); return h.digest('hex') }
const quote = c => `"${c.replace(/"/g, '""')}"`
const split = t => t.split('.')

async function columns(db, table) {
  const [s, t] = split(table)
  return (await db.query("select column_name c, is_generated g, data_type t from information_schema.columns where table_schema = $1 and table_name = $2 order by ordinal_position", [s, t])).rows
}
/** Every row as text, exactly as Postgres writes it, without secrets and computed columns. */
async function rows(db, table, cols) {
  const list = cols.map(c => `t.${quote(c)}`).join(', '), key = cols.includes('id') ? 'id' : 'user_id', out = []
  await db.query(`declare backup_rows no scroll cursor for select (select to_jsonb(x) from (select ${list}) x)::text j from ${table} t order by t.${key}`)
  for (;;) { const r = await db.query(`fetch ${PAGE} from backup_rows`); for (const x of r.rows) out.push(x.j); if (r.rows.length < PAGE) break }
  await db.query('close backup_rows')
  return out
}

export async function collect(db) {
  await db.query("set time zone 'UTC'")
  await db.query('begin isolation level repeatable read read only')
  try {
    const data = {}, manifest = { format: 1, app: 'margin', taken: new Date().toISOString(), postgres: (await db.query('show server_version')).rows[0].server_version, tables: {} }
    for (const t of TABLES) {
      const cols = (await columns(db, t)).filter(c => c.g !== 'ALWAYS' && !SECRET.test(c.c))
      if (!cols.length) { if (t.startsWith('public.')) throw new Error(`${t} is missing: is this a Margin database?`); continue }
      data[t] = await rows(db, t, cols.map(c => c.c))
      manifest.tables[t] = { columns: cols.map(c => c.c), types: cols.map(c => c.t), rows: data[t].length, sha256: sha(data[t]) }
    }
    return { manifest, data }
  } finally { await db.query('rollback') }
}

const keyFor = (pass, salt) => { if (!pass || pass.length < 16) throw new Error('BACKUP_PASSPHRASE needs at least 16 characters.'); return scryptSync(pass, salt, 32, { N: 2 ** 16, r: 8, p: 1, maxmem: 2 ** 27 }) }
/** Written and read as a stream of lines (first the manifest, then the rows), so size is no problem. */
export async function seal({ manifest, data }, pass) {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keyFor(pass, salt), iv), body = []; c.setAAD(MAGIC)
  function* lines() { yield JSON.stringify(manifest) + '\n'; for (const t of Object.keys(manifest.tables)) { let part = ''; for (const l of data[t]) { part += l + '\n'; if (part.length > 65_536) { yield part; part = '' } } if (part) yield part } }
  await pipeline(Readable.from(lines()), createGzip(), async function (parts) { for await (const x of parts) body.push(c.update(x)) })
  body.push(c.final())
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ...body])
}
/** Opens a file and checks every table against its checksum. Any changed or missing byte, or a wrong passphrase, is an error. */
export async function open(file, pass) {
  if (!file.subarray(0, 7).equals(MAGIC.subarray(0, 7)) || file.length < 52) throw new Error('This is not a Margin backup, or it is cut off.')
  if (!file.subarray(0, 8).equals(MAGIC)) throw new Error('This backup was made by another version of this tool. Use that version to read it.')
  const d = createDecipheriv('aes-256-gcm', keyFor(pass, file.subarray(8, 24)), file.subarray(24, 36)); d.setAAD(MAGIC); d.setAuthTag(file.subarray(36, 52))
  let packed
  try { packed = Buffer.concat([d.update(file.subarray(52)), d.final()]) } catch { throw new Error('The passphrase is wrong, or the file is damaged or cut off. Try the passphrase on an older backup to find out which.') }
  const data = {}, read = createInterface({ input: Readable.from([packed]).pipe(createGunzip()), crlfDelay: Infinity })
  let manifest, left = []
  for await (const line of read) {
    if (!manifest) { manifest = JSON.parse(line); left = Object.entries(manifest.tables).map(([t, m]) => ((data[t] = []), [t, m.rows])); continue }
    while (left.length && data[left[0][0]].length === left[0][1]) left.shift()
    if (!left.length) throw new Error('The backup has more rows than it says.')
    data[left[0][0]].push(line)
  }
  for (const [t, m] of Object.entries(manifest.tables)) if (data[t].length !== m.rows || sha(data[t]) !== m.sha256) throw new Error(`${t} does not match its checksum.`)
  return { manifest, data }
}

/** Puts a backup into an EMPTY database that already has the migrations. All or nothing, compared at the end. */
export async function restore(db, { manifest, data }) {
  await db.query("set time zone 'UTC'")
  await db.query('begin')
  try {
    for (const t of TABLES) if (manifest.tables[t] && (await db.query(`select 1 from ${t} limit 1`)).rows.length) throw new Error(`The target is not empty (${t}). Restore only into a new project.`)
    const own = TABLES.filter(t => t.startsWith('public.'))
    for (const t of own) await db.query(`alter table ${t} disable trigger user`)            // keep the original times
    for (const t of TABLES) {
      const m = manifest.tables[t]
      if (!m) continue
      const there = await columns(db, t), missing = m.columns.filter(c => !there.some(x => x.c === c))
      if (missing.length) throw new Error(`${t} has no ${missing.join(', ')} here. Apply all migrations first.`)
      if (t === 'public.profiles' || t === 'public.user_settings') await db.query(`delete from ${t}`)   // made by the sign-up trigger just now
      // Supabase Auth expects empty text, not "nothing", in its token columns.
      const blank = t.startsWith('auth.') ? there.filter(c => SECRET.test(c.c) && c.g !== 'ALWAYS' && c.t === 'character varying').map(c => c.c) : []
      const into = [...m.columns, ...blank].map(quote).join(', '), from = [...m.columns.map(quote), ...blank.map(() => "''")].join(', ')
      for (let i = 0; i < data[t].length; i += 500) await db.query(`insert into ${t} (${into}) select ${from} from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [`[${data[t].slice(i, i + 500).join(',')}]`])
    }
    for (const t of own) await db.query(`alter table ${t} enable trigger user`)
    for (const [t, m] of Object.entries(manifest.tables)) { const now = await rows(db, t, m.columns); if (now.length !== m.rows || sha(now) !== m.sha256) throw new Error(`${t} is not identical after restoring. Nothing was kept.`) }
    await db.query('commit')
  } catch (e) { await db.query('rollback'); throw e }
}

const isBackup = f => /^margin-\d{4}-.*Z\.backup$/.test(f)
/** What went wrong, without ever repeating the address (it holds the password). */
function explain(e) {
  const c = e.code ?? ''
  if (c === '28P01' || c === '28000') return 'The database refused the password. Copy the address again from Supabase → Connect, and put your database password in it.'
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH'].includes(c)) return "The database can't be reached. Check the internet connection, and that the project isn't paused. Use the Session pooler address."
  if (/CERT|SIGNED/.test(c) || /self.signed|unable to (verify|get).*certificate|certificate has expired|altnames/i.test(e.message)) return "The database's certificate doesn't match BACKUP_CA_FILE. Download it again; if it still doesn't match, stop: you may not be talking to your database."
  if (e instanceof TypeError && c === 'ERR_INVALID_URL') return 'The database address is not complete. It starts with postgresql://'
  if (c === 'ENOENT') return `A file or folder was not found: ${e.path}`
  return String(e.message).replace(/postgres(ql)?:\/\/\S+/g, '(address hidden)')
}
async function connect(url, what) {
  if (!url) throw new Error(`${what} is not set.`)
  const { default: pg } = await import('pg'), local = /@(127\.0\.0\.1|localhost)[:/]/.test(url)
  if (!local && !process.env.BACKUP_CA_FILE) throw new Error('BACKUP_CA_FILE is not set: the certificate from Supabase → Database → Settings → SSL. Without it nobody could tell that this really is your database.')
  const db = new pg.Client({ connectionString: url, connectionTimeoutMillis: 20_000, ssl: local ? undefined : { rejectUnauthorized: true, ca: readFileSync(process.env.BACKUP_CA_FILE, 'utf8') }, statement_timeout: 120_000 })
  try { await db.connect() } catch (e) { throw new Error(explain(e)) }
  return db
}
const total = m => Object.entries(m.tables).filter(([t]) => t.startsWith('public.')).reduce((n, [, x]) => n + x.rows, 0)

async function main([command, target, ...rest]) {
  const pass = process.env.BACKUP_PASSPHRASE
  if (command === 'create' && target) {
    keyFor(pass, Buffer.alloc(16))
    const db = await connect(process.env.BACKUP_DATABASE_URL, 'BACKUP_DATABASE_URL')
    let backup; try { backup = await collect(db) } finally { await db.end() }
    mkdirSync(target, { recursive: true })
    const name = `margin-${backup.manifest.taken.replace(/[:.]/g, '-')}.backup`, path = join(resolve(target), name)
    writeFileSync(path + '.part', await seal(backup, pass), { mode: 0o600 }); await open(readFileSync(path + '.part'), pass); renameSync(path + '.part', path)   // only a file that can be opened again gets its name
    console.log(`Saved and checked: ${path}\n${backup.manifest.tables['auth.users']?.rows ?? 0} accounts, ${total(backup.manifest)} records`)
    const keep = Number(rest[rest.indexOf('--keep') + 1])
    if (rest.includes('--keep') && keep >= 7) for (const f of readdirSync(target).filter(isBackup).sort().slice(0, -keep)) { rmSync(join(target, f)); console.log(`Removed the old ${f}`) }
  } else if (command === 'status' && target) {
    let files = []; try { files = readdirSync(target).filter(isBackup).sort() } catch { /* no such folder */ }
    if (!files.length) throw new Error(`There is no backup in ${target}. Margin is not protected.`)
    const { manifest } = await open(readFileSync(join(target, files.at(-1))), pass), hours = (Date.now() - Date.parse(manifest.taken)) / 3.6e6
    console.log(`${files.length} backups. Newest: ${manifest.taken} (${hours.toFixed(1)} hours old), ${total(manifest)} records, intact.`)
    if (hours > 26) throw new Error('The newest backup is more than a day old: the daily task is not running.')
  } else if ((command === 'verify' || command === 'drill' || command === 'restore') && target) {
    if (target.endsWith('.part')) throw new Error('This backup was interrupted while it was being written. Use a file ending in .backup.')
    const backup = await open(readFileSync(target), pass); console.log(`The file is intact: taken ${backup.manifest.taken}, ${backup.manifest.tables['auth.users']?.rows ?? 0} accounts, ${total(backup.manifest)} records`)
    if (command === 'verify') return
    let db, end
    if (command === 'drill') { const { database } = await import('../tests/support/database.ts'); delete process.env.TEST_DATABASE_URL; const m = await database(); db = m; end = () => m.close(); await likeSource(db, backup) } else { db = await connect(process.env.RESTORE_DATABASE_URL, 'RESTORE_DATABASE_URL'); end = () => db.end() }
    const t = Date.now(); try { await restore(db, backup) } finally { await end() }
    console.log(`${command === 'drill' ? 'Practice restore' : 'Restore'} finished in ${((Date.now() - t) / 1000).toFixed(1)} s. Every table is identical to the backup.`)
  } else { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(3, 11).map(l => l.slice(3)).join('\n')); process.exitCode = 1 }
}
/** The practice database only imitates Supabase's sign-in tables: give them the same columns as in the backup. */
async function likeSource(db, { manifest }) {
  await db.query('create table if not exists auth.identities (id uuid)')
  for (const t of ['auth.users', 'auth.identities']) for (const [i, c] of (manifest.tables[t]?.columns ?? []).entries()) await db.query(`alter table ${t} add column if not exists ${quote(c)} ${manifest.tables[t].types[i]}`)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch(e => { console.error(`Failed: ${explain(e)}`); process.exitCode = 1 })
