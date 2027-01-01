import { useRef, useState } from "react"

import { STYLE, SIDE, ROOT_FOLDER } from "@/const"
import { TEST_IDS } from "@/testIds"
import { useSettingsWithImageCache } from "@/hooks/useSettingsWithImageCache"
import { cn } from "@/lib/utils"
import { isSelectionCommand, commandSupportsInput } from "@/lib/commandGuards"
import { toCommandTree } from "@/services/option/commandTree"
import { usePopupContext } from "@/hooks/usePopupContext"
import type { Command } from "@/types"
import css from "./Menu.module.css"
import zc from "@/components/zoomCompensation.module.css"
import { MenuTreeNode } from "./MenuFolder"

export function Menu(): JSX.Element {
  const menuRef = useRef(null)
  const [hoverTrigger, setHoverTrigger] = useState("")
  const [hoverContent, setHoverContent] = useState("")
  const { commands, folders, userSettings, loading } =
    useSettingsWithImageCache()
  const { extraCommands, inputMode } = usePopupContext()
  const isHorizontal = userSettings.style === STYLE.HORIZONTAL
  const side = userSettings.popupPlacement?.side ?? SIDE.top
  const effectiveInputMode = inputMode ?? "text"

  // Wait for the user's commands before adding the extras, so the menu does
  // not open with the extras alone and then shift as the rest arrive.
  const commandTree = toCommandTree(
    (loading ? commands : mergeExtraCommands(commands, extraCommands)).filter(
      (cmd) => commandSupportsInput(cmd, effectiveInputMode),
    ),
    folders,
  )
  const activeFolder = hoverTrigger || hoverContent

  return (
    <div
      className={cn(
        "border bg-background",
        css.menubar,
        zc.border,
        zc.rounded,
        { [css.menuVertical]: !isHorizontal },
      )}
      ref={menuRef}
      role="menubar"
      data-testid={TEST_IDS.menuBar}
    >
      {commandTree.map((node) => (
        <MenuTreeNode
          key={node.content.id}
          node={node}
          isHorizontal={isHorizontal}
          side={side}
          menuRef={menuRef}
          onHoverTrigger={setHoverTrigger}
          onHoverContent={setHoverContent}
          activeFolder={activeFolder}
        />
      ))}
    </div>
  )
}

/**
 * Inserts unsaved extra commands right after the first root-level selection
 * command (e.g. "Google"), so they appear near the start of the menu without
 * displacing it. Extras the user already has are skipped.
 */
export function mergeExtraCommands<T extends Command>(
  commands: T[],
  extraCommands?: T[],
): T[] {
  if (!extraCommands?.length) return commands
  const ids = new Set(commands.map((c) => c.id))
  const extras = extraCommands.filter((c) => !ids.has(c.id))
  if (extras.length === 0) return commands
  const firstRoot = commands.findIndex(
    (c) =>
      isSelectionCommand(c) &&
      (c.parentFolderId == null || c.parentFolderId === ROOT_FOLDER),
  )
  const at = firstRoot + 1
  return [...commands.slice(0, at), ...extras, ...commands.slice(at)]
}
