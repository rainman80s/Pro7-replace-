import { useEffect, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import type { OutputHealth } from '@shared/outputs'
import { STEP_IDS, cameBackNextDay, complete, loadRecord, localDay, readyCheck, readyUnlocked, seenOn, stepsMet, type GettingStarted, type ReadyLine, type StepId } from '@shared/getting-started'
import { Button, Icon, IconButton, Toggle } from '@ui/index'
import { defineFeature } from '../../app/feature'
import { StatusItem } from '../../app/status'
import { api, useApp, useLocked } from '../../app/store'
import { useShowUi } from '../show/actions'
import './getting-started.css'

/**
 * Getting-started checklist, behind a switch in Settings (`prefs.gettingStarted`, off by default).
 * It lives in the status strip and opens as a small card: by itself at most once a day, and never
 * while something is on the screens or in Volunteer mode.
 */
const KEY = 'ui.gettingStarted.record'
const useStarted = create<{ rec: GettingStarted | null; open: boolean }>(() => ({ rec: null, open: false }))

function update(fn: (r: GettingStarted) => GettingStarted): void {
  const rec = useStarted.getState().rec
  if (!rec) return
  const next = fn(rec)
  if (next === rec) return
  useStarted.setState({ rec: next })
  void api.invoke('local.set', { key: KEY, value: next }).catch(() => {})
}

const useOn = (): boolean => useApp((s) => s.ready && s.prefs.gettingStarted)

/** Keeps the record: days used, and steps as they come true wherever in the app they happen. */
function Tracker(): ReactNode {
  const on = useOn()
  const library = useApp((s) => s.library)
  const outputs = useApp((s) => s.outputs)
  const live = useApp((s) => s.live)
  const overlay = useApp((s) => s.overlay)
  const locked = useLocked()
  const rec = useStarted((s) => s.rec)

  useEffect(() => {
    if (!on) return void useStarted.setState({ rec: null, open: false })
    void api.invoke('local.get', { key: KEY }).catch(() => null).then((raw) => { useStarted.setState({ rec: loadRecord(raw) }); update((r) => seenOn(r, localDay())) })
    // Left open overnight, the next day counts once someone comes back to the window.
    const used = (): void => update((r) => seenOn(r, localDay()))
    window.addEventListener('focus', used)
    window.addEventListener('pointerdown', used)
    return () => { window.removeEventListener('focus', used); window.removeEventListener('pointerdown', used) }
  }, [on])

  useEffect(() => { if (rec) update((r) => complete(r, stepsMet({ library, outputs, live }))) }, [rec, library, outputs, live])

  const busy = locked || !!overlay || !!live.slide || !!live.video
  useEffect(() => {
    const today = localDay()
    if (!rec || rec.dismissedAt || rec.openedOn === today || busy) return
    useStarted.setState({ open: true })
    update((r) => ({ ...r, openedOn: today }))
  }, [rec, busy])
  return null
}

const TEXT: Record<StepId, { title: string; body: string }> = {
  home: { title: 'Your songs have a home', body: 'Reach made a folder for them on this computer.' },
  song: { title: 'Add a song your church sings', body: 'Paste the words. A blank line starts a new slide.' },
  screen: { title: 'Connect a screen', body: 'Plug in a projector, TV or LED wall and choose what it shows.' },
  onscreen: { title: 'See your words up there', body: 'Click a slide in your song. It’s on the screen straight away.' },
  ready: { title: 'Run the Ready check', body: '' }
}

function go(id: StepId): void {
  const s = useApp.getState()
  if (id === 'screen') return s.setView('displays')
  s.setView('show')
  if (id === 'song') useShowUi.getState().set({ newSong: { addToService: true } })
}

function Card(): ReactNode {
  const rec = useStarted((s) => s.rec)
  const open = useStarted((s) => s.open)
  const locked = useLocked()
  const [lines, setLines] = useState<ReadyLine[] | null>(null)
  useEffect(() => { if (!open) setLines(null) }, [open])
  if (!rec || !open || locked || rec.dismissedAt) return null
  const today = localDay()
  const unlocked = readyUnlocked(rec, today)
  const count = STEP_IDS.filter((id) => rec.done[id]).length
  const next = STEP_IDS.find((id) => !rec.done[id] && (id !== 'ready' || unlocked))
  const close = (): void => useStarted.setState({ open: false })

  const check = async (): Promise<void> => {
    const health = await api.invoke('outputs.health').catch(() => [] as OutputHealth[])
    const { outputs, playlists, library } = useApp.getState()
    setLines(readyCheck({ outputs, health, playlists, library, today }))
    update((r) => complete(r, ['ready']))
  }

  return (
    <section className="gs" role="region" aria-label="Getting started" data-testid="getting-started">
      <header className="gs-head">
        <h2>{count === STEP_IDS.length ? 'All five done' : 'Getting started'}</h2>
        <span className="t-meta" data-testid="gs-count">{count} of {STEP_IDS.length}</span>
        <IconButton icon="close" size="sm" label="Close (reopen from the bottom of the window)" data-testid="gs-close" onClick={close} />
      </header>
      <div className="gs-bar" role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={STEP_IDS.length} aria-valuenow={count}><i style={{ width: `${(count / STEP_IDS.length) * 100}%` }} /></div>
      <ol className="gs-steps">
        {STEP_IDS.map((id) => {
          const done = !!rec.done[id]
          const wait = id === 'ready' && !unlocked
          return (
            <li key={id} className={`${done ? 'done' : ''} ${id === next ? 'next' : ''}`} data-step={id} data-done={done}>
              <span className="gs-mark" aria-hidden>{done ? <Icon name="check" size={12} /> : null}</span>
              <div className="gs-text">
                <div className="gs-title">{TEXT[id].title}{done && <span className="sr-only"> (done)</span>}</div>
                {!done && <div className="t-meta">{id !== 'ready' ? TEXT[id].body
                  : wait ? 'From tomorrow. Projectors get switched off and cables get moved, so Reach looks at every screen and your next service, and tells you what needs fixing.'
                    : 'See if every screen came back and if anything in your next service is still empty.'}</div>}
                {id === 'ready' && lines && <ul className="gs-lines" data-testid="gs-lines">{lines.map((l, i) => (
                  <li key={i} className={l.ok ? 'ok' : 'fix'}><Icon name={l.ok ? 'check' : 'warning'} size={13} /><span>{l.text}</span>{l.fix && <Button size="sm" onClick={() => { useApp.getState().setView(l.fix!); close() }}>Open</Button>}</li>))}</ul>}
              </div>
              {id === 'ready'
                ? unlocked && !lines && <Button size="sm" variant={done ? undefined : 'primary'} data-testid="gs-ready" onClick={() => void check()}>{done ? 'Run again' : 'Run it'}</Button>
                : !done && <Button size="sm" variant={id === next ? 'primary' : undefined} data-testid={`gs-go-${id}`} onClick={() => go(id)}>{id === 'song' ? 'Add' : id === 'screen' ? 'Set up' : 'Go'}</Button>}
            </li>
          )
        })}
      </ol>
      <footer className="gs-foot"><Button size="sm" variant="ghost" data-testid="gs-dismiss" onClick={() => update((r) => ({ ...r, dismissedAt: new Date().toISOString() }))}>{count === STEP_IDS.length ? 'Finish' : 'Don’t show this again'}</Button></footer>
    </section>
  )
}

function Chip(): ReactNode {
  const rec = useStarted((s) => s.rec)
  const open = useStarted((s) => s.open)
  const locked = useLocked()
  if (!rec || rec.dismissedAt || locked) return null
  const count = STEP_IDS.filter((id) => rec.done[id]).length
  return <StatusItem icon="check" testId="gs-chip" label={`Getting started: ${count} of ${STEP_IDS.length}`} detail="Open the getting-started list" onClick={() => useStarted.setState({ open: !open })} />
}

/** The switch, and what has been recorded, for whoever is trying the checklist out. */
function SettingsRow(): ReactNode {
  const on = useApp((s) => s.prefs.gettingStarted)
  const rec = useStarted((s) => s.rec)
  const count = rec ? STEP_IDS.filter((id) => rec.done[id]).length : 0
  return (
    <div data-testid="gs-settings">
      <Toggle label="Show the getting-started checklist" checked={on} data-testid="gs-flag" onChange={(v) => { useApp.getState().setPrefs({ gettingStarted: v }); if (v) update((r) => r.dismissedAt ? { ...r, dismissedAt: undefined } : r) }} />
      <p className="t-meta">Five short steps for a church that’s new to Reach. Progress stays on this computer and isn’t sent anywhere.</p>
      {rec && <p className="t-meta" data-testid="gs-stats">Started {rec.firstDay}. {count} of {STEP_IDS.length} steps done. Used the next day: {cameBackNextDay(rec) ? 'yes' : 'no'}. Days used: {rec.days.length}.{rec.dismissedAt ? <> Hidden. <Button size="sm" onClick={() => update((r) => ({ ...r, dismissedAt: undefined }))}>Show it again</Button></> : null}</p>}
    </div>
  )
}

export default defineFeature({
  id: 'getting-started',
  background: [Tracker, Card],
  statusItems: [{ id: 'getting-started', order: 5, component: Chip }],
  settings: [{ id: 'getting-started', title: 'Getting started', order: 900, component: SettingsRow }]
})
