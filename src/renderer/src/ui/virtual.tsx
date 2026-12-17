import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/** Scroll position + viewport height of a scroller, updated at most once per frame. */
function useScroller(): { ref: React.RefObject<HTMLDivElement | null>; top: number; h: number; w: number } {
  const ref = useRef<HTMLDivElement>(null)
  const [s, set] = useState({ top: 0, h: 0, w: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let raf = 0
    const read = (): void => { raf = 0; set((p) => (p.top === el.scrollTop && p.h === el.clientHeight && p.w === el.clientWidth ? p : { top: el.scrollTop, h: el.clientHeight, w: el.clientWidth })) }
    const sched = (): void => { if (!raf) raf = requestAnimationFrame(read) }
    read()
    el.addEventListener('scroll', sched, { passive: true })
    const ro = new ResizeObserver(sched)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', sched); ro.disconnect(); if (raf) cancelAnimationFrame(raf) }
  }, [])
  return { ref, ...s }
}

/**
 * A responsive grid (like `repeat(auto-fill, minmax(minItem, 1fr))`) that only mounts the rows in view,
 * so a 2000-item media bin costs a few dozen DOM nodes instead of thousands.
 */
export function VirtualGrid<T>({ items, minItem, gap = 10, pad = 10, estimateRow, itemKey, render, className, style, empty }: {
  items: T[]
  minItem: number
  gap?: number
  pad?: number
  /** Row height for a given item width, before the first row has been measured. */
  estimateRow(itemWidth: number): number
  itemKey(item: T): string
  render(item: T): ReactNode
  className?: string
  style?: CSSProperties
  empty?: ReactNode
}): ReactNode {
  const { ref, top, h, w } = useScroller()
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null)
  const inner = Math.max(0, w - pad * 2)
  const cols = Math.max(1, Math.floor((inner + gap) / (minItem + gap)))
  const itemW = (inner - gap * (cols - 1)) / cols
  const rowH = (measured && Math.abs(measured.w - itemW) < 1 ? measured.h : estimateRow(itemW)) + gap
  const rows = Math.ceil(items.length / cols)
  const first = Math.max(0, Math.floor((top - pad) / rowH) - 2)
  const last = Math.min(rows, Math.ceil((top + h - pad) / rowH) + 2)
  const probe = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = probe.current
    if (el && itemW > 0 && el.offsetHeight > 0 && (!measured || Math.abs(measured.h - el.offsetHeight) > 0.5 || Math.abs(measured.w - itemW) >= 1)) setMeasured({ w: itemW, h: el.offsetHeight })
  })
  const out: ReactNode[] = []
  if (w > 0) for (let r = first; r < last; r++) {
    out.push(
      <div key={r} ref={r === first ? probe : undefined} style={{ position: 'absolute', left: pad, right: pad, top: pad + r * rowH, display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap, alignItems: 'start' }}>
        {items.slice(r * cols, r * cols + cols).map((it) => <div key={itemKey(it)} style={{ minWidth: 0 }}>{render(it)}</div>)}
      </div>
    )
  }
  return (
    <div ref={ref} className={`scroll ${className ?? ''}`} style={{ ...style, position: 'relative', overflowY: 'auto', overflowX: 'hidden' }}>
      {items.length === 0 ? empty : <div style={{ position: 'relative', height: pad * 2 + rows * rowH - gap }}>{out}</div>}
    </div>
  )
}

/** A fixed-row-height list that only mounts the rows in view. */
export function VirtualList<T>({ items, rowHeight, itemKey, render, className, style, empty, pad = 0 }: {
  items: T[]
  rowHeight: number
  itemKey(item: T): string
  render(item: T): ReactNode
  className?: string
  style?: CSSProperties
  empty?: ReactNode
  pad?: number
}): ReactNode {
  const { ref, top, h } = useScroller()
  const first = Math.max(0, Math.floor(top / rowHeight) - 6)
  const last = Math.min(items.length, Math.ceil((top + (h || 600)) / rowHeight) + 6)
  return (
    <div ref={ref} className={`scroll ${className ?? ''}`} style={{ ...style, position: 'relative', overflowY: 'auto' }}>
      {items.length === 0 ? empty : (
        <div style={{ position: 'relative', height: items.length * rowHeight + pad }}>
          {items.slice(first, last).map((it, i) => (
            <div key={itemKey(it)} style={{ position: 'absolute', left: 0, right: 0, top: (first + i) * rowHeight, height: rowHeight }}>{render(it)}</div>
          ))}
        </div>
      )}
    </div>
  )
}
