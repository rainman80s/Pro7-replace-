import { useEffect, useState, type ReactNode } from 'react'
import type { SystemInfo } from '@shared/api'
import { Button, Field, Icon, Input, QRCode, confirm, toast } from '@ui/index'
import { api } from '../../app/store'
import { Logo } from './common'

/** The address, QR code and PIN for phones, tablets and TVs. One source for Settings and the Phone remote drawer. */
export function RemoteAccessPanel({ info: given }: { info?: SystemInfo | null }): ReactNode {
  const [own, setOwn] = useState<SystemInfo | null>(null)
  const [pin, setPin] = useState<string>('')
  const [show, setShow] = useState(false)
  const info = given ?? own
  useEffect(() => { if (!given) void api.invoke('system.info').then(setOwn).catch(() => {}) }, [given])
  const loadPin = (): void => void api.invoke('local.get', { key: 'remotePin' }).then((v) => setPin(typeof v === 'string' ? v : '')).catch(() => {})
  useEffect(loadPin, [])
  const urls = info?.serverUrls ?? []
  const main = urls.find((u) => !/localhost|127\.0\.0\.1/.test(u)) ?? urls[0]
  const newPin = async (): Promise<void> => {
    if (!(await confirm({ title: 'Make a new PIN?', message: 'Phones that use the old one will have to type the new one.', confirmLabel: 'New PIN' }))) return
    await api.invoke('remote.configure', { newPin: true }).catch(() => {})
    loadPin()
    toast('New PIN made', 'success')
  }
  return (
    <div className="remote" data-testid="remote-access">
      {main ? <QRCode value={main} size={132} /> : <div className="remote-qr-empty"><Icon name="wifi" size={28} /></div>}
      <div className="col grow" style={{ gap: 12, minWidth: 0 }}>
        <Field label="Address">
          <div className="row">
            <Input readOnly className="mono grow" value={main ?? 'Starting…'} data-testid="remote-url" onFocus={(e) => e.target.select()} />
            <Button size="sm" icon="copy" disabled={!main} onClick={() => { void navigator.clipboard?.writeText(main!); toast('Address copied', 'success') }}>Copy</Button>
          </div>
        </Field>
        {urls.length > 1 && <div className="t-meta">Also: {urls.filter((u) => u !== main).join(' · ')}</div>}
        <Field label="PIN for remote control" hint="Screens only show slides. Controlling the show from a phone needs this PIN.">
          <div className="row">
            <Input readOnly className="mono" style={{ width: 130, letterSpacing: '.2em' }} value={pin ? (show ? pin : '••••••') : 'not set yet'} data-testid="remote-pin-field" />
            {pin && <Button size="sm" variant="ghost" icon={show ? 'eyeOff' : 'eye'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Button>}
            <Button size="sm" onClick={() => void newPin()}>New PIN</Button>
          </div>
        </Field>
      </div>
    </div>
  )
}

/** Drawer body for the "Phone remote" connector. */
export function RemoteCard(): ReactNode {
  return (
    <div className="ix-card" data-testid="remote-card">
      <div className="ix-card-head">
        <Logo icon="phone" color="#4b7fb5" />
        <div className="grow">
          <div className="ix-title">Phone remote</div>
          <span className="ix-status"><span className="ix-dot ok" /> Built in</span>
        </div>
      </div>
      <div className="ix-help">Open this address on a phone on the same Wi-Fi (or scan the code) and type the PIN. Phones can move slides, clear the screen and start timers.</div>
      <RemoteAccessPanel />
    </div>
  )
}
