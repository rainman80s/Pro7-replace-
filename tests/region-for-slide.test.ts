import { describe, expect, it } from 'vitest'
import { regionForSlide } from '../src/shared/model'

const front = { width: 1920, height: 1200, regions: [
  { id: 'top', name: 'Top', rect: { x: 0, y: 0, w: 1920, h: 880 } },
  { id: 'bottom', name: 'Bottom', rect: { x: 0, y: 880, w: 1920, h: 320 } }
] }

describe('regionForSlide', () => {
  it('puts a top-screen slide on the top screen', () => expect(regionForSlide({ width: 1920, height: 880 }, front)).toEqual(front.regions[0].rect))
  it('puts a lyric-strip slide on the bottom screen', () => expect(regionForSlide({ width: 1920, height: 320 }, front)).toEqual(front.regions[1].rect))
  it('spans slides built for the whole canvas', () => expect(regionForSlide({ width: 1920, height: 1200 }, front)).toBeUndefined())
  it('puts other shapes on the top screen', () => expect(regionForSlide({ width: 1920, height: 1080 }, front)).toEqual(front.regions[0].rect))
  it('puts a wide banner on the top screen even when its shape matches the bottom', () => expect(regionForSlide({ width: 2304, height: 384 }, front)).toEqual(front.regions[0].rect))
  it('ignores canvases without regions', () => expect(regionForSlide({ width: 1920, height: 880 }, { width: 1920, height: 1080, regions: [] })).toBeUndefined())
})

describe('regionForSlide with the lyric strip on top', () => {
  const flipped = { width: 1920, height: 1200, regions: [
    { id: 'lyrics', name: 'LED Lyrics', rect: { x: 0, y: 0, w: 1920, h: 320 } },
    { id: 'wall', name: 'LED Wall', rect: { x: 0, y: 320, w: 1920, h: 880 } }
  ] }
  it('puts 1080 songs on the biggest screen (the wall), not the first one', () => expect(regionForSlide({ width: 1920, height: 1080 }, flipped)).toEqual(flipped.regions[1].rect))
  it('still fills a screen a slide was built for', () => expect(regionForSlide({ width: 1920, height: 320 }, flipped)).toEqual(flipped.regions[0].rect))
})
