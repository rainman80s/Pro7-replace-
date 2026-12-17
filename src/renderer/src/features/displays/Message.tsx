import type { ReactNode } from 'react'

/** Shows a health/status message in plain words; a "\nDetails: …" tail (technical hints) goes behind a disclosure. */
export function PlainMessage({ text }: { text: string }): ReactNode {
  const i = text.indexOf('\nDetails: ')
  if (i < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, i)}
      <details className="dsp-details"><summary>Details</summary>{text.slice(i + '\nDetails: '.length)}</details>
    </>
  )
}
