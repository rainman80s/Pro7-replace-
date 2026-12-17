import { useLayoutEffect, type RefObject } from 'react'

/**
 * Slides a highlight ("thumb") under the selected button of a segmented control, iOS-style.
 * The container gets `has-thumb` and CSS variables for the thumb's position; motion.css draws it.
 * The first placement is instant so nothing slides in from the left on mount.
 */
export function useSegmentThumb(ref: RefObject<HTMLElement | null>, active: unknown): void {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let first = !el.classList.contains('has-thumb')
    const place = (): void => {
      const on = el.querySelector<HTMLElement>('button.on, button[aria-checked="true"], button[aria-pressed="true"]')
      if (!on) { el.classList.remove('has-thumb'); first = true; return }
      if (first) el.classList.add('thumb-instant')
      el.style.setProperty('--thumb-x', `${on.offsetLeft}px`)
      el.style.setProperty('--thumb-w', `${on.offsetWidth}px`)
      el.style.setProperty('--thumb-y', `${on.offsetTop}px`)
      el.style.setProperty('--thumb-h', `${on.offsetHeight}px`)
      el.classList.add('has-thumb')
      if (first) { void el.offsetWidth; el.classList.remove('thumb-instant'); first = false }
    }
    place()
    const ro = new ResizeObserver(() => { el.classList.add('thumb-instant'); place(); requestAnimationFrame(() => el.classList.remove('thumb-instant')) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, active])
}
