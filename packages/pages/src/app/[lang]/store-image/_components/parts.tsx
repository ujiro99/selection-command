import type { LucideIcon } from "lucide-react"
import type { CSSProperties, ReactNode } from "react"

import { Logo } from "@/components/Logo"

import nextConfig from "../../../../../next.config.mjs"

import { Fit } from "./Fit"

import css from "./store.module.css"

const STORE_IMAGE_PATH = `${nextConfig.basePath ?? ""}/store-image`
export const STORE_ICON_SRC = `${STORE_IMAGE_PATH}/icon128.png`

/** Fixed 1280x800 canvas of one store image. */
export function Canvas({
  lang,
  background,
  children,
}: {
  /** Language of the copy; picks the font for that script */
  lang: string
  background: string
  children: ReactNode
}): JSX.Element {
  return (
    <div
      lang={lang}
      className={css.canvas}
      style={{ background }}
      data-store-slide=""
    >
      {children}
    </div>
  )
}

/** Extension icon and wordmark. */
export function Brand({ style }: { style: CSSProperties }): JSX.Element {
  return (
    <div className={css.brand} style={style}>
      {/* Plain img: next/image would point at /_next/image, which does not
          exist in the static export. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={STORE_ICON_SRC}
        alt=""
        width={48}
        height={48}
        className={css.brandIcon}
      />
      <Logo variant="lg" hub={false} mark={false} />
    </div>
  )
}

/**
 * Column of copy (badge, headline, sub and so on) stacked with flexbox, so
 * the spacing stays the same whatever the length of the translated copy.
 * Placed absolutely by `style`, or in the flow of the canvas with
 * `position: "relative"` when a `Scene` follows it.
 */
export function CopyBlock({
  style,
  children,
}: {
  style: CSSProperties
  children: ReactNode
}): JSX.Element {
  return (
    <div className={css.copy} style={style}>
      {children}
    </div>
  )
}

/**
 * Area below an in-flow `CopyBlock`, filling the rest of the canvas. Parts in
 * it are placed absolutely, relative to the bottom of the copy.
 */
export function Scene({
  className,
  style,
  children,
}: {
  className?: string
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  return (
    <div
      className={[css.scene, className].filter(Boolean).join(" ")}
      style={style}
    >
      {children}
    </div>
  )
}

/**
 * Headline. Wrap the accented part in <Accent>. Line breaks come from the
 * copy; text wider than `maxWidth` is scaled down to fit.
 */
export function Headline({
  size,
  color,
  maxWidth,
  style,
  children,
}: {
  size: number
  color?: string
  maxWidth: number
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  return (
    <h1 className={css.headline} style={{ fontSize: size, color, ...style }}>
      <Fit maxWidth={maxWidth} align={alignOf(style)}>
        {children}
      </Fit>
    </h1>
  )
}

function alignOf(style?: CSSProperties): "left" | "center" {
  return style?.textAlign === "center" ? "center" : "left"
}

/** Accented part of a headline. Use `onDark` on navy or blue backgrounds. */
export function Accent({
  children,
  onDark = false,
}: {
  children: ReactNode
  onDark?: boolean
}): JSX.Element {
  return (
    <span className={onDark ? css.accentOnDark : css.accent}>{children}</span>
  )
}

/**
 * Subheadline. Keeps the same font size in every language: lines longer than
 * `maxWidth` wrap (at phrase boundaries in Japanese) instead of shrinking.
 */
export function Sub({
  color,
  maxWidth,
  style,
  children,
}: {
  color: string
  maxWidth: number
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  return (
    <p className={css.sub} style={{ color, maxWidth, ...style }}>
      {children}
    </p>
  )
}

/** Lines of copy joined with line breaks. */
export function Lines({ lines }: { lines: readonly string[] }): JSX.Element {
  return (
    <>
      {lines.map((line, i) => (
        // Static copy that never reorders; the index keeps duplicate lines unique
        <span key={i}>
          {i > 0 && <br />}
          {line}
        </span>
      ))}
    </>
  )
}

export { Fit }

/** Browser window with an address bar. */
export function Browser({
  url,
  style,
  children,
}: {
  url: string
  style: CSSProperties
  children: ReactNode
}): JSX.Element {
  return (
    <div className={`${css.browser} ${css.float}`} style={style}>
      <div className={css.toolbar}>
        <span className={css.dots}>
          <i />
          <i />
          <i />
        </span>
        <span className={css.address}>{url}</span>
      </div>
      {children}
    </div>
  )
}

/** Highlight of selected text. */
export function Selected({ children }: { children: ReactNode }): JSX.Element {
  return <mark className={css.selected}>{children}</mark>
}

/** Mouse pointer. `style` sets its top-left (the tip is at +3, +3). */
export function Cursor({
  style,
  scale = 1,
}: {
  style: CSSProperties
  scale?: number
}): JSX.Element {
  return (
    <svg
      className={css.cursor}
      style={style}
      width={34 * scale}
      height={42 * scale}
      viewBox="0 0 34 42"
      fill="none"
    >
      <path
        d="M3 2.5 L3 33 L11 25.5 L16.5 38.5 L22 36 L16.8 23.5 L28 23.5 Z"
        fill="#fff"
        stroke="#1e293b"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Real screenshots of the extension, with their natural pixel width. */
export const SCREENSHOTS = {
  popupMenu: {
    src: `${STORE_IMAGE_PATH}/screenshots/popup-menu.png`,
    width: 662,
  },
  settings: {
    src: `${STORE_IMAGE_PATH}/screenshots/settings.png`,
    width: 2569,
  },
  /** English settings page, used for every language other than Japanese */
  settingsEn: {
    src: `${STORE_IMAGE_PATH}/screenshots/settings-en.png`,
    width: 2594,
  },
  hub: { src: `${STORE_IMAGE_PATH}/screenshots/hub.png`, width: 1800 },
} as const

/**
 * The whole popup menu screenshot (bar only, no shadow), the radius of its
 * rounded corners (the corners outside it are white), and where its hovered
 * Google icon is.
 */
export const POPUP_MENU = {
  crop: { x: 0, y: 0, width: 662, height: 102 },
  radius: 11,
  hoveredIcon: { x: 52, y: 50 },
} as const

type Crop = { x: number; y: number; width: number; height: number }

/**
 * A region of a real screenshot, scaled. `crop` is in the screenshot's own
 * pixels. The screenshot itself is shown as is, without restyling.
 */
export function Screenshot({
  shot,
  crop,
  scale,
  style,
  className,
}: {
  shot: (typeof SCREENSHOTS)[keyof typeof SCREENSHOTS]
  crop: Crop
  scale: number
  style: CSSProperties
  className?: string
}): JSX.Element {
  return (
    <div
      className={[css.shot, className].filter(Boolean).join(" ")}
      style={{
        width: crop.width * scale,
        height: crop.height * scale,
        ...style,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={shot.src}
        alt=""
        width={shot.width * scale}
        style={{ marginLeft: -crop.x * scale, marginTop: -crop.y * scale }}
      />
    </div>
  )
}

type ArrowSide = "top" | "bottom" | "left" | "right"

const ARROW_CLASS: Record<ArrowSide, string> = {
  top: css.arrowTop,
  bottom: css.arrowBottom,
  left: css.arrowLeft,
  right: css.arrowRight,
}

/**
 * Navy speech bubble telling what a part of the UI does. The arrow sits on
 * `arrow.side`, `arrow.offset` px along that edge (centered on left and right
 * edges by default, 30px on top and bottom). On the top and bottom edges,
 * `fromEnd` measures the offset from the right, for bubbles anchored on the
 * right whose width changes with the language. The arrow tip sticks out 8px
 * beyond the edge, 8px past the offset. `compact` fits a list row.
 */
export function Tooltip({
  icon: Icon,
  children,
  style,
  arrow = { side: "top" },
  compact = false,
}: {
  icon: LucideIcon
  children: ReactNode
  style: CSSProperties
  arrow?: { side: ArrowSide; offset?: number; fromEnd?: boolean }
  compact?: boolean
}): JSX.Element {
  const offset = arrow.offset === undefined ? undefined : `${arrow.offset}px`
  return (
    <div
      className={[
        css.tooltip,
        ARROW_CLASS[arrow.side],
        arrow.fromEnd && css.arrowFromEnd,
        compact && css.tooltipCompact,
      ]
        .filter(Boolean)
        .join(" ")}
      style={{ "--arrow-offset": offset, ...style } as CSSProperties}
    >
      <span className={css.tooltipIcon}>
        <Icon size={compact ? 18 : 22} strokeWidth={2.6} />
      </span>
      <p className={css.tooltipText}>{children}</p>
    </div>
  )
}

export { css as storeCss }
