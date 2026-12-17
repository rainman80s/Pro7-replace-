import { useEffect, useState, type ReactNode } from 'react'
import { Button, Input, Kbd } from '@ui/index'
import { api } from '../../app/store'
import { Logo, StatusLine, openUrl, useAction } from './common'

type PStatus = Awaited<ReturnType<typeof api.invoke<'pexels.status'>>>

export function PexelsCard(): ReactNode {
  const [st, setSt] = useState<PStatus | null>(null)
  const [key, setKey] = useState('')
  const a = useAction()
  const load = async (): Promise<void> => setSt(await api.invoke('pexels.status'))
  useEffect(() => { void load() }, [])
  return (
    <div className="ix-card" data-testid="pexels-card">
      <div className="ix-card-head">
        <Logo icon="video" color="#05a081" />
        <div className="grow"><div className="ix-title">Pexels — motion backgrounds</div><StatusLine s={st} /></div>
        {st?.connected && <Button size="sm" variant="ghost" onClick={() => void a.run(async () => { await api.invoke('pexels.disconnect'); await load() })}>Disconnect</Button>}
      </div>
      {st?.connected ? (
        <div className="ix-help">Press <Kbd keys="mod+K" /> and type a word like “ocean” or “clouds” — matching stock videos appear under <b>Motion backgrounds (Pexels)</b>. <b>Download &amp; show</b> saves one to the Media bin (folder “Downloaded backgrounds”) and puts it on screen as a looping background.</div>
      ) : (
        <>
          <div className="ix-help">Get a free key at <a onClick={() => openUrl('https://www.pexels.com/api/')}>pexels.com/api</a> (sign up, then “Your API Key”). Pexels videos are free to use, including in church services, with no attribution required.</div>
          <div className="ix-row">
            <Input type="password" placeholder="Pexels API key" value={key} onChange={(e) => setKey(e.target.value)} style={{ flex: 1 }} data-testid="pexels-key" />
            <Button variant="primary" disabled={!key.trim() || a.busy} data-testid="pexels-connect" onClick={() => void a.run(async () => { await api.invoke('pexels.connect', { key }); setKey(''); await load() })}>Connect</Button>
          </div>
        </>
      )}
      {a.error && <div className="ix-err">{a.error}</div>}
      <div className="ix-help">The key is stored only on this computer, never in the shared workspace. Pexels videos are free to use.</div>
    </div>
  )
}
