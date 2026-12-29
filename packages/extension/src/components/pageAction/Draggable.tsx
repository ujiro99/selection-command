import { useDraggable } from "@dnd-kit/core"
import { cn } from "@/lib/utils"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import { GripVertical } from "lucide-react"
import { Point } from "@/types"

import zc from "@/components/zoomCompensation.module.css"
import css from "./PageActionRecorder.module.css"

type Props = {
  id: string
  children: React.ReactNode
  position?: Point
  className?: string
  style?: React.CSSProperties
}

export function Draggable(props: Props) {
  const { attributes, listeners, setNodeRef, isDragging, transform } =
    useDraggable({
      id: props.id,
    })
  const zoomCompensation = useZoomCompensation()

  let pos: React.CSSProperties
  if (props.position) {
    pos = {
      left: props.position.x,
      top: props.position.y,
    }
  } else {
    pos = {
      right: 10 * zoomCompensation,
      bottom: 10 * zoomCompensation,
    }
  }

  const diffX = transform?.x ?? 0,
    diffY = transform?.y ?? 0

  const style = {
    position: "absolute",
    transform: `translate3d(${diffX}px, ${diffY}px, 0)`,
    transition: "box-shadow 0.1s ease",
    ...props.style,
    ...pos,
  } as React.CSSProperties

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "relative",
        isDragging && ["shadow-xl", zc.shadowXl],
        props.className,
      )}
    >
      {props.children}
      <button
        type="button"
        className={cn(
          css.dragHandle,
          "pointer-events-auto absolute px-0.5 py-1 ml-1 top-[50%] translate-x-0.5 translate-y-[-50%]",
          "rounded-md transition hover:bg-gray-300/50 dark:hover:bg-gray-600/50 hover:scale-110",
        )}
        {...listeners}
        {...attributes}
      >
        <GripVertical
          strokeWidth={1.5}
          className="size-4.5 stroke-gray-500 dark:stroke-gray-400"
        />
      </button>
    </div>
  )
}
