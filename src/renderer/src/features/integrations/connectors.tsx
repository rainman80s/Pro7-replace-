/**
 * The connector registry. One entry per connector — add a new one by adding an object here:
 * its tile (name, description, monogram, category), how to read its status, and the component shown in the drawer.
 */
import type { ComponentType, ReactNode } from 'react'
import { Button, isMac, type IconName } from '@ui/index'
import { api, useApp } from '../../app/store'
import { BibleCard } from './BibleCard'
import { CloudCard } from './Cloud'
import { FigmaCard } from './Figma'
import { NotionCard } from './Notion'
import { ObsCard } from './Obs'
import { PcoCard } from './Pco'
import { PexelsCard } from './Pexels'
import { RemoteCard } from './RemoteAccess'
import { Logo } from './common'

/** The search shortcut as this computer spells it. */
const SEARCH_KEY = isMac() ? '⌘K' : 'Ctrl+K'

export type ConnectorState = 'connected' | 'off' | 'builtin'

export const CATEGORIES = ['Planning & content', 'Scripture', 'Media', 'Streaming & production', 'Devices', 'Built-in tools'] as const
export type Category = (typeof CATEGORIES)[number]

export interface Connector {
  id: string
  name: string
  category: Category
  description: string
  /** Icon (from the app Icon set) in the tile square. */
  icon: IconName
  color: string
  /** Extra search words. */
  keywords?: string
  /** Resolves to the tile's status pill. Failing quietly = "not connected". */
  status: () => Promise<ConnectorState>
  /** Opened in the drawer. */
  detail: ComponentType
}

const fromStatus = (p: () => Promise<{ connected: boolean }>) => async (): Promise<ConnectorState> => ((await p().catch(() => null))?.connected ? 'connected' : 'off')
const builtin = async (): Promise<ConnectorState> => 'builtin'

/** Drawer body for connectors that have no setup of their own: what it does + where to find it. */
function Info({ title, lines, view, cta }: { title: string; lines: ReactNode[]; view?: string; cta?: string }): ReactNode {
  const setView = useApp((s) => s.setView)
  return (
    <div className="ix-card">
      <div className="ix-title">{title}</div>
      {lines.map((l, i) => <div key={i} className="ix-help">{l}</div>)}
      {view && <div className="ix-row"><Button variant="primary" onClick={() => setView(view)}>{cta ?? 'Open'}</Button></div>}
    </div>
  )
}
const info = (props: Parameters<typeof Info>[0]): ComponentType => function InfoDetail() { return <Info {...props} /> }

export const CONNECTORS: Connector[] = [
  { id: 'pco', name: 'Planning Center', category: 'Planning & content', description: 'Pull service plans, songs and timings.', icon: 'calendar', color: '#3d8f4f', keywords: 'services plans sync', status: fromStatus(() => api.invoke('pco.status')), detail: PcoCard },
  { id: 'notion', name: 'Notion', category: 'Planning & content', description: 'Turn sermon and announcement pages into slides.', icon: 'note', color: '#4a4a4a', keywords: 'sermon announcements pages', status: fromStatus(() => api.invoke('notion.status')), detail: NotionCard },
  { id: 'cloud', name: 'Cloud workspace', category: 'Planning & content', description: 'Share one workspace across Reach computers.', icon: 'cloud', color: '#4b7fb5', keywords: 'sync backup history', status: (async () => ((await api.invoke('cloud.status').catch(() => null))?.mode ?? 'local') !== 'local' ? 'connected' : 'off'), detail: CloudCard },
  { id: 'bible', name: 'Bibles', category: 'Scripture', description: `Offline translations plus ESV and API.Bible keys; search scripture from ${SEARCH_KEY}.`, icon: 'bible', color: '#8a5a2b', keywords: 'scripture verse esv api.bible translation key', status: fromStatus(() => api.invoke('bible.status')), detail: BibleCard },
  { id: 'pexels', name: 'Pexels', category: 'Media', description: `Free stock motion backgrounds, searched from ${SEARCH_KEY}.`, icon: 'video', color: '#05a081', keywords: 'video motion background stock', status: fromStatus(() => api.invoke('pexels.status')), detail: PexelsCard },
  { id: 'figma', name: 'Figma', category: 'Media', description: 'Designed frames become slides.', icon: 'layers', color: '#a259ff', keywords: 'design frames', status: fromStatus(() => api.invoke('figma.status')), detail: FigmaCard },
  { id: 'obs', name: 'OBS', category: 'Streaming & production', description: 'Switch stream scenes from a slide.', icon: 'video', color: '#302e31', keywords: 'stream scenes recording', status: fromStatus(() => api.invoke('obs.status')), detail: ObsCard },
  { id: 'outputs', name: 'NDI & SDI outputs', category: 'Streaming & production', description: 'Send a screen to NDI, DeckLink or a network display.', icon: 'displays', color: '#6a6f78', keywords: 'ndi decklink sdi displays', status: builtin, detail: info({ title: 'NDI & SDI outputs', lines: ['Route any screen to NDI, a DeckLink SDI port, a floating window or any browser on the network.', 'Set them up under Displays.'], view: 'displays', cta: 'Open Displays' }) },
  { id: 'remote', name: 'Phone remote', category: 'Devices', description: 'Run slides from any phone on the Wi-Fi.', icon: 'phone', color: '#4b7fb5', keywords: 'phone remote qr control tablet', status: builtin, detail: RemoteCard },
  { id: 'stage', name: 'Stage display on a phone', category: 'Devices', description: 'Lyrics and timers for the band, in any browser.', icon: 'show', color: '#8a6d3b', keywords: 'stage confidence monitor', status: builtin, detail: info({ title: 'Stage display', lines: ['Any phone, tablet or TV browser on the network can show the stage view: current and next slide, notes and timers.'], view: 'displays', cta: 'Open Displays' }) },
  { id: 'midi', name: 'MIDI', category: 'Devices', description: 'Fire lighting and console cues from slides.', icon: 'music', color: '#a5473f', keywords: 'lighting cues companion vista', status: builtin, detail: info({ title: 'MIDI', lines: ['Send notes and program changes from slides and macros, or trigger slides from a MIDI controller.'], view: 'settings', cta: 'Open Settings' }) },
  { id: 'qr', name: 'QR codes', category: 'Built-in tools', description: `Type a web address in ${SEARCH_KEY} to make a QR code slide.`, icon: 'qr', color: '#3a3a3a', keywords: 'link give url scan', status: builtin, detail: info({ title: 'QR codes', lines: [`Press ${SEARCH_KEY} and type or paste a link such as “reach.church/give”, then choose “Make a QR code slide”.`, `Type “phone” in ${SEARCH_KEY} to show the phone-remote code.`] }) },
  { id: 'lyrics', name: 'Lyric formatter', category: 'Built-in tools', description: 'Clean up and split pasted lyrics into slides.', icon: 'text', color: '#6b5b8a', keywords: 'lyrics format split lines', status: builtin, detail: info({ title: 'Lyric formatter', lines: ['Tidies capitalisation, line breaks and slide splits when you paste or import songs.', 'Adjust the rules in Settings → Lyrics.'], view: 'settings', cta: 'Open Settings' }) }
]

export { Logo }
