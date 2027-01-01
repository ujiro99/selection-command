import { useState, useEffect } from "react"
import {
  TextCursorInput,
  Link2,
  Clipboard,
  Languages,
  FileCode,
  Code,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  Braces,
} from "lucide-react"
import { Popover, PopoverContent, PopoverAnchor } from "@/components/ui/popover"
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarTrigger,
} from "@/components/ui/menubar"
import { EXIT_DURATION } from "@/const"
import { Point, UserVariable } from "@/types"
import { isPopup, cn } from "@/lib/utils"
import {
  getScrollableAncestors,
  isInputOrTextarea,
  isTextNode,
  isHtmlElement,
  getFocusNode,
} from "@/services/dom"
import { t } from "@/services/i18n"
import { INSERT, LocaleKey } from "@/services/pageAction"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import { useThemeContext } from "@/hooks/themeContext"
import zc from "@/components/zoomCompensation.module.css"
import { BrandMark } from "@shared/branding/react"

enum MENU {
  INSERT = "insert",
  FILE_PASTE = "filePaste",
}

const isTargetEditable = (target: EventTarget | null): boolean => {
  if (target == null) return false
  if (isInputOrTextarea(target)) return true
  if (target instanceof HTMLElement) {
    return target.isContentEditable
  }
  return false
}

function getSelectionOffsets(elm: HTMLElement | Text): {
  start: number
  end: number
  focusNode: Node
} {
  if (elm instanceof HTMLInputElement || elm instanceof HTMLTextAreaElement) {
    return {
      start: elm.selectionStart ?? 0,
      end: elm.selectionEnd ?? 0,
      focusNode: elm,
    }
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return { start: 0, end: 0, focusNode: elm }
  }

  const range = selection.getRangeAt(0)
  const clonedRange = range.cloneRange()

  // Calculate start position
  clonedRange.selectNodeContents(elm)
  clonedRange.setEnd(range.startContainer, range.startOffset)
  const start = clonedRange.toString().length

  // Calculate end position
  clonedRange.setEnd(range.endContainer, range.endOffset)
  const end = clonedRange.toString().length

  return { start, end, focusNode: selection.focusNode ?? elm }
}

const insertText = (targetElm: HTMLElement | Text, value: string) => {
  const { start, end, focusNode } = getSelectionOffsets(targetElm)
  if (focusNode == null) return
  if (isInputOrTextarea(focusNode)) {
    const text = focusNode.value
    const newText = text.slice(0, start) + `{{${value}}}` + text.slice(end)
    // Use the native prototype setter so React's synthetic onChange fires
    // correctly for both uncontrolled and controlled (React Hook Form) inputs.
    const proto =
      focusNode instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set
    if (nativeSetter) {
      nativeSetter.call(focusNode, newText)
    } else {
      focusNode.value = newText
    }
  } else if (isTextNode(focusNode)) {
    const text = focusNode.nodeValue
    const newText = text.slice(0, start) + `{{${value}}}` + text.slice(end)
    focusNode.nodeValue = newText
  } else if (isHtmlElement(focusNode)) {
    const text = focusNode.innerText
    const newText = text.slice(0, start) + `{{${value}}}` + text.slice(end)
    focusNode.innerText = newText
  }
  focusNode.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      cancelable: true,
    }),
  )
}

const calcAlign = (
  elm: HTMLElement | Text,
  x: number,
): "start" | "center" | "end" => {
  if (isTextNode(elm)) {
    elm = elm.parentElement as HTMLElement
  }
  try {
    const rect = elm.getBoundingClientRect()
    const relativeX = (x ?? 0) - rect.x
    const rect3 = rect.width / 3
    return rect3 > relativeX
      ? "start"
      : rect3 * 2 < relativeX
        ? "end"
        : "center"
  } catch (e) {
    console.error(e)
    return "center"
  }
}

type useDelayProps = {
  visible: boolean
  updater: (v: boolean) => void
}
const useVisibleDelay = (props: useDelayProps) => {
  const { visible, updater } = props
  useEffect(() => {
    let delayTimer: NodeJS.Timeout
    if (!visible) {
      // Exit transition
      delayTimer = setTimeout(() => {
        updater(false)
      }, EXIT_DURATION)
    } else {
      // Enter transition
      delayTimer = setTimeout(() => {
        updater(true)
      }, 200)
    }
    return () => {
      clearTimeout(delayTimer)
    }
  }, [visible, updater])
}

export function InputPopup(props: {
  userVariables?: Array<UserVariable>
  onSelectFileAttach?: (
    source: INSERT.CAPTURED_IMAGE | INSERT.PAGE_HTML | INSERT.SELECTION_HTML,
    targetElm: HTMLElement | Text,
  ) => void
}): JSX.Element {
  const [targetElm, setTargetElm] = useState<HTMLElement | Text | null>(null)
  const [disabled, setDisabled] = useState(false)
  const [mousePos, setMousePos] = useState<Point | null>(null)
  const [menuVisible, setMenuVisible] = useState(false)
  const [shouldRender, setShouldRender] = useState(false)
  const zoomCompensation = useZoomCompensation()

  useVisibleDelay({ visible: menuVisible, updater: setShouldRender })

  useEffect(() => {
    const updateTarget = (e: Event) => {
      setTargetElm(getFocusNode(e))
    }

    const onFocusIn = (e: FocusEvent) => {
      if (!e.target) return
      if (!isTargetEditable(e.target)) return
      if (isPopup(e.target as Element)) return
      setMenuVisible(true)
      updateTarget(e)
    }

    const onFocusOut = (e: FocusEvent) => {
      if (!isTargetEditable(e.target)) return
      if (isPopup(e.relatedTarget as Element)) return
      setMenuVisible(false)
      setTargetElm(null)
    }

    const onClick = (e: MouseEvent) => {
      if (!isTargetEditable(e.target)) return
      if (isPopup(e.target as Element)) return
      setMousePos({ x: e.clientX, y: e.clientY })
      updateTarget(e)
      if (isHtmlElement(e.target)) {
        setDisabled(
          e.target.children.length > 0 &&
            e.target.innerText.trim().length !== 0,
        )
      }
    }

    if (document.activeElement) {
      const activeElement = document.activeElement as HTMLElement
      if (isTargetEditable(activeElement)) {
        setTargetElm(activeElement)
        setMenuVisible(true)
      }
    }

    window.addEventListener("focusin", onFocusIn)
    window.addEventListener("focusout", onFocusOut)
    window.addEventListener("click", onClick)
    return () => {
      window.removeEventListener("focusin", onFocusIn)
      window.removeEventListener("focusout", onFocusOut)
      window.removeEventListener("click", onClick)
    }
  }, [setTargetElm, setMenuVisible, setDisabled, setMousePos])

  if (targetElm == null) return <></>

  const anchor = isTextNode(targetElm) ? targetElm.parentElement : targetElm
  const align = calcAlign(targetElm, mousePos?.x ?? 0)

  return (
    <>
      <FocusOutline elm={anchor} disabled={disabled} />
      <Popover open={menuVisible}>
        <PopoverAnchor virtualRef={{ current: anchor }} />
        {shouldRender && (
          <PopoverContent
            className={cn(
              "pointer-events-auto z-auto",
              zc.rounded,
              zc.shadowXl,
            )}
            side={"top"}
            align={align}
            sideOffset={8 * zoomCompensation}
          >
            <InputMenu
              targetElm={targetElm}
              disabled={disabled}
              hideFilePaste={!props.onSelectFileAttach}
              onSelectFileAttach={
                props.onSelectFileAttach
                  ? (source) => {
                      const target = targetElm
                      setMenuVisible(false)
                      setShouldRender(false)
                      setTargetElm(null)
                      props.onSelectFileAttach!(source, target)
                    }
                  : undefined
              }
              userVariables={props.userVariables}
            />
          </PopoverContent>
        )}
      </Popover>
    </>
  )
}

type MenuProps = {
  targetElm: HTMLElement | Text | null
  className?: string
  disabled?: boolean
  hideFilePaste?: boolean
  fileAttachDisabled?: boolean
  /** Optional direct handler for Attach File items (creates a filePaste step during recording). */
  onSelectFileAttach?: (
    source: INSERT.CAPTURED_IMAGE | INSERT.PAGE_HTML | INSERT.SELECTION_HTML,
  ) => void
  /** User variables offered as insertable placeholders alongside the built-in ones. */
  userVariables?: Array<UserVariable>
}

const isFileAttachSource = (
  menu: INSERT,
): menu is INSERT.CAPTURED_IMAGE | INSERT.PAGE_HTML | INSERT.SELECTION_HTML =>
  menu === INSERT.CAPTURED_IMAGE ||
  menu === INSERT.PAGE_HTML ||
  menu === INSERT.SELECTION_HTML

export function InputMenu(props: MenuProps): JSX.Element {
  const disabled = props.disabled ?? false
  const [selectedMenu, setSelectedMenu] = useState("")
  const zoomCompensation = useZoomCompensation()
  const dark = useThemeContext() === "dark"
  // Whether the file-attach menu is rendered alongside the insert-text menu.
  // When both are shown (the option editor's toolbar), triggers get tighter
  // padding and no chevrons to keep the two-menu row compact; the standalone
  // InputPopup overlay (hideFilePaste) only ever shows one menu, so it can
  // afford the chevrons.
  const showFileAttachMenu = !props.hideFilePaste

  const onClickItem = async (menu: INSERT) => {
    if (isFileAttachSource(menu) && props.onSelectFileAttach) {
      props.onSelectFileAttach(menu)
      setSelectedMenu("")
      return
    }
    if (props.targetElm) {
      insertText(props.targetElm, t(LocaleKey + menu))
    }
  }

  const onClickVariable = async (name: string) => {
    if (props.targetElm) {
      insertText(props.targetElm, name)
    }
  }

  const userVariables = (props.userVariables ?? []).filter((v) => v.name)

  // Radix's MenubarTrigger switches the open menu on pointer-enter even when
  // the trigger is `disabled` (only click/keyboard interactions respect it).
  // Every open path (hover, click, keyboard) ultimately routes through this
  // Menubar's onValueChange, so guarding here is the single place that
  // reliably blocks a disabled menu from opening.
  const onSelectedMenuChange = (value: string) => {
    if (value === MENU.FILE_PASTE && props.fileAttachDisabled) {
      setSelectedMenu("")
      return
    }
    setSelectedMenu(value)
  }

  return (
    <Menubar
      className={cn(zc.border, zc.rounded, props.className)}
      value={selectedMenu}
      onValueChange={onSelectedMenuChange}
    >
      <MenubarMenu value={MENU.INSERT}>
        {/* The tileless mark follows the color theme. Its padding is part of
            the 128 grid, so it is drawn a little larger than the old tile. */}
        <BrandMark
          asset={dark ? "mark-dark" : "mark-light"}
          size={22}
          className="ml-1 shrink-0"
          decorative
        />
        <MenubarTrigger
          className={cn(
            "p-1 pl-1.5 text-sm font-normal font-sans text-gray-700 dark:text-gray-300 cursor-pointer",
            disabled
              ? "opacity-60 bg-muted cursor-not-allowed"
              : "hover:bg-hover data-[state=open]:bg-hover",
          )}
          disabled={disabled}
          onMouseEnter={() => onSelectedMenuChange(MENU.INSERT)}
        >
          {t("PageAction_InputMenu_insertText")}
          {!showFileAttachMenu &&
            (selectedMenu === MENU.INSERT ? (
              <ChevronUp className="size-3.5 ml-1" />
            ) : (
              <ChevronDown className="size-3.5 ml-1" />
            ))}
        </MenubarTrigger>
        <MenubarContent
          className={cn("border", zc.border, zc.rounded, zc.shadowXl)}
          onMouseLeave={() => setSelectedMenu("")}
          sideOffset={2 * zoomCompensation}
          alignOffset={-4 * zoomCompensation}
        >
          <InputMenuItem onClick={onClickItem} value={INSERT.SELECTED_TEXT}>
            <TextCursorInput className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
            {t("PageAction_InputMenu_selectedText")}
          </InputMenuItem>
          <InputMenuItem onClick={onClickItem} value={INSERT.URL}>
            <Link2 className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
            {t("PageAction_InputMenu_url")}
          </InputMenuItem>
          <InputMenuItem onClick={onClickItem} value={INSERT.CLIPBOARD}>
            <Clipboard className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
            {t("PageAction_InputMenu_clipboard")}
          </InputMenuItem>
          <InputMenuItem onClick={onClickItem} value={INSERT.LANG}>
            <Languages className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
            {t("PageAction_InputMenu_lang")}
          </InputMenuItem>
          {userVariables.length > 0 && (
            <div className="my-1 h-px bg-border" role="separator" />
          )}
          {userVariables.map((variable) => (
            <MenubarItem
              key={variable.name}
              className="m-0.5 px-2.5 py-2 text-sm font-normal font-sans text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-hover focus:bg-hover"
              onClick={() => onClickVariable(variable.name)}
            >
              <Braces className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
              {variable.name}
            </MenubarItem>
          ))}
        </MenubarContent>
      </MenubarMenu>
      {showFileAttachMenu && (
        <>
          <div className="shrink-0 self-stretch mx-px my-0.5 bg-border w-px" />
          <MenubarMenu value={MENU.FILE_PASTE}>
            <MenubarTrigger
              className={cn(
                "p-1 px-1.5 text-sm font-normal font-sans text-gray-700 dark:text-gray-300 cursor-pointer",
                props.fileAttachDisabled
                  ? "opacity-60 bg-muted cursor-not-allowed"
                  : "hover:bg-hover data-[state=open]:bg-hover",
              )}
              disabled={props.fileAttachDisabled}
              onMouseEnter={() => onSelectedMenuChange(MENU.FILE_PASTE)}
            >
              {t("PageAction_InputMenu_fileAttach")}
            </MenubarTrigger>
            <MenubarContent
              className={cn("border", zc.border, zc.rounded, zc.shadowXl)}
              onMouseLeave={() => setSelectedMenu("")}
              sideOffset={2 * zoomCompensation}
              alignOffset={-4 * zoomCompensation}
            >
              <InputMenuItem onClick={onClickItem} value={INSERT.PAGE_HTML}>
                <FileCode className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
                {t("PageAction_InputMenu_pageHtml")}
              </InputMenuItem>
              <InputMenuItem
                onClick={onClickItem}
                value={INSERT.SELECTION_HTML}
              >
                <Code className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
                {t("PageAction_InputMenu_selectionHtml")}
              </InputMenuItem>
              <InputMenuItem
                onClick={onClickItem}
                value={INSERT.CAPTURED_IMAGE}
              >
                <ImageIcon className="size-4 mr-2 stroke-gray-600 dark:stroke-gray-400" />
                {t("PageAction_InputMenu_capturedImage")}
              </InputMenuItem>
            </MenubarContent>
          </MenubarMenu>
        </>
      )}
    </Menubar>
  )
}

type ItemProps = {
  children: React.ReactNode
  value: INSERT
  onClick: (menu: INSERT) => void
}

function InputMenuItem(props: ItemProps): JSX.Element {
  return (
    <MenubarItem
      onClick={() => props.onClick(props.value as INSERT)}
      className="m-0.5 px-2.5 py-2 text-sm font-normal font-sans text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-hover focus:bg-hover"
    >
      {props.children}
    </MenubarItem>
  )
}

type FocusOutlineProps = {
  elm: HTMLElement | null
  disabled: boolean
}

function FocusOutline(props: FocusOutlineProps): JSX.Element {
  const { elm, disabled } = props
  const zoomCompensation = useZoomCompensation()
  const [container, setContainer] = useState<HTMLElement | null>(null)
  const [rect, setRect] = useState<DOMRect>()
  const [shouldRender, setShouldRender] = useState(false)
  const visible = elm != null

  useVisibleDelay({ visible, updater: setShouldRender })

  useEffect(() => {
    if (elm == null) return

    const updatePosition = () => {
      requestAnimationFrame(() => {
        setRect(container?.getBoundingClientRect())
      })
    }
    const cntnr = isTextNode(elm) ? elm.parentElement : elm
    setContainer(cntnr)
    setRect(cntnr?.getBoundingClientRect())

    const ancestors = getScrollableAncestors(elm)
    ancestors.forEach((a) => {
      a.addEventListener("scroll", updatePosition)
    })
    window.addEventListener("focusin", updatePosition)
    window.addEventListener("scroll", updatePosition)
    window.addEventListener("input", updatePosition)
    document.addEventListener("selectionchange", updatePosition)
    return () => {
      ancestors.forEach((a) => {
        a.removeEventListener("scroll", updatePosition)
      })
      window.removeEventListener("focusin", updatePosition)
      window.removeEventListener("scroll", updatePosition)
      window.removeEventListener("input", updatePosition)
      document.removeEventListener("selectionchange", updatePosition)
    }
  }, [elm, setRect, setContainer, container])

  useEffect(() => {
    if (!shouldRender) return
    requestAnimationFrame(() => {
      setRect(container?.getBoundingClientRect())
    })
  }, [container, shouldRender])

  if (elm == null || rect == null || !visible) return <></>

  return (
    <div
      className={cn(
        "border-gray-300 opacity-0 transition-opacity duration-150",
        shouldRender && "opacity-100",
        disabled && "border-red-500",
      )}
      style={{
        position: "fixed",
        top: rect.top - 4 * zoomCompensation,
        left: rect.left - 4 * zoomCompensation,
        width: rect.width,
        height: rect.height,
        padding: 2 * zoomCompensation,
        borderWidth: 2 * zoomCompensation,
        boxSizing: "content-box",
        borderRadius: 6 * zoomCompensation,
        pointerEvents: "none",
      }}
    />
  )
}
