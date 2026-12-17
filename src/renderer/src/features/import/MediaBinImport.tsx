import { useEffect, useState, type ReactNode } from 'react'
import '@shared/import'
import { Button, toast } from '@ui/index'
import { api } from '../../app/store'

type Bins = { name: string; items: number; imported: number; missing: string[] }[]

/** "ProPresenter media bin": shows what would come over (nothing is copied yet), then imports on request. */
export function MediaBinImport(): ReactNode {
  const [bins, setBins] = useState<Bins | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  useEffect(() => api.on('importers.ppMediaBin.progress', (p) => setProgress(p)), [])

  const run = async (dryRun: boolean): Promise<void> => {
    setBusy(true); setError(''); setProgress(null)
    try {
      const r = await api.invoke('importers.ppMediaBin', { dryRun })
      setBins(r.bins)
      if (!dryRun) { setDone(true); toast('Media imported', 'success', `${r.bins.reduce((n, b) => n + b.imported, 0)} files copied into Reach`) }
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const total = bins?.reduce((n, b) => n + b.imported, 0) ?? 0
  const missing = bins?.reduce((n, b) => n + b.missing.length, 0) ?? 0
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="imp-advice">Copies the motion backgrounds and pictures from ProPresenter&apos;s <b>Media</b> bin into Reach, one folder for each ProPresenter bin. Only files that are in those bins are copied, and nothing in ProPresenter is changed.</div>
      {!bins && <div><Button variant="primary" disabled={busy} onClick={() => void run(true)} data-testid="ppmedia-check">{busy ? 'Looking…' : 'See what will be imported'}</Button></div>}
      {error && <div className="imp-advice" role="alert">{error}</div>}
      {bins && (
        <>
          <div className="imp-list">
            {bins.map((b) => (
              <div key={b.name}>
                <b>{b.name}</b> — {b.items} file{b.items === 1 ? '' : 's'}{b.missing.length ? `, ${b.missing.length} can't be found on this computer` : ''}
                {b.missing.length > 0 && <div style={{ opacity: 0.7, fontSize: 12 }}>{b.missing.slice(0, 5).join(', ')}{b.missing.length > 5 ? ` and ${b.missing.length - 5} more` : ''}</div>}
              </div>
            ))}
            {!bins.length && <div>No media found in ProPresenter&apos;s Media bin.</div>}
          </div>
          {!done && total > 0 && (
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <Button variant="primary" disabled={busy} onClick={() => void run(false)} data-testid="ppmedia-import">{busy ? 'Copying…' : `Import ${total} file${total === 1 ? '' : 's'}${missing ? ` (skip ${missing} missing)` : ''}`}</Button>
              {busy && progress && <span>{progress.done} of {progress.total}</span>}
            </div>
          )}
          {done && <div>Done. Find them in the Media tab.</div>}
        </>
      )}
    </div>
  )
}
