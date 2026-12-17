import { useState, type ReactNode } from 'react'
import type { ID, MediaRef, Presentation, Slide, SlideAction } from '@shared/model'
import { Button, Input, Modal } from '@ui/index'
import { useApp } from '../../app/store'
import { ActionList } from '../control/ActionList'
import { MediaThumb } from '../media/thumbs'
import { editSlides, setBackground } from './slideOps'

/** Add or remove what a slide does when it goes live and when it is left: macros, timers, media, messages... */
export function SlideActionsDialog({ presentation, slide, onClose }: { presentation: Presentation; slide: Slide; onClose: () => void }): ReactNode {
  const [actions, setActions] = useState<SlideAction[] | undefined>(slide.actions)
  const [exit, setExit] = useState<SlideAction[] | undefined>(slide.exitActions)
  const save = (): void => {
    const clean = (actions ?? []).filter((a) => a.type)
    const cleanExit = (exit ?? []).filter((a) => a.type)
    void editSlides(presentation.id, [slide.id], (s) => ({ ...s, actions: clean.length ? clean : undefined, exitActions: cleanExit.length ? cleanExit : undefined }), 'Slide actions saved')
    onClose()
  }
  return (
    <Modal title="Slide actions" width={540} onClose={onClose} data-testid="slide-actions-dialog"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" data-testid="slide-actions-save" onClick={save}>Save</Button></>}>
      <div className="col" style={{ gap: 10 }}>
        <div className="t-label">When this slide goes on screen</div>
        <ActionList actions={actions} onChange={setActions} addLabel="Add an action" testId="slide-actions-add" />
        <div className="t-label">When leaving this slide</div>
        <div className="dim">Runs when another slide replaces it, or the screen is cleared.</div>
        <ActionList actions={exit} onChange={setExit} addLabel="Add an action when leaving" testId="slide-exit-actions-add" />
      </div>
    </Modal>
  )
}

/** Pick an image or video from the media bin as the background of one slide, a group or the whole song. */
export function BackgroundDialog({ presentationId, slideIds, scope, onClose }: { presentationId: ID; slideIds: ID[]; scope: string; onClose: () => void }): ReactNode {
  const media = useApp((s) => s.media)
  const [q, setQ] = useState('')
  const items = media.filter((m) => m.kind !== 'audio' && (!q || m.name.toLowerCase().includes(q.toLowerCase())))
  const choose = (m: MediaRef): void => { void setBackground(presentationId, slideIds, m, scope); onClose() }
  return (
    <Modal title="Set background" width={680} onClose={onClose} data-testid="background-dialog">
      <Input placeholder="Search media" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
      {!items.length && <div className="dim" style={{ padding: 20, textAlign: 'center' }}>Nothing in the media bin yet. Import images or videos in the Media screen.</div>}
      <div className="ed-pick-grid">
        {items.map((m) => (
          <button key={m.id} type="button" className="ed-pick-item" onClick={() => choose(m)}>
            <MediaThumb item={m as never} /><span className="truncate">{m.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
