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

  it("TB-01-a: 正常系: リストの項目の見出しは、記号つきで表示する", () => {
    render(
      <TranslatedBlocks
        blocks={[
          { kind: "heading", text: "導入", level: 3, depth: 1, marker: "1." },
        ]}
      />,
    )

    const heading = screen.getByRole("heading", { level: 3 })
    expect(heading).toHaveTextContent("1.導入")
  })

  it("TB-02: 正常系: 太字・斜体・打ち消し線・コードを表示する", () => {
    const { container } = render(
      <TranslatedBlocks
        blocks={[
          {
            kind: "paragraph",
            text: "太字斜体線npm通常",
            spans: [
              { text: "太字", bold: true },
              { text: "斜体", italic: true },
              { text: "線", strike: true },
              { text: "npm", code: true, bold: true },
              { text: "通常" },
            ],
          },
        ]}
      />,
    )

    expect(container).toHaveTextContent("太字斜体線npm通常")
    expect(container.querySelector("strong")).toHaveTextContent("太字")
    expect(container.querySelector("em")).toHaveTextContent("斜体")
    expect(container.querySelector("s")).toHaveTextContent("線")
    expect(container.querySelector("strong code")).toHaveTextContent("npm")
  })

  it("TB-03: 正常系: リンクだった部分は下線だけで表し、リンクにはしない", () => {
    render(
      <TranslatedBlocks
        blocks={[
          {
            kind: "paragraph",
            text: "文書を見る",
            spans: [{ text: "文書", link: true }, { text: "を見る" }],
          },
        ]}
      />,
    )

    expect(screen.getByText("文書")).toHaveClass("underline")
    expect(screen.queryByRole("link")).toBeNull()
  })
})
