import type { SVGProps } from "react"

type Props = SVGProps<SVGSVGElement> & { size?: number }

/**
 * Hugeicons "exchange-dollar" (MIT). See public/third-party.
 * Takes the props of the Lucide icons it is shown among.
 * The stroke is a little thinner than theirs (2), as the lines are closer.
 */
export function ExchangeDollar({ size = 24, ...props }: Props) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M15 8h-4a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9m3-10v12M6 8V7c0-1.414 0-2.121-.44-2.56C5.122 4 4.415 4 3 4H2m16 12v1c0 1.414 0 2.121.44 2.56c.439.44 1.146.44 2.56.44h1" />
      <path d="M10 2.2q.97-.198 2-.2c5.523 0 10 4.477 10 10a9.97 9.97 0 0 1-2.859 7M14 21.8q-.97.198-2 .2C6.477 22 2 17.523 2 12a9.97 9.97 0 0 1 3-7.141" />
    </svg>
  )
}
