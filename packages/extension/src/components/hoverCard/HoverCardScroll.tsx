import { useEffect, useRef, useState } from "react"
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area"
import { ScrollBar } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

type Props = {
  children: React.ReactNode
  className?: string
  /** Sizes the scrolling area, e.g. a max height. */
  viewportClassName?: string
}

type Edges = { scrollable: boolean; top: boolean; bottom: boolean }

const fadeClass =
  "pointer-events-none absolute left-0 right-2.5 h-4 from-background to-transparent transition-opacity duration-150"

/**
 * Scroll area of the hover card views.
 * The edges where more content is hidden fade into the background, so that
 * the cut-off text does not end abruptly.
 */
export function HoverCardScroll({
  children,
  className,
  viewportClassName,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState<Edges>({
    scrollable: false,
    top: false,
    bottom: false,
  })

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const update = () => {
      const next: Edges = {
        scrollable: el.scrollHeight > el.clientHeight + 1,
        top: el.scrollTop > 0,
        bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1,
      }
      setEdges((prev) =>
        prev.scrollable === next.scrollable &&
        prev.top === next.top &&
        prev.bottom === next.bottom
          ? prev
          : next,
      )
    }
    update()
    el.addEventListener("scroll", update, { passive: true })
    // The content changes size, e.g. when a result replaces the loading text.
    const observer = new ResizeObserver(update)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => {
      el.removeEventListener("scroll", update)
      observer.disconnect()
    }
  }, [])

  return (
    <ScrollAreaPrimitive.Root
      type="auto"
      className={cn("relative overflow-hidden", className)}
    >
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        // Radix lays the content out as a table, which keeps long words
        // from wrapping; a block wraps them within the width.
        className={cn("size-full [&>div]:!block", viewportClassName)}
      >
        {/*
         * With a scrollbar, the right padding leaves a gap between the text
         * and the bar. Without one, the text has the same padding on both
         * sides (the frame keeps a small right padding).
         */}
        <div className={edges.scrollable ? "pr-4" : "pr-2.5"}>{children}</div>
      </ScrollAreaPrimitive.Viewport>
      <div
        aria-hidden
        className={cn(fadeClass, "top-0 bg-linear-to-b")}
        style={{ opacity: edges.top ? 1 : 0 }}
      />
      <div
        aria-hidden
        className={cn(fadeClass, "bottom-0 bg-linear-to-t")}
        style={{ opacity: edges.bottom ? 1 : 0 }}
      />
      <ScrollBar />
    </ScrollAreaPrimitive.Root>
  )
}
