import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"
import type { TextBlock } from "@/services/hoverCard/textBlocks"

// Indent of a nested list, and the room for a marker, in em of the text.
const INDENT_EM = 1.25

/** Indent of a block at the depth in lists: 1 is a top-level list. */
const indent = (depth: number): CSSProperties | undefined =>
  depth > 1 ? { paddingInlineStart: `${(depth - 1) * INDENT_EM}em` } : undefined

/**
 * A translation in the structure of the selected text: headings, list items
 * with their markers, and paragraphs. Only the minimal styles, to fit the
 * small window.
 */
export function TranslatedBlocks({ blocks }: { blocks: TextBlock[] }) {
  return (
    <div className="space-y-1.5 whitespace-pre-wrap wrap-anywhere">
      {blocks.map((block, i) => {
        if (block.kind === "heading") {
          return (
            <p
              key={i}
              role="heading"
              aria-level={block.level}
              className={cn("font-semibold", i > 0 && "pt-1.5")}
            >
              {block.text}
            </p>
          )
        }
        if (block.kind === "listItem") {
          return (
            <div key={i} className="flex" style={indent(block.depth ?? 1)}>
              <span
                className="text-foreground/70 shrink-0 pr-1 text-right"
                style={{ minWidth: `${INDENT_EM}em` }}
              >
                {block.marker}
              </span>
              <span className="min-w-0">{block.text}</span>
            </div>
          )
        }
        // A paragraph that continues a list item starts after its marker.
        const depth = block.depth ?? 0
        return (
          <p
            key={i}
            style={
              depth > 0
                ? { paddingInlineStart: `${depth * INDENT_EM}em` }
                : undefined
            }
          >
            {block.text}
          </p>
        )
      })}
    </div>
  )
}
