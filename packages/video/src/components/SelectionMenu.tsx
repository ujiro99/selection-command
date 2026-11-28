import React from "react"
import { interpolate } from "remotion"
import { colors, fonts, shadows } from "../theme"

export type MenuItemSpec = {
  id: string
  icon: React.ReactNode
  /** Shown next to the icon (used for folders such as "Work"). */
  label?: string
}

type SelectionMenuProps = {
  items: MenuItemSpec[]
  /** 0..1 appear animation. The menu stays mounted (for measuring) while 0. */
  appear: number
  hoveredId?: string | null
  /** Refs to attach to items, keyed by item id (for `useAnchor()`). */
  itemRefs?: Partial<Record<string, React.Ref<HTMLDivElement>>>
  style?: React.CSSProperties
}

/*
 * Recreation of the extension's horizontal popup menu at its default size
 * (12px font, 16px icons, 4px padding). See
 * packages/extension/src/components/menu/Menu.module.css.
 */
const PADDING = 4
const ICON = 16

export const SelectionMenu = React.forwardRef<
  HTMLDivElement,
  SelectionMenuProps
>(function SelectionMenu({ items, appear, hoveredId, itemRefs, style }, ref) {
  // Fade + zoom-in from 95%, like the extension's open animation.
  const scale = interpolate(appear, [0, 1], [0.95, 1])
  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        display: "flex",
        alignItems: "center",
        gap: 1,
        padding: 2,
        background: colors.menuBg,
        border: `1px solid ${colors.menuBorder}`,
        borderRadius: 6,
        boxShadow: shadows.menu,
        fontFamily: fonts.ui,
        fontSize: 12,
        color: colors.menuFont,
        opacity: appear,
        transform: `scale(${scale})`,
        transformOrigin: "0 100%",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {items.map((item) => (
        <div
          key={item.id}
          ref={itemRefs?.[item.id]}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            height: ICON + PADDING * 2,
            padding: `${PADDING}px`,
            borderRadius: 4,
            background: hoveredId === item.id ? colors.menuHover : undefined,
          }}
        >
          <span
            style={{
              width: ICON,
              height: ICON,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {item.icon}
          </span>
          {item.label && <span style={{ lineHeight: 1 }}>{item.label}</span>}
        </div>
      ))}
    </div>
  )
})
