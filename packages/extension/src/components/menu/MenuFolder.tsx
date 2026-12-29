import React, {
  useState,
  useRef,
  useLayoutEffect,
  useCallback,
  useMemo,
} from "react"
import { Popover, PopoverContent, PopoverAnchor } from "@/components/ui/popover"
import { ScrollAreaConditional } from "@/components/ui/scroll-area"

import { SIDE, FOLDER_STYLE } from "@/const"
import { MenuItem } from "./MenuItem"
import { ChevronRight } from "lucide-react"
import { HoverArea } from "@/components/menu/HoverArea"
import { MenuImage } from "@/components/menu/MenuImage"
import { popupContext, usePopupContext } from "@/hooks/usePopupContext"
import { useHoldOpen } from "@/hooks/useHoldOpen"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import { useHoverGate } from "@/hooks/useHoverGate"
import css from "./Menu.module.css"
import zc from "@/components/zoomCompensation.module.css"
import type {
  ResolvedCommand,
  ResolvedFolder,
} from "@/hooks/useSettingsWithImageCache"
import { cn, onHover } from "@/lib/utils"
import { type CommandTreeNode } from "@/services/option/commandTree"

export type MenuTreeNodeProps = {
  node: CommandTreeNode
  isHorizontal: boolean
  side: SIDE
  menuRef: React.RefObject<HTMLDivElement>
  onHoverTrigger: (enterVal: string) => void
  onHoverContent: (enterVal: string) => void
  activeFolder: string
  depth?: number
}

export const MenuTreeNode = (props: MenuTreeNodeProps): JSX.Element => {
  const {
    node,
    isHorizontal,
    side,
    menuRef,
    onHoverTrigger,
    onHoverContent,
    activeFolder,
    depth = 0,
  } = props

  if (node.type === "command") {
    return (
      <MenuItem
        menuRef={menuRef}
        onlyIcon={isHorizontal}
        command={node.content as ResolvedCommand}
      />
    )
  } else {
    return (
      <MenuFolder
        folder={node.content as ResolvedFolder}
        children={node.children}
        isHorizontal={isHorizontal}
        side={side}
        menuRef={menuRef}
        onHoverTrigger={onHoverTrigger}
        onHoverContent={onHoverContent}
        activeFolder={activeFolder}
        depth={depth}
      />
    )
  }
}

export const MenuFolder = (props: {
  folder: ResolvedFolder
  children?: CommandTreeNode[]
  isHorizontal: boolean
  side: SIDE
  menuRef: React.RefObject<HTMLDivElement>
  onHoverTrigger: (enterVal: string) => void
  onHoverContent: (enterVal: string) => void
  activeFolder: string
  depth?: number
}) => {
  const { folder, children, isHorizontal, depth = 0 } = props
  const isOpen = props.activeFolder === folder.id
  const [triggeredFolder, setTriggeredFolder] = useState("")
  const [hoveredFolder, setHoveredFolder] = useState("")
  const childActiveFolder = triggeredFolder || hoveredFolder
  const parentContext = usePopupContext()
  const { inTransition } = parentContext
  const hoverGate = useHoverGate()

  // An item inside may hold the folder open, e.g. while its hover window is
  // shown: the pointer leaves the folder on the way to the window, and the
  // folder closing would unmount the item and close the window.
  // The hold also goes up to the parent folders and the popup.
  const { held, holdOpen: holdThis } = useHoldOpen()
  const holdParent = parentContext.holdOpen
  const holdOpen = useCallback(
    (key: string, hold: boolean) => {
      holdThis(key, hold)
      holdParent?.(key, hold)
    },
    [holdThis, holdParent],
  )
  const childContext = useMemo(
    () => ({ ...parentContext, holdOpen }),
    [parentContext, holdOpen],
  )
  const open = isOpen || held

  // Resolve the effective style for this folder's content.
  // INHERIT: use parent style (isHorizontal), otherwise use folder's explicit style setting.
  const folderStyleSetting = folder.style ?? FOLDER_STYLE.INHERIT
  const isHorizontalContent =
    folderStyleSetting === FOLDER_STYLE.INHERIT
      ? isHorizontal
      : folderStyleSetting === FOLDER_STYLE.HORIZONTAL

  const menuSide = isHorizontal
    ? props.side === SIDE.bottom
      ? SIDE.bottom
      : SIDE.top
    : SIDE.right

  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)

  // Fixed lengths are scaled by the zoom compensation, like the menu CSS.
  const z = useZoomCompensation()

  // Anchor button height used to cap the popover content size (maxWidth/maxHeight) so
  // it doesn't grow beyond a fixed number of items.
  // Re-measured when the zoom compensation changes, which resizes the button.
  const [baseSize, setBaseSize] = useState(0)
  useLayoutEffect(() => {
    if (anchorRef.current && open) {
      setBaseSize(anchorRef.current.getBoundingClientRect().height)
    }
  }, [open, z])
  const menubarStyle = isHorizontalContent
    ? {
        maxWidth:
          baseSize * 10 /* buttons */ +
          1 * 9 * z /* gap */ +
          2 * 2 * z /* padding */ +
          1 * 2 * z /* border */,
      }
    : {
        maxHeight:
          baseSize * 11.5 /* buttons */ +
          1 * 10 * z /* gap */ +
          2 * 2 * z /* padding */ +
          1 * 2 * z /* border */,
      }

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <button
          type="button"
          className={cn(zc.roundedSm, css.item, css.folder, {
            [css.itemHorizontal]: isHorizontal,
            [css.folderHorizontal]: isHorizontal,
            "pointer-events-none": inTransition,
            "text-accent-foreground": open,
            "bg-accent": open,
          })}
          ref={anchorRef}
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={open}
          title={folder.title}
          {...onHover(props.onHoverTrigger, folder.id)}
        >
          <MenuImage
            className={css.itemImg}
            src={folder.iconUrl}
            svg={folder.iconSvg}
            alt={folder.title}
            excludeFromGlobalIconColor={folder.excludeFromGlobalIconColor}
            preserveOriginalColor={folder.preserveOriginalColor}
          />
          {!(folder.onlyIcon && isHorizontal) && (
            <span className={cn(css.itemTitle, css.title)}>{folder.title}</span>
          )}
          {!isHorizontal && <ChevronRight className={css.icon} />}
        </button>
      </PopoverAnchor>
      <PopoverContent
        side={menuSide}
        sideOffset={isHorizontal ? 2 : -2}
        align="start"
        className={cn(
          "bg-background border",
          zc.border,
          zc.rounded,
          zc.shadowXl,
          { flex: isHorizontalContent },
        )}
        ref={contentRef}
        onInteractOutside={(e) => e.preventDefault()}
        role="menu"
        {...onHover(props.onHoverContent, folder.id)}
        {...hoverGate}
      >
        <ScrollAreaConditional
          scrollEnabled={!isHorizontalContent}
          scrollBarClassName={zc.scrollBar}
        >
          <div
            style={menubarStyle}
            className={cn(css.menubar, {
              [css.menuVertical]: !isHorizontalContent,
              "flex-wrap": isHorizontalContent,
            })}
            data-orientation={isHorizontalContent ? "horizontal" : "vertical"}
            role="menubar"
          >
            <popupContext.Provider value={childContext}>
              {children?.map((child) => (
                <MenuTreeNode
                  node={child}
                  isHorizontal={isHorizontalContent}
                  side={props.side}
                  menuRef={props.menuRef}
                  onHoverTrigger={setTriggeredFolder}
                  onHoverContent={setHoveredFolder}
                  activeFolder={childActiveFolder}
                  depth={depth + 1}
                  key={child.content.id}
                />
              ))}
            </popupContext.Provider>
          </div>
        </ScrollAreaConditional>
        {/* Unmount while closing so the bridge of a folder being closed does
            not capture the pointer over neighboring folders during the exit
            animation, which would toggle the open folder back and forth. */}
        {open && (
          <HoverArea
            anchorRef={anchorRef}
            contentRef={contentRef}
            isHorizontal={isHorizontal}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}
