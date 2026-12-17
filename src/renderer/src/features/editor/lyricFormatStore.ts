/** One shared copy of the workspace "Format song" settings, so Text mode and the Format popover always agree. */
import { create } from 'zustand'
import { DEFAULT_LYRIC_FORMAT_DOC, type LyricFormatDoc, type LyricFormatSettings } from '@shared/lyric-format'
import { api } from '../../app/store'

interface FormatStore {
  doc: LyricFormatDoc
  load: () => void
  /** Change settings for everyone using the store. `persist` also saves them as the workspace default. */
  setFormat: (patch: Partial<LyricFormatSettings>, persist?: boolean) => void
}

let loaded = false
export const useLyricFormat = create<FormatStore>((set, get) => ({
  doc: DEFAULT_LYRIC_FORMAT_DOC,
  load: () => {
    if (loaded) return
    loaded = true
    void api.invoke('lyrics.settings').then((doc) => set({ doc })).catch(() => { loaded = false })
  },
  setFormat: (patch, persist) => {
    const doc = { ...get().doc, format: { ...get().doc.format, ...patch } }
    set({ doc })
    if (persist) void api.invoke('lyrics.setSettings', { format: doc.format }).catch(() => {})
  }
}))
