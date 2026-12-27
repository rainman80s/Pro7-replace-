import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A socket whose network can be cut the way Wi-Fi does it: nothing arrives, and nobody says goodbye. */
class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  static network: 'up' | 'silent' = 'up'
  readyState = 0
  onopen?: () => void; onclose?: () => void; onerror?: () => void; onmessage?: (e: { data: string }) => void
  constructor(readonly url: string) {
    FakeSocket.all.push(this)
    setTimeout(() => { if (FakeSocket.network === 'up' && this.readyState === 0) { this.readyState = 1; this.onopen?.() } }, 20)
  }
  send(m: string): void { const { id } = JSON.parse(m); if (FakeSocket.network === 'up') setTimeout(() => this.onmessage?.({ data: JSON.stringify({ id, result: { t: 1 } }) }), 5) }
  close(): void { this.readyState = 2 } // a dead network never completes the goodbye, so onclose doesn't come
}

const events: Record<string, () => void> = {}
beforeEach(() => {
  vi.useFakeTimers()
  FakeSocket.all = []
  FakeSocket.network = 'up'
  const on = (k: string, f: () => void): void => { events[k] = f }
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('location', { search: '', protocol: 'http:', host: 'mac:4780' })
  vi.stubGlobal('localStorage', { getItem: () => null })
  vi.stubGlobal('window', { addEventListener: on })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: on })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules() })

const start = async (): Promise<boolean[]> => {
  const { getApi, onConnection } = await import('../src/shared/client')
  getApi()
  const seen: boolean[] = []
  onConnection((c) => seen.push(c))
  await vi.advanceTimersByTimeAsync(100)
  return seen
}

describe('phone remote and TV pages on real Wi-Fi', () => {
  it('stays connected while the network is fine', async () => {
    const seen = await start()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSocket.all).toHaveLength(1)
    expect(seen).toEqual([true])
  })
  it('notices within seconds when the Wi-Fi silently dies, and comes back by itself', async () => {
    const seen = await start()
    FakeSocket.network = 'silent'
    await vi.advanceTimersByTimeAsync(12_000)
    expect(seen.at(-1)).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    FakeSocket.network = 'up'
    await vi.advanceTimersByTimeAsync(10_000)
    expect(seen.at(-1)).toBe(true)
  })
  it('checks right away when the phone is unlocked', async () => {
    const seen = await start()
    FakeSocket.network = 'silent'
    FakeSocket.all[0].readyState = 3 // the phone closed it while asleep
    FakeSocket.network = 'up'
    events.visibilitychange?.()
    await vi.advanceTimersByTimeAsync(200)
    expect(FakeSocket.all).toHaveLength(2)
    expect(seen.at(-1)).toBe(true)
  })
})
