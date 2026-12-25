import type { CSSProperties, ReactNode } from "react"
import { cn } from "@/lib/utils"
import { linkTextClass } from "./styles"
import type { TextBlock, TextSpan } from "@/services/hoverCard/textBlocks"

// Indent of a nested list, and the room for a marker, in em of the text.
const INDENT_EM = 1.25

const indent = (levels: number): CSSProperties | undefined =>
  levels > 0 ? { paddingInlineStart: `${levels * INDENT_EM}em` } : undefined

/** A part of the text in its inline styles. */
function StyledSpan({ span }: { span: TextSpan }) {
  let node: ReactNode = span.text
  if (span.code) {
    node = (
      <code className="bg-foreground/10 rounded-sm px-1 py-0.5 font-mono text-[0.9em]">
        {node}
      </code>
    )
  }
  if (span.link) {
    // Only looks like a link: it does not open anything.
    node = <span className={linkTextClass}>{node}</span>
  }
  if (span.strike) node = <s>{node}</s>
  if (span.italic) node = <em>{node}</em>
  if (span.bold) node = <strong className="font-bold">{node}</strong>
  return node
}

const BlockText = ({ block }: { block: TextBlock }) =>
  block.spans?.map((span, i) => <StyledSpan key={i} span={span} />) ??
  block.text

/** The text of a list item after its marker. */
const MarkedText = ({ block }: { block: TextBlock }) => (
  <>
    <span
      className="text-foreground/70 shrink-0 pr-1 text-right"
      style={{ minWidth: `${INDENT_EM}em` }}
    >
      {block.marker}
    </span>
    <span className="min-w-0">
      <BlockText block={block} />
    </span>
  </>
)

const itemIndent = (block: TextBlock) => indent((block.depth ?? 1) - 1)

/**
 * A translation in the structure of the selected text: headings, list items
 * with their markers, and paragraphs, with the inline styles of their text. Only the minimal styles, to fit the
 * small window.
 */
export function TranslatedBlocks({ blocks }: { blocks: TextBlock[] }) {
  return (
    <div className="space-y-1.5 whitespace-pre-wrap wrap-anywhere">
      {blocks.map((block, i) => {
        if (block.kind === "heading") {
          const marked = block.marker != null
          return (
            <p
              key={i}
              role="heading"
              aria-level={block.level}
              className={cn("font-semibold text-base", marked && "flex")}
              style={itemIndent(block)}
            >
              {marked ? (
                <MarkedText block={block} />
              ) : (
                <BlockText block={block} />
              )}
            </p>
          )
        }
        if (block.kind === "listItem") {
          return (
            <div key={i} className="flex" style={itemIndent(block)}>
              <MarkedText block={block} />
            </div>
          )
        }
        // A paragraph that continues a list item starts after its marker.
        return (
          <p key={i} style={indent(block.depth ?? 0)}>
            <BlockText block={block} />
          </p>
        )
      })}
    </div>
  )
}
