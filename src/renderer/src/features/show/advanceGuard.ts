import { api, useApp } from '../../app/store'
import { advance } from './actions'

/**
 * Next / Space. When the logo or black screen is up, the first press takes it down and shows the slide that is already
 * current, instead of silently moving a hidden slide forward.
 */
export async function advanceOrReveal(): Promise<void> {
  const { live } = useApp.getState()
  if (live.logo || live.blackout) {
    await api.invoke('live.setFlag', { flag: 'logo', value: false }).catch(() => {})
    await api.invoke('live.setFlag', { flag: 'blackout', value: false }).catch(() => {})
    if (live.slide) return
  }
  await advance()
}
