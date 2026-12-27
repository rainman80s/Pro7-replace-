/** Who is asking? Decides which network requests may act without the PIN. Pure Node (testable). */
import type { IncomingMessage } from 'node:http'

type Req = Pick<IncomingMessage, 'headers' | 'socket'>

export const clientAddress = (req: Req): string => (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '')
const isLoopback = (a: string): boolean => a === '127.0.0.1' || a === '::1'
const LOCAL_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])
const hostOf = (url: string): string | null => { try { return new URL(url).host } catch { return null } }

/**
 * True for this app's own windows and for programs on this computer (Companion, scripts, curl).
 *
 * A web page open in a browser on this computer also connects from 127.0.0.1, so the address alone proves nothing:
 * browsers say where a request comes from (Origin / Sec-Fetch-Site), and that has to be one of our own pages.
 * `Host` is checked too, so a website can't point its own name at 127.0.0.1 to look like us.
 */
export function isTrustedLocal(req: Req, devUrl = ''): boolean {
  if (!isLoopback(clientAddress(req))) return false
  const host = String(req.headers.host ?? '')
  if (host && !LOCAL_NAMES.has(host.replace(/:\d+$/, ''))) return false
  return !isForeignPage(req, devUrl)
}

/** The request was made by a web page that isn't ours. */
export function isForeignPage(req: Req, devUrl = ''): boolean {
  const origin = req.headers.origin
  if (origin !== undefined) return !(origin === 'file://' || hostOf(origin) === req.headers.host || (!!devUrl && hostOf(origin) === hostOf(devUrl)))
  const site = req.headers['sec-fetch-site']
  return site === 'cross-site' || site === 'same-site'
}

/** Slows down PIN guessing: after `max` different wrong PINs from one address, it has to wait. */
export class PinGuard {
  private tries = new Map<string, { wrong: Set<string>; until: number }>()
  constructor(private max = 10, private waitMs = 60_000) {}

  check(candidate: string, pin: string, address: string, now = Date.now()): boolean {
    const t = this.tries.get(address)
    if (t && t.until > now) return false
    if (candidate === pin) { this.tries.delete(address); return true }
    if (!candidate) return false
    // The same wrong PIN over and over is a phone that remembers an old one, not somebody guessing.
    const rec = t && !t.until ? t : { wrong: new Set<string>(), until: 0 }
    rec.wrong.add(candidate.slice(0, 32))
    if (rec.wrong.size >= this.max) rec.until = now + this.waitMs
    if (this.tries.size > 1000) this.tries.clear()
    this.tries.set(address, rec)
    return false
  }
}
