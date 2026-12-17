import { useMemo, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'

/** The module path + grid size of a QR code (quiet zone included). Shared by the on-screen code and QR slides. */
export function qrPath(value: string): { d: string; n: number } {
  const qr = qrcode(0, 'M')
  qr.addData(value)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`
  return { d, n: n + 4 }
}

/** A standalone SVG data: URL (white background, black modules — max contrast on a projector). */
export function qrDataUrl(value: string): string {
  const { d, n } = qrPath(value)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`
  return 'data:image/svg+xml;base64,' + btoa(svg)
}

/** A QR code as crisp inline SVG. Dark modules on Paper, with a quiet zone, so phones read it from a dark UI. */
export function QRCode({ value, size = 148, title }: { value: string; size?: number; title?: string }): ReactNode {
  const path = useMemo(() => qrPath(value), [value])
  return (
    <svg width={size} height={size} viewBox={`0 0 ${path.n} ${path.n}`} role="img" aria-label={title ?? `QR code for ${value}`} shapeRendering="crispEdges" style={{ display: 'block', borderRadius: 8 }}>
      <rect width={path.n} height={path.n} fill="#F4F2EB" />
      <path d={path.d} fill="#292929" />
    </svg>
  )
}
