import { describe, it, expect } from "vitest"
import { render, screen } from "@testing-library/react"
import { TranslatedBlocks } from "../TranslatedBlocks"

describe("TranslatedBlocks", () => {
  it("TB-01: 正常系: 見出し・リストの記号・段落を分けて表示する", () => {
    render(
      <TranslatedBlocks
        blocks={[
          { kind: "heading", text: "果物", level: 2 },
          { kind: "listItem", text: "りんご", depth: 1, marker: "1." },
          { kind: "listItem", text: "子", depth: 2, marker: "•" },
          { kind: "paragraph", text: "続き", depth: 1 },
          { kind: "paragraph", text: "本文" },
        ]}
      />,
    )

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("果物")
    expect(screen.getByText("1.")).toBeInTheDocument()
    expect(screen.getByText("りんご")).toBeInTheDocument()
    // A nested item is indented; a continuation starts after the marker.
    expect(screen.getByText("子").parentElement).toHaveStyle({
      paddingInlineStart: "1.25em",
    })
    expect(screen.getByText("続き")).toHaveStyle({
      paddingInlineStart: "1.25em",
    })
    expect(screen.getByText("本文").getAttribute("style")).toBeNull()
  })
})
