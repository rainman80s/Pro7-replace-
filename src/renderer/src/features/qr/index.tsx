/** QR codes from quick search: type a web address → "Make a QR code slide"; and a one-key phone-remote code. */
import { looksLikeUrl, normalizeUrl } from '@shared/links'
import { toast } from '@ui/index'
import { qrDataUrl } from '../../ui/QRCode'
import { defineFeature, type QuickSearchProvider } from '../../app/feature'
import { api, useApp } from '../../app/store'
import { currentPlaylist, addPresentationToService } from '../show/actions'
import { qrSlide } from './slide'

const sizeNow = (): { width: number; height: number } => useApp.getState().workspace?.defaultSize ?? { width: 1920, height: 1080 }

async function makeQrPresentation(url: string, addToService: boolean): Promise<void> {
  const u = normalizeUrl(url)
  const size = sizeNow()
  const created = await api.invoke('library.create', { title: `QR — ${u.replace(/^https?:\/\//, '').slice(0, 40)}`, kind: 'generic' })
  const p = await api.invoke('library.save', { presentation: { ...created, groups: [], slides: [qrSlide(u, qrDataUrl(u), size)] } })
  if (addToService && currentPlaylist()) await addPresentationToService(p.id)
  useApp.getState().select({ selectedPresentationId: p.id, selectedPlaylistItemId: null })
  toast('QR code slide made', 'success', p.title)
}

async function showRemoteQr(): Promise<void> {
  const s = await api.invoke('remote.settings')
  const base = (s.urls[0] ?? `http://localhost:${s.port}`).replace(/\/$/, '') + '/remote'
  const size = sizeNow()
  await api.invoke('live.showSlide', { slide: qrSlide(base, qrDataUrl(base), size), size, title: 'Phone remote' })
}

const qrProvider: QuickSearchProvider = {
  id: 'qr',
  title: 'QR codes',
  search(q) {
    const text = q.trim()
    if (looksLikeUrl(text)) {
      const u = normalizeUrl(text)
      return [{
        id: `qr:${u}`, title: 'Make a QR code slide', subtitle: u, icon: 'slides',
        actions: [
          { label: 'Make slide', run: () => makeQrPresentation(u, false) },
          ...(currentPlaylist() ? [{ label: 'Add to service', run: () => makeQrPresentation(u, true) }] : [])
        ]
      }]
    }
    if (text.length >= 2 && /^(phone|remote|qr)/i.test(text)) {
      return [{ id: 'qr:remote', title: 'Phone remote QR code', subtitle: 'Put the remote-control address on screen', icon: 'slides', actions: [{ label: 'Show now', run: showRemoteQr }] }]
    }
    return []
  }
}

export default defineFeature({
  id: 'qr',
  searchProviders: [qrProvider],
  commands: [{ id: 'qr.remote', title: 'Show phone remote QR code', keywords: 'phone remote qr scan control', icon: 'slides', run: showRemoteQr }]
})
