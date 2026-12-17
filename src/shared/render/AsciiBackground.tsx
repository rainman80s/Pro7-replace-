import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { asciiGrid, asciiValue, levelFor, lerpHex, normalizeAscii, type AsciiParams } from '../ascii'

/**
 * A live, generated ASCII-art background. Fills its box, redraws at ≤30 fps from `clock()` (pass the synced
 * server clock so every output shows the same frame), pauses while the page is hidden, and sizes itself in
 * device pixels so it stays crisp at any output resolution.
 * Glyphs are pre-rendered once into a small atlas, so a frame is just a few thousand drawImage calls.
 */
export function AsciiBackground({ params, clock, still, style }: { params: Partial<AsciiParams>; clock?: () => number; still?: boolean; style?: CSSProperties }): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null)
  const p = normalizeAscii(params)
  const key = JSON.stringify(p)
  const clockRef = useRef(clock)
  clockRef.current = clock

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const params = JSON.parse(key) as AsciiParams
    let raf = 0
    let last = 0
    let dead = false
    let W = 0, H = 0
    let grid = asciiGrid(params, 1, 1)
    let atlas: HTMLCanvasElement | null = null
    let acw = 0, ach = 0
    let mask: Float32Array | null = null
    const chars = [...params.charset]

    const rebuild = (): void => {
      const dpr = window.devicePixelRatio || 1
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr))
      if (w === W && h === H && atlas) return
      W = w; H = h
      canvas.width = W; canvas.height = H
      grid = asciiGrid(params, W, H)
      acw = Math.max(2, Math.ceil(grid.cw)); ach = Math.max(2, Math.ceil(grid.ch))
      atlas = document.createElement('canvas')
      atlas.width = acw * chars.length; atlas.height = ach
      const a = atlas.getContext('2d')!
      a.font = `${Math.round(ach * 0.92)}px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace`
      a.textAlign = 'center'; a.textBaseline = 'middle'
      chars.forEach((c, i) => {
        a.fillStyle = lerpHex(params.colors[0], params.colors[1], chars.length > 1 ? i / (chars.length - 1) : 1)
        if (c !== ' ') a.fillText(c, i * acw + acw / 2, ach / 2 + ach * 0.04)
      })
      mask = null
      if (params.pattern === 'text') {
        const m = document.createElement('canvas')
        m.width = grid.cols; m.height = grid.rows
        const g = m.getContext('2d')!
        const word = params.text.toUpperCase()
        let size = grid.rows * 0.5
        g.font = `900 ${size}px Impact, "Arial Black", sans-serif`
        const wide = g.measureText(word).width
        const maxW = grid.cols * 0.82
        if (wide > maxW) { size *= maxW / wide; g.font = `900 ${size}px Impact, "Arial Black", sans-serif` }
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
        g.fillText(word, grid.cols / 2, grid.rows / 2)
        const d = g.getImageData(0, 0, grid.cols, grid.rows).data
        mask = new Float32Array(grid.cols * grid.rows)
        for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] / 255
      }
    }

    const draw = (): void => {
      rebuild()
      if (!atlas) return
      const t = ((clockRef.current ?? Date.now)() / 1000) * params.speed
      ctx.fillStyle = params.background
      ctx.fillRect(0, 0, W, H)
      const { cols, rows } = grid
      const n = chars.length
      const sx = W / cols, sy = H / rows
      for (let r = 0; r < rows; r++) {
        const y = Math.round(r * sy)
        for (let c = 0; c < cols; c++) {
          const lvl = levelFor(asciiValue(params, c, r, cols, rows, t, mask ? mask[r * cols + c] : 0), n)
          if (lvl === 0 && chars[0] === ' ') continue
          ctx.drawImage(atlas, lvl * acw, 0, acw, ach, Math.round(c * sx), y, acw, ach)
        }
      }
    }

    const frame = (now: number): void => {
      if (dead) return
      raf = requestAnimationFrame(frame)
      if (document.hidden || now - last < 33) return
      last = now
      draw()
    }
    draw()
    const ro = new ResizeObserver(() => draw())
    ro.observe(canvas)
    if (!still) raf = requestAnimationFrame(frame)
    return () => { dead = true; cancelAnimationFrame(raf); ro.disconnect() }
  }, [key, still])

  return <canvas ref={ref} data-ascii-bg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', background: p.background, ...style }} />
}
