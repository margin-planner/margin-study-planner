/**
 * One tab syncs at a time. A phone can freeze a background tab in the middle of that; the others then
 * go on without it after a while. That is safe: the account checks versions, and sending twice does no harm.
 */
export async function oneTab<T>(name: string, job: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return job()
  const waited = new AbortController(), t = setTimeout(() => waited.abort(), 20_000)
  try { return await navigator.locks.request(name, { signal: waited.signal }, () => { clearTimeout(t); return job() }) as T }
  catch (e) { if (waited.signal.aborted) return job(); throw e } finally { clearTimeout(t) }
}
