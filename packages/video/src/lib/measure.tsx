import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"
import { useDelayRender } from "remotion"
import { EMPTY_RECT, isSameRect, type Rect } from "./geometry"

/*
 * Layout measurement for scenes.
 *
 * Scenes often need to know where an element is (e.g. to move the cursor onto
 * a menu item, or to point the camera at the selected text) without hard-coding
 * coordinates. `<MeasureRoot>` defines a coordinate space and `useAnchor()`
 * returns the rect of an element inside it.
 *
 * Rects are computed from `offsetLeft` / `offsetTop`, so CSS transforms (the
 * camera zoom, appear animations, the Studio preview scale) do not affect them.
 * They are layout coordinates in the root's space.
 *
 * Measurement runs on every render, and a changed rect triggers a synchronous
 * re-render before paint, so rects that depend on other rects converge within
 * the same frame.
 */

type MeasureContextValue = {
  rootRef: React.RefObject<HTMLDivElement>
  /** Bumped when fonts finish loading so that every anchor re-measures. */
  version: number
}

const MeasureContext = createContext<MeasureContextValue | null>(null)

type MeasureRootProps = {
  style?: React.CSSProperties
  children: React.ReactNode
}

/** A positioned box that defines the coordinate space of `useAnchor()`. */
export function MeasureRoot({ style, children }: MeasureRootProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [version, setVersion] = useState(0)
  const { delayRender, continueRender } = useDelayRender()

  useEffect(() => {
    // Text metrics change once web fonts load; hold the render until then.
    const handle = delayRender("Waiting for fonts before measuring layout")
    let done = false
    const finish = () => {
      if (done) return
      done = true
      continueRender(handle)
    }
    document.fonts.ready.then(() => {
      // Commit the re-measure synchronously so that the frame is not
      // released with rects measured against the fallback font.
      flushSync(() => setVersion((v) => v + 1))
      finish()
    })
    return finish
  }, [delayRender, continueRender])

  return (
    <MeasureContext.Provider value={{ rootRef, version }}>
      <div ref={rootRef} style={{ position: "absolute", inset: 0, ...style }}>
        {children}
      </div>
    </MeasureContext.Provider>
  )
}

/** Rect of `el` relative to `root`, ignoring transforms. */
function measureRelative(el: HTMLElement, root: HTMLElement): Rect | null {
  let x = 0
  let y = 0
  let node: HTMLElement | null = el
  while (node && node !== root) {
    x += node.offsetLeft
    y += node.offsetTop
    const parent = node.offsetParent as HTMLElement | null
    // Subtract scroll offsets of the ancestors between node and parent.
    let walker: HTMLElement | null = node.parentElement
    while (walker && walker !== parent) {
      x -= walker.scrollLeft
      y -= walker.scrollTop
      walker = walker.parentElement
    }
    if (parent && parent !== root) {
      // offsetLeft/Top are relative to the parent's padding edge, while the
      // parent's own offsets are to its border edge: add its border width.
      x += parent.clientLeft
      y += parent.clientTop
    }
    node = parent
  }
  if (node !== root) {
    // The root is not in the offsetParent chain (it must be positioned).
    return null
  }
  return { x, y, width: el.offsetWidth, height: el.offsetHeight }
}

/**
 * Returns a ref to attach to an element and the element's rect in the
 * nearest `<MeasureRoot>` coordinate space.
 *
 * The element must stay mounted (hide it with opacity instead of unmounting)
 * so that its position is known before it appears.
 */
export function useAnchor<T extends HTMLElement = HTMLElement>() {
  const ctx = useContext(MeasureContext)
  if (ctx == null) {
    throw new Error("useAnchor() must be used inside <MeasureRoot>")
  }
  const ref = useRef<T>(null)
  const [rect, setRect] = useState<Rect>(EMPTY_RECT)

  // Intentionally runs after every render (no deps): positions can change
  // whenever any ancestor re-renders. The equality check ends the chain.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const root = ctx.rootRef.current
    if (ref.current == null || root == null) return
    const next = measureRelative(ref.current, root)
    if (next && !isSameRect(next, rect)) {
      setRect(next)
    }
  })

  return [ref, rect] as const
}
