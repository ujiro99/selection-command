import React from "react"

/*
 * Brand-like icons drawn inline so that rendering never depends on the
 * network. They stand in for the favicons the extension shows in its menu.
 */

type IconProps = { size?: number; style?: React.CSSProperties }

/** Multi-color "G" mark, as shown for the Google search command. */
export function GoogleIcon({ size = 16, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={style}>
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </svg>
  )
}

/** Four-point sparkle used for AI commands. */
export function SparkleIcon({ size = 16, style }: IconProps) {
  const id = "sparkle-gradient"
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4285f4" />
          <stop offset="60%" stopColor="#9b72cb" />
          <stop offset="100%" stopColor="#d96570" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M12 2c.6 4.9 4.6 9 10 10-5.4 1-9.4 5.1-10 10-.6-4.9-4.6-9-10-10 5.4-1 9.4-5.1 10-10z"
      />
    </svg>
  )
}

/** Google wordmark rendered with text (no image assets). */
export function GoogleWordmark({ fontSize = 24 }: { fontSize?: number }) {
  const letters: Array<[string, string]> = [
    ["G", "#4285F4"],
    ["o", "#EA4335"],
    ["o", "#FBBC05"],
    ["g", "#4285F4"],
    ["l", "#34A853"],
    ["e", "#EA4335"],
  ]
  return (
    <span
      style={{
        fontSize,
        fontWeight: 500,
        letterSpacing: -0.5,
        fontFamily: "inherit",
      }}
    >
      {letters.map(([ch, color], i) => (
        <span key={i} style={{ color }}>
          {ch}
        </span>
      ))}
    </span>
  )
}
