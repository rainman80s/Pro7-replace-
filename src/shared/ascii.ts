/**
 * Generated ASCII motion backgrounds — the pure, DOM-free part: parameters, presets, noise and the per-cell field.
 * Everything is a deterministic function of (params, cell, time), so every output draws the same picture.
 */

export type AsciiPattern = 'waves' | 'rain' | 'noise' | 'tunnel' | 'text'

export interface AsciiParams {
  pattern: AsciiPattern
  /** Characters from darkest to brightest. */
  charset: string
  /** Cell height in pixels at 1080p (scales with the output). */
  cellSize: number
  /** Gradient from dim to bright characters. */
  colors: [string, string]
  background: string
  /** 0.1 … 3 — 1 is a calm default. */
  speed: number
  /** 0 … 1 — how much of the screen is filled. */
  density: number
  /** 0.5 … 3 */
  contrast: number
  /** Word for the 'text' pattern. */
  text: string
  /** 0 … 1 — darkened edges. */
  vignette: number
}

export interface GeneratorSpec { type: 'ascii'; params: AsciiParams }

export const CHARSETS: { id: string; name: string; chars: string }[] = [
  { id: 'classic', name: 'Classic', chars: ' .:-=+*#%@' },
  { id: 'soft', name: 'Soft dots', chars: ' ·.:•o' },
  { id: 'blocks', name: 'Blocks', chars: ' ░▒▓█' },
  { id: 'binary', name: 'Binary', chars: ' 01' },
  { id: 'lines', name: 'Lines', chars: ' ,-~=≡' }
]

export const ASCII_DEFAULTS: AsciiParams = {
  pattern: 'waves', charset: ' .:-=+*#%@', cellSize: 22, colors: ['#3b4a6b', '#e8eefc'], background: '#07090f',
  speed: 1, density: 0.5, contrast: 1.4, text: 'REACH', vignette: 0.5
}

export const ASCII_PRESETS: { id: string; name: string; params: AsciiParams }[] = [
  { id: 'drift', name: 'Slow drift', params: { ...ASCII_DEFAULTS, pattern: 'noise', speed: 0.45, colors: ['#26324f', '#b9c8f0'], contrast: 1.6 } },
  { id: 'rain', name: 'Midnight rain', params: { ...ASCII_DEFAULTS, pattern: 'rain', charset: ' .:|!1l', cellSize: 20, speed: 1.1, colors: ['#10405a', '#7fe3ff'], background: '#03060c', density: 0.55, vignette: 0.6 } },
  { id: 'gold', name: 'Gold shimmer', params: { ...ASCII_DEFAULTS, pattern: 'waves', charset: ' ·.:+*', colors: ['#6b4a12', '#ffd98a'], background: '#0c0805', speed: 0.7, cellSize: 26 } },
  { id: 'warmth', name: 'Static warmth', params: { ...ASCII_DEFAULTS, pattern: 'noise', charset: ' ░▒▓', colors: ['#4a2418', '#f2a36b'], background: '#0e0604', speed: 0.9, cellSize: 18, contrast: 1.2 } },
  { id: 'tunnel', name: 'Light tunnel', params: { ...ASCII_DEFAULTS, pattern: 'tunnel', colors: ['#2d2f7a', '#d6d9ff'], speed: 0.8, cellSize: 20 } },
  { id: 'title', name: 'REACH title', params: { ...ASCII_DEFAULTS, pattern: 'text', text: 'REACH', charset: ' .:-=+*#%@', colors: ['#5a6a99', '#ffffff'], cellSize: 14, speed: 0.8, vignette: 0.4 } }
]

const PATTERNS: AsciiPattern[] = ['waves', 'rain', 'noise', 'tunnel', 'text']
const num = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
const HEX = /^#[0-9a-f]{6}$/i
const hex = (v: unknown, d: string): string => (typeof v === 'string' && HEX.test(v) ? v : d)

/** Fill in defaults and clamp everything — safe on data from disk, sync or a network client. */
export function normalizeAscii(p?: Partial<AsciiParams> | null): AsciiParams {
  const d = ASCII_DEFAULTS
  const colors = Array.isArray(p?.colors) ? p!.colors : []
  const chars = typeof p?.charset === 'string' ? [...p.charset].slice(0, 32).join('') : ''
  return {
    pattern: PATTERNS.includes(p?.pattern as AsciiPattern) ? (p!.pattern as AsciiPattern) : d.pattern,
    charset: chars.length >= 2 ? chars : d.charset,
    cellSize: Math.round(num(p?.cellSize, 8, 80, d.cellSize)),
    colors: [hex(colors[0], d.colors[0]), hex(colors[1], d.colors[1])],
    background: hex(p?.background, d.background),
    speed: num(p?.speed, 0.1, 3, d.speed),
    density: num(p?.density, 0, 1, d.density),
    contrast: num(p?.contrast, 0.5, 3, d.contrast),
    text: typeof p?.text === 'string' && p.text.trim() ? p.text.slice(0, 24) : d.text,
    vignette: num(p?.vignette, 0, 1, d.vignette)
  }
}

/** A stable src for a generated item (unique per look, so "on air" matching and transitions work). */
export function generatedSrc(params: AsciiParams): string {
  const s = JSON.stringify(normalizeAscii(params))
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return `gen:ascii:${(h >>> 0).toString(36)}`
}
export const isGeneratedSrc = (src: unknown): boolean => typeof src === 'string' && src.startsWith('gen:')
export const isGeneratedRef = (r: { src?: string; generator?: unknown } | null | undefined): boolean => !!r && (isGeneratedSrc(r.src) || !!r.generator)

/* ───────── noise ───────── */

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
const smooth = (t: number): number => t * t * (3 - 2 * t)
/** Value noise in 0..1, smooth in all three axes. Deterministic. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi)
  const l = (a: number, b: number, t: number): number => a + (b - a) * t
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w)
}
const fbm = (x: number, y: number, z: number): number => noise3(x, y, z) * 0.6 + noise3(x * 2.1, y * 2.1, z * 1.6 + 9) * 0.28 + noise3(x * 4.3, y * 4.3, z * 2.2 + 21) * 0.12

/* ───────── field ───────── */

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * Brightness 0..1 of one cell at time `t` (seconds, already speed-scaled).
 * `mask` (text pattern): 0..1 coverage of this cell by the word.
 */
export function asciiValue(p: AsciiParams, col: number, row: number, cols: number, rows: number, t: number, mask = 0): number {
  const cx = (col + 0.5) / cols, cy = (row + 0.5) / rows
  const asp = cols / rows
  const x = (cx - 0.5) * asp, y = cy - 0.5
  let v: number
  switch (p.pattern) {
    case 'waves': {
      const a = Math.sin(x * 5 + t * 0.9 + Math.sin(y * 4 + t * 0.5) * 1.6)
      const b = Math.sin(y * 7 - t * 0.7 + x * 2.5)
      v = 0.5 + 0.28 * a + 0.2 * b + (noise3(x * 6, y * 6, t * 0.3) - 0.5) * 0.25
      break
    }
    case 'rain': {
      const sp = 0.35 + hash3(col, 7, 1) * 0.9
      const off = hash3(col, 3, 5) * 10
      const len = 0.25 + hash3(col, 9, 2) * 0.5
      const f = ((cy * 1.3 - t * sp * 0.5 - off) % 1 + 1) % 1
      v = f < len ? Math.pow(1 - f / len, 1.8) : 0
      v *= 0.55 + 0.45 * hash3(col, row, Math.floor(t * 2))
      v = v * 1.15 + 0.05 * noise3(x * 5, y * 5, t * 0.4)
      break
    }
    case 'noise':
      v = fbm(x * 3.2, y * 3.2, t * 0.35)
      break
    case 'tunnel': {
      const r = Math.hypot(x, y) + 0.02
      const a = Math.atan2(y, x)
      v = 0.5 + 0.5 * Math.sin(1.4 / r - t * 2.2 + Math.sin(a * 3 + t * 0.6) * 0.9)
      v *= Math.min(1, r * 3.2)
      break
    }
    default: {
      const shimmer = noise3(x * 9, y * 9, t * 1.4)
      v = mask > 0 ? Math.max(0.35 + 0.5 * mask, 0.45 + 0.55 * shimmer * mask) : 0.04 + 0.14 * fbm(x * 4, y * 4, t * 0.3)
    }
  }
  v = (v - 0.5 + (p.density - 0.5) * 0.8) * p.contrast + 0.5
  if (p.vignette > 0) {
    const d = Math.hypot((cx - 0.5) * 1.15, (cy - 0.5) * 1.3)
    v *= 1 - p.vignette * smooth(clamp01((d - 0.25) / 0.6))
  }
  return clamp01(v)
}

/** Index into the charset for a brightness. */
export const levelFor = (v: number, n: number): number => Math.min(n - 1, Math.floor(v * n))

export function lerpHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return `rgb(${pa.map((c, i) => Math.round(c + (pb[i] - c) * t)).join(',')})`
}

/** Grid for a frame of `w × h` px: cell size scales with height relative to 1080p. */
export function asciiGrid(p: AsciiParams, w: number, h: number): { cols: number; rows: number; cw: number; ch: number } {
  const ch = Math.max(4, (p.cellSize * h) / 1080)
  const cw = ch * 0.55
  return { cols: Math.max(1, Math.ceil(w / cw)), rows: Math.max(1, Math.ceil(h / ch)), cw, ch }
}
