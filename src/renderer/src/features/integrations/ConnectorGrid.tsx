import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon, Input } from '@ui/index'
import { useApp } from '../../app/store'
import { CATEGORIES, CONNECTORS, type Category, type Connector, type ConnectorState } from './connectors'
import { Logo } from './common'

const LABEL: Record<ConnectorState, string> = { connected: 'Connected', off: 'Not connected', builtin: 'Built in' }

let pendingOpen: string | null = null
/** Open the connectors screen's drawer for one connector (switch to the Connectors view first). */
export function openConnector(id: string): void {
  pendingOpen = id
  // From any other screen the grid isn't mounted yet: it picks `pendingOpen` up when it appears.
  useApp.getState().setView('integrations')
  window.dispatchEvent(new CustomEvent('reach:open-connector', { detail: id }))
}

/** Connectors directory: search, category chips, a tile grid (connected first) and a drawer with the connector's own card. */
export function ConnectorGrid(): ReactNode {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<Category | 'All'>('All')
  const [states, setStates] = useState<Record<string, ConnectorState>>({})
  const [open, setOpen] = useState<string | null>(null)
  const load = (): void => { CONNECTORS.forEach((c) => void c.status().catch((): ConnectorState => 'off').then((s) => setStates((p) => ({ ...p, [c.id]: s })))) }
  useEffect(load, [])
  useEffect(() => {
    if (pendingOpen) { setOpen(pendingOpen); pendingOpen = null }
    const on = (e: Event): void => { setOpen((e as CustomEvent<string>).detail); pendingOpen = null }
    window.addEventListener('reach:open-connector', on)
    return () => window.removeEventListener('reach:open-connector', on)
  }, [])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent): void => { if (e.key === 'Escape') { setOpen(null); load() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])
  const rank = (c: Connector): number => (states[c.id] === 'connected' ? 0 : states[c.id] === 'builtin' ? 2 : 1)
  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    return CONNECTORS.filter((c) => (cat === 'All' || c.category === cat) && (!n || `${c.name} ${c.description} ${c.category} ${c.keywords ?? ''}`.toLowerCase().includes(n)))
      .sort((a, b) => rank(a) - rank(b))
  }, [q, cat, states])
  const current = CONNECTORS.find((c) => c.id === open)
  const Detail = current?.detail
  const close = (): void => { setOpen(null); load() }
  return (
    <>
      <div className="ix-cx-bar">
        <div className="ix-cx-search"><Icon name="search" size={15} /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search connectors" data-testid="connectors-search" /></div>
      </div>
      <div className="ix-cx-chips">
        {(['All', ...CATEGORIES] as const).map((c) => <button key={c} type="button" className={`ix-chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <div className="ix-cx-grid" data-testid="connectors-grid">
        {list.map((c) => (
          <button key={c.id} type="button" className="ix-cx-tile" onClick={() => setOpen(c.id)} data-testid={`connector-${c.id}`}>
            <Logo icon={c.icon} color={c.color} />
            <span className="ix-cx-text"><b>{c.name}</b><span className="ix-help">{c.description}</span></span>
            <span className={`ix-cx-pill ${states[c.id] ?? ''}`}>{states[c.id] ? LABEL[states[c.id]] : '…'}</span>
          </button>
        ))}
        {!list.length && <div className="ix-help">No connectors match “{q}”.</div>}
      </div>
      {current && Detail && (
        <div className="ix-cx-scrim" onClick={close}>
          <aside className="ix-cx-drawer" onClick={(e) => e.stopPropagation()} data-testid="connector-drawer">
            <div className="ix-row" style={{ justifyContent: 'space-between' }}>
              <span className="ix-help">{current.category}</span>
              <button type="button" className="btn sm ghost" onClick={close}>Close</button>
            </div>
            <Detail />
          </aside>
        </div>
      )}
    </>
  )
}
