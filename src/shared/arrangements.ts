/** Pure arrangement tools for the editor (and tests). */
import type { Arrangement, ID, Presentation, Slide, SlideGroup } from './model'

type Doc = Pick<Presentation, 'slides' | 'groups' | 'arrangements' | 'activeArrangementId'>
const isBlankGroup = (g: SlideGroup): boolean => g.name.trim().toLowerCase() === 'blank'

/**
 * Arrange as `Blank → Verse 1 → Blank → Chorus → …`: a Blank group before every section (the operator's pattern).
 * Reuses an existing "Blank" group; idempotent (running twice changes nothing). Returns the same doc if nothing to do.
 */
export function insertBlankBetweenSections<T extends Doc>(doc: T, arrangementId: ID | undefined, newId: () => ID, blankColor = '#111111'): T {
  const arr = doc.arrangements.find((a) => a.id === arrangementId)
  if (!arr) return doc
  let groups = doc.groups
  let slides = doc.slides
  let blank = groups.find(isBlankGroup)
  if (!blank) {
    const slide: Slide = { id: newId(), label: 'Blank', elements: [] }
    blank = { id: newId(), name: 'Blank', color: blankColor, slideIds: [slide.id] }
    slides = [...slides, slide]
    groups = [...groups, blank]
  } else if (!blank.slideIds.length) {
    const slide: Slide = { id: newId(), label: 'Blank', elements: [] }
    blank = { ...blank, slideIds: [slide.id] }
    slides = [...slides, slide]
    groups = groups.map((g) => (g.id === blank!.id ? blank! : g))
  }
  const content = arr.groupIds.filter((id) => id !== blank!.id)
  const ids: ID[] = []
  for (const id of content) ids.push(blank.id, id)
  const same = ids.length === arr.groupIds.length && ids.every((x, i) => x === arr.groupIds[i])
  if (same && slides === doc.slides) return doc
  return { ...doc, slides, groups, arrangements: doc.arrangements.map((a) => (a.id === arr.id ? { ...a, groupIds: ids } : a)) }
}

/** Duplicate an arrangement under a new name. Returns the doc and the new arrangement. */
export function duplicateArrangement<T extends Doc>(doc: T, fromId: ID, name: string, newId: () => ID): { doc: T; arrangement: Arrangement } | null {
  const from = doc.arrangements.find((a) => a.id === fromId)
  if (!from) return null
  const arrangement: Arrangement = { id: newId(), name: name.trim() || `${from.name} copy`, groupIds: [...from.groupIds] }
  return { doc: { ...doc, arrangements: [...doc.arrangements, arrangement] }, arrangement }
}
