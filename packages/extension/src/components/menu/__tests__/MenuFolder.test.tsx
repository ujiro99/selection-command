import { describe, it, expect, vi, afterEach, beforeEach } from "vitest"
import { render, screen, act, fireEvent } from "@testing-library/react"
import { MenuFolder } from "../MenuFolder"
import {
  popupContext,
  usePopupContext,
  ContextType,
} from "@/hooks/usePopupContext"
import { zoomCompensationContext } from "@/hooks/usePageZoom"
import { SIDE, ALIGN } from "@/const"
import type { ResolvedFolder } from "@/hooks/useSettingsWithImageCache"
import type { CommandTreeNode } from "@/services/option/commandTree"

// A stand-in item that exposes the holdOpen it receives, as a hover card
// item uses it while its window is shown.
const holds: Record<string, ContextType["holdOpen"]> = {}
// The bridge between a folder and its content needs layout APIs.
vi.mock("@/components/menu/HoverArea", () => ({ HoverArea: () => null }))
vi.mock("../MenuItem", () => ({
  MenuItem: (props: { command: { id: string } }) => {
    holds[props.command.id] = usePopupContext().holdOpen
    return <button role="menuitem">{props.command.id}</button>
  },
}))

// The rendered URL is the cached data URL; whether it may be recolored is
// resolved from the configured URL by useSettingsWithImageCache.
const cachedIconUrl = "data:image/png;base64,cached"

const renderFolder = (folder: ResolvedFolder) => {
  const fullContext: ContextType = {
    side: SIDE.top,
    align: ALIGN.start,
    hasIconColor: true,
  }
  const menuRef = { current: document.createElement("div") }

  return render(
    <popupContext.Provider value={fullContext}>
      <MenuFolder
        folder={folder}
        isHorizontal={false}
        side={SIDE.top}
        menuRef={menuRef}
        onHoverTrigger={() => {}}
        onHoverContent={() => {}}
        activeFolder=""
      />
    </popupContext.Provider>,
  )
}

describe("MenuFolder - Global Icon Color Exclusion", () => {
  it("keeps the original <img> for a folder whose icon keeps its own colors", () => {
    const { container } = renderFolder({
      id: "f1",
      title: "Folder",
      iconUrl: cachedIconUrl,
      preserveOriginalColor: true,
    })
    expect(container.querySelector("img")).not.toBeNull()
    expect(container.querySelector("span[style*='mask-image']")).toBeNull()
  })

  it("recolors a folder icon that is a generic UI icon", () => {
    const { container } = renderFolder({
      id: "f1",
      title: "Folder",
      iconUrl: cachedIconUrl,
      preserveOriginalColor: false,
    })
    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("span[style*='mask-image']")).not.toBeNull()
  })

  it("keeps the original <img> when the folder opts out manually", () => {
    const { container } = renderFolder({
      id: "f1",
      title: "Folder",
      iconUrl: cachedIconUrl,
      preserveOriginalColor: false,
      excludeFromGlobalIconColor: true,
    })
    expect(container.querySelector("img")).not.toBeNull()
  })

  it("applies the accent foreground color while the folder is open", () => {
    const fullContext: ContextType = {
      side: SIDE.top,
      align: ALIGN.start,
      hasIconColor: true,
    }
    const menuRef = { current: document.createElement("div") }
    const { getByRole } = render(
      <popupContext.Provider value={fullContext}>
        <MenuFolder
          folder={{
            id: "f1",
            title: "Folder",
            iconUrl: cachedIconUrl,
            preserveOriginalColor: false,
          }}
          isHorizontal={false}
          side={SIDE.top}
          menuRef={menuRef}
          onHoverTrigger={() => {}}
          onHoverContent={() => {}}
          activeFolder="f1"
        />
      </popupContext.Provider>,
    )

    expect(getByRole("menuitem").className).toContain("text-accent-foreground")
  })
})

describe("MenuFolder - Zoom Compensation", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // Renders an open vertical folder whose anchor button height follows the
  // zoom compensation, as the menu CSS does.
  const renderOpenFolder = (z: number) => {
    const context: ContextType = { side: SIDE.top, align: ALIGN.start }
    const menuRef = { current: document.createElement("div") }
    return (
      <zoomCompensationContext.Provider value={z}>
        <popupContext.Provider value={context}>
          <MenuFolder
            folder={{ id: "f1", title: "Folder", preserveOriginalColor: false }}
            isHorizontal={false}
            side={SIDE.top}
            menuRef={menuRef}
            onHoverTrigger={() => {}}
            onHoverContent={() => {}}
            activeFolder="f1"
          />
        </popupContext.Provider>
      </zoomCompensationContext.Provider>
    )
  }

  it("MF-01: 正常系: 開いたまま補正値が変わるとボタンを測り直して最大の高さを更新する", () => {
    let height = 30
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ height }) as DOMRect,
    )
    const { rerender } = render(renderOpenFolder(1))
    const menubar = screen.getByRole("menubar")
    expect(menubar.style.maxHeight).toBe(`${30 * 11.5 + 10 + 4 + 2}px`)

    height = 37.5
    rerender(renderOpenFolder(1.25))
    expect(menubar.style.maxHeight).toBe(
      `${37.5 * 11.5 + (10 + 4 + 2) * 1.25}px`,
    )
  })
})

describe("MenuFolder - Hold Open", () => {
  // The popover places its content with a ResizeObserver; the global mock
  // is reset by vi.restoreAllMocks in the tests above.
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const commandNode = (id: string): CommandTreeNode =>
    ({ type: "command", content: { id } }) as unknown as CommandTreeNode
  const folderNode = (
    id: string,
    children: CommandTreeNode[],
  ): CommandTreeNode =>
    ({
      type: "folder",
      content: { id, title: id },
      children,
    }) as unknown as CommandTreeNode

  const renderTree = (holdOpen: ContextType["holdOpen"], active: string) => {
    const context: ContextType = {
      side: SIDE.top,
      align: ALIGN.start,
      holdOpen,
    }
    const menuRef = { current: document.createElement("div") }
    // The parent folder f1 holds a command c1 and a subfolder f2 with c2.
    return (
      <popupContext.Provider value={context}>
        <MenuFolder
          folder={{ id: "f1", title: "f1", preserveOriginalColor: false }}
          children={[commandNode("c1"), folderNode("f2", [commandNode("c2")])]}
          isHorizontal={false}
          side={SIDE.top}
          menuRef={menuRef}
          onHoverTrigger={() => {}}
          onHoverContent={() => {}}
          activeFolder={active}
        />
      </popupContext.Provider>
    )
  }

  it("MF-02: 正常系: 中の項目が保持している間は、ポインタが離れてもフォルダが開いたままになり、解放すると閉じる", () => {
    const popupHold = vi.fn()
    const { rerender } = render(renderTree(popupHold, "f1"))
    const hold = holds.c1!

    act(() => hold("c1", true))
    // The pointer leaves the folder on the way to the hover window.
    rerender(renderTree(popupHold, ""))
    expect(screen.queryByText("c1")).not.toBeNull()
    expect(popupHold).toHaveBeenCalledWith("c1", true)

    act(() => hold("c1", false))
    expect(screen.queryByText("c1")).toBeNull()
    expect(popupHold).toHaveBeenLastCalledWith("c1", false)
  })

  it("MF-03: 正常系: 入れ子のフォルダの項目が保持すると、親のフォルダも開いたままになる", () => {
    const popupHold = vi.fn()
    const { rerender } = render(renderTree(popupHold, "f1"))
    // Open the subfolder by hovering it.
    const subfolder = screen.getByText("f2").closest("button")!
    fireEvent.mouseEnter(subfolder)
    expect(screen.queryByText("c2")).not.toBeNull()

    act(() => holds.c2!("c2", true))
    // The pointer leaves both folders on the way to the hover window.
    fireEvent.mouseLeave(subfolder)
    rerender(renderTree(popupHold, ""))
    expect(screen.queryByText("c2")).not.toBeNull()
    expect(popupHold).toHaveBeenCalledWith("c2", true)
  })
})
