import { describe, expect, it } from 'vitest'
import type { Canvas, Look } from '../src/shared/model'
import {
  activeLook, applyLook, cleanDestination, describeDestination, destinationIncludes, duplicateLook, effectiveCanvases, effectiveDestination,
  normalizeDestination, setLookLayer, setLookScreen, setLookTheme, snapshotLook, toggleDestinationScreen, uniqueLookName
} from '../src/shared/looks'

const c = (id: string, kind: Canvas['kind'] = 'audience', extra: Partial<Canvas> = {}): Canvas => ({ id, name: id.toUpperCase(), kind, width: 1920, height: 1080, regions: [], ...extra })
const main = c('main'), led = c('led', 'audience', { width: 1920, height: 880 }), stage = c('stage', 'stage')

describe('looks', () => {
  const look: Look = { id: 'l1', name: 'Worship', screens: { led: false }, layers: { main: { background: false } }, themes: { main: 't1' } }
  it('applies only what the look mentions', () => {
    expect(applyLook(led, look).enabled).toBe(false)
    const m = applyLook(main, look)
    expect(m.layers).toEqual({ background: false })
    expect(m.themeId).toBe('t1')
    expect(m.enabled).toBeUndefined()
    expect(applyLook(stage, look)).toBe(stage)
    expect(applyLook(main, null)).toBe(main)
  })
  it('merges with the screen\'s own layers and can clear a theme', () => {
    const base = c('x', 'audience', { layers: { props: false }, themeId: 'old' })
    const r = applyLook(base, { id: 'a', name: 'a', layers: { x: { slide: false } }, themes: { x: null } })
    expect(r.layers).toEqual({ props: false, slide: false })
    expect(r.themeId).toBeUndefined()
  })
  it('effectiveCanvases follows the active look', () => {
    const ws = { canvases: [main, led, stage], looks: [look], activeLookId: 'l1' }
    expect(activeLook(ws)?.id).toBe('l1')
    expect(effectiveCanvases(ws).find((x) => x.id === 'led')!.enabled).toBe(false)
    expect(effectiveCanvases({ ...ws, activeLookId: null })).toBe(ws.canvases)
    expect(effectiveCanvases({ ...ws, activeLookId: 'gone' })).toBe(ws.canvases)
  })
  it('snapshot, duplicate, edit helpers', () => {
    const s = snapshotLook('s', 'S', [main, { ...led, enabled: false, layers: { props: false } }, stage])
    expect(s.screens).toEqual({ main: true, led: false })
    expect(s.layers!.led.props).toBe(false)
    expect(s.layers!.led.slide).toBe(true)
    const d = duplicateLook(s, 'd')
    d.screens!.main = false
    expect(s.screens!.main).toBe(true)
    expect(setLookScreen(s, 'main', false).screens!.main).toBe(false)
    expect(setLookLayer(s, 'main', 'slide', false).layers!.main.slide).toBe(false)
    expect(setLookTheme(s, 'main', 't').themes).toEqual({ main: 't' })
    expect(setLookTheme(setLookTheme(s, 'main', 't'), 'main', undefined).themes).toEqual({})
  })
  it('unique names', () => {
    expect(uniqueLookName([{ id: '1', name: 'Look' }], 'Look')).toBe('Look 2')
    expect(uniqueLookName([], 'Look')).toBe('Look')
  })
})

describe('slide destination', () => {
  it('default goes to every audience screen and always to stage', () => {
    expect(destinationIncludes(undefined, main)).toBe(true)
    expect(destinationIncludes({ canvasIds: [] }, led)).toBe(true)
    expect(destinationIncludes(undefined, stage)).toBe(true)
  })
  it('a specific screen excludes the others', () => {
    const d = { canvasIds: ['led'] }
    expect(destinationIncludes(d, led)).toBe(true)
    expect(destinationIncludes(d, main)).toBe(false)
    expect(destinationIncludes(d, stage)).toBe(true)
  })
  it('slide wins over presentation default', () => {
    expect(effectiveDestination({ destination: { canvasIds: ['a'] } }, { destination: { canvasIds: ['b'] } })).toEqual({ canvasIds: ['a'] })
    expect(effectiveDestination({}, { destination: { canvasIds: ['b'] } })).toEqual({ canvasIds: ['b'] })
    expect(effectiveDestination({ destination: { canvasIds: [] } }, { destination: { canvasIds: ['b'] } })).toEqual({ canvasIds: ['b'] })
    expect(effectiveDestination({}, {})).toBeUndefined()
  })
  it('normalise, toggle, describe, clean', () => {
    expect(normalizeDestination({ canvasIds: ['a', 'a'] })).toEqual({ canvasIds: ['a'] })
    expect(normalizeDestination({ canvasIds: [] })).toBeUndefined()
    let d = toggleDestinationScreen(undefined, 'led', true)
    d = toggleDestinationScreen(d, 'main', true)
    expect(d).toEqual({ canvasIds: ['led', 'main'] })
    expect(toggleDestinationScreen(toggleDestinationScreen(d, 'led', false), 'main', false)).toBeUndefined()
    expect(describeDestination(undefined, [main])).toBe('All audience screens')
    expect(describeDestination({ canvasIds: ['led'] }, [main, led])).toBe('LED')
    expect(cleanDestination({ canvasIds: ['gone'] }, [main])).toBeUndefined()
    expect(cleanDestination({ canvasIds: ['gone', 'main'] }, [main])).toEqual({ canvasIds: ['main'] })
  })
})
