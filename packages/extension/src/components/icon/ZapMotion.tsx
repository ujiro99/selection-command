import type { SVGProps } from "react"

type Props = SVGProps<SVGSVGElement> & { size?: number }

/**
 * A lightning bolt with speed lines on its left. Tells the instant command
 * from the plain bolt (Lucide "zap") used for page actions.
 * Takes the props of the Lucide icons it is shown among.
 */
export function ZapMotion({ size = 24, ...props }: Props) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M10.2 14a.8.8 0 0 1-.64-1.28l7.1-9.9a.5.5 0 0 1 .88.42L16.2 9.1a.7.7 0 0 0 .69.9h4.3a.8.8 0 0 1 .64 1.28l-7.1 9.9a.5.5 0 0 1-.88-.42l1.34-5.86a.7.7 0 0 0-.69-.9z" />
      <path d="M5 6h5" />
      <path d="M2 12h3.5" />
      <path d="M4 18h5.5" />
    </svg>
  )
}
