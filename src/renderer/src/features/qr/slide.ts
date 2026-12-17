import type { Slide } from '@shared/model'
import { displayUrl } from '@shared/links'

const rid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

/** One slide: a big QR code (an image, so every output and receiver can show it) with the address under it. Pure. */
export function qrSlide(url: string, imageSrc: string, size: { width: number; height: number }): Slide {
  const { width: W, height: H } = size
  const qr = Math.round(H * 0.62)
  const top = Math.round(H * 0.08)
  return {
    id: rid(), label: 'QR code', background: { type: 'color', color: '#000000' },
    elements: [
      { id: rid(), type: 'image', name: 'QR code', media: { kind: 'image', src: imageSrc, name: 'QR code' }, fit: 'contain', cornerRadius: Math.round(qr * 0.03), frame: { x: Math.round((W - qr) / 2), y: top, w: qr, h: qr } },
      {
        id: rid(), type: 'text', role: 'caption', name: 'Address',
        frame: { x: Math.round(W * 0.05), y: top + qr + Math.round(H * 0.04), w: Math.round(W * 0.9), h: Math.round(H * 0.16) },
        paragraphs: [{ runs: [{ text: displayUrl(url) }] }], align: 'center', verticalAlign: 'middle', autoFit: true,
        style: { fontFamily: 'Reach Sans', fontSize: Math.round(H * 0.075), fontWeight: 600, color: '#FFFFFF', lineHeight: 1.1 }
      }
    ]
  }
}
