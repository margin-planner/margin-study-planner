import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

/** Serves the test build with the same headers Vercel will send, so the security policy is tested too. */
const root = process.env.SITE_DIR ?? 'node_modules/.cache/test-site', types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.ico': 'image/x-icon' }
const rules = (JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }).headers
const packed = new Map<string, Buffer>()
createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url!, 'http://x').pathname), file = join(root, path.endsWith('/') ? path + 'index.html' : path)
  if (path.includes('..') || !existsSync(file) || !statSync(file).isFile()) { r.writeHead(404); return r.end('not found') }
  for (const rule of rules) if (new RegExp(`^${rule.source}$`).test(path)) for (const h of rule.headers) r.setHeader(h.key, h.value.replace(/https:\/\/\w+\.supabase\.co/, '$& http://127.0.0.1:54399').replace('; upgrade-insecure-requests', ''))
  r.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
  // COMPRESS=1: as Vercel sends them, for measuring the loading time.
  if (process.env.COMPRESS && /\.(html|js|css|svg|webmanifest)$/.test(file)) { r.setHeader('content-encoding', 'br'); if (!packed.has(file)) packed.set(file, brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })); return r.end(packed.get(file)) }
  createReadStream(file).pipe(r)
}).listen(4188, '127.0.0.1', () => console.log('test site on http://127.0.0.1:4188'))
